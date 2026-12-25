import type { Db } from '../../db/pool.ts';
import { reassessAffected } from '../assessment/service.ts';
import { revalidate } from '../consolidation/service.ts';

/**
 * Gọi trong cùng transaction mỗi khi năng lực, minh chứng hoặc yêu cầu đổi (BR-12, BR-14),
 * để đánh giá và việc dùng chung không còn dựa trên dữ liệu cũ.
 */
export async function onDataChanged(
  db: Db, tenantId: string, changed: Parameters<typeof reassessAffected>[2],
): Promise<void> {
  const bidCaseIds = await reassessAffected(db, tenantId, changed);
  if (bidCaseIds.length) await revalidate(db, tenantId, bidCaseIds);
}
