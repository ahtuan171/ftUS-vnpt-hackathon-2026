import type { Pool } from 'pg';
import type { z } from 'zod';
import type { CapabilityPatch, NewEvidenceBody } from '../../contracts/bidexpand.ts';
import { withTransaction } from '../../db/pool.ts';
import { AppError, conflict, notFound } from '../../lib/errors.ts';
import { sha256 } from '../../lib/stable-id.ts';
import { reassessAffected } from '../assessment/service.ts';
import * as repo from './repo.ts';

const missing = () => notFound('Không tìm thấy năng lực');
const invalid = (message: string) =>
  new AppError(422, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', [{ path: 'attributes', message }]);

function checkAttributes(current: repo.CapabilityRow, next: repo.CapabilityRow['attributes']): void {
  if (new Set(next.map((a) => a.attribute)).size !== next.length) throw invalid('Thuộc tính bị lặp');
  if (current.capability_type === 'PRODUCT') return;
  const [a, ...rest] = next;
  const [was] = current.attributes;
  if (rest.length || a!.attribute !== was!.attribute) {
    throw invalid(`Loại năng lực này chỉ có một thuộc tính là ${was!.attribute}`);
  }
  const { unit } = repo.STORAGE[current.capability_type];
  if (unit === null && a!.value !== null) throw invalid('Chứng chỉ không có giá trị để so sánh');
  if (unit !== null && a!.value !== null && a!.unit !== unit) throw invalid(`Đơn vị phải là ${unit}`);
}

export function updateCapability(pool: Pool, tenantId: string, id: string, patch: z.output<typeof CapabilityPatch>) {
  return withTransaction(pool, async (db) => {
    const type = await repo.lockCapabilityType(db, tenantId, id);
    if (!type) throw missing();
    const [current] = await repo.findCapabilities(db, tenantId, [id]);
    if (patch.attributes) checkAttributes(current!, patch.attributes);
    await repo.updateCapability(db, id, type, patch);
    await reassessAffected(db, tenantId, { capabilityId: id });
    return (await repo.findCapabilities(db, tenantId, [id]))[0]!;
  });
}

export function addEvidence(pool: Pool, tenantId: string, capabilityId: string, body: z.output<typeof NewEvidenceBody>) {
  return withTransaction(pool, async (db) => {
    if (!(await repo.lockCapabilityType(db, tenantId, capabilityId))) throw missing();

    let documentId: string | null;
    if (body.replaces_evidence_id) {
      documentId = await repo.findCurrentDocument(db, capabilityId, body.replaces_evidence_id);
      if (!documentId) throw conflict('EVIDENCE_NOT_CURRENT', 'Minh chứng cần thay không phải bản đang dùng');
      await repo.unlinkEvidence(db, capabilityId, body.replaces_evidence_id);
    } else {
      documentId = await repo.createDocument(db, tenantId, body.document_title);
    }
    // Chưa tải file thật lên (giai đoạn 4) nên băm phần mô tả.
    await repo.addEvidence(db, { ...body, tenantId, capabilityId, documentId, sha256: sha256(JSON.stringify(body)) });
    await reassessAffected(db, tenantId, { capabilityId });
    return (await repo.findCapabilities(db, tenantId, [capabilityId]))[0]!;
  });
}
