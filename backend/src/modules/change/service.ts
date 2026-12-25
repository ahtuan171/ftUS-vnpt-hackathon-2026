import type { Db } from '../../db/pool.ts';
import { reassessAffected } from '../assessment/service.ts';
import { revalidate } from '../consolidation/service.ts';
import { refreshPackages } from '../package/service.ts';
import { syncTasks } from '../task/repo.ts';

/** Kết quả đánh giá vừa đổi: xét lại mọi thứ được tạo ra từ nó, trong cùng transaction. */
export async function onAssessed(db: Db, tenantId: string, bidCaseIds: string[]): Promise<void> {
  await syncTasks(db, tenantId, bidCaseIds);
  await revalidate(db, tenantId, bidCaseIds);
  await refreshPackages(db, tenantId, bidCaseIds);
}

/**
 * Gọi trong cùng transaction mỗi khi năng lực, minh chứng hoặc yêu cầu đổi (BR-12, BR-14),
 * để đánh giá, việc dùng chung và hồ sơ không còn dựa trên dữ liệu cũ.
 */
export async function onDataChanged(
  db: Db, tenantId: string, changed: Parameters<typeof reassessAffected>[2],
): Promise<void> {
  const bidCaseIds = await reassessAffected(db, tenantId, changed);
  if (bidCaseIds.length) await onAssessed(db, tenantId, bidCaseIds);
}
