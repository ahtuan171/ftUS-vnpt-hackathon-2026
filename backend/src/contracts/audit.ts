import { z } from 'zod';
import { id, timestamp } from './common.ts';

export const AuditQuery = z.object({
  entity_id: id.optional().meta({ description: 'Chỉ xem nhật ký của một gói, năng lực, hồ sơ...' }),
  before: z.coerce.number().int().positive().optional().meta({ description: 'Trang sau: `seq` nhỏ nhất của trang trước' }),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const AuditEntry = z
  .object({
    seq: z.number().int().meta({ description: 'Lớn hơn là mới hơn' }),
    occurred_at: timestamp,
    actor: z.string(),
    action: z.enum(['CREATED', 'UPDATED', 'DELETED']),
    entity: z.string().meta({ description: 'Tên bảng, ví dụ `bid_case`, `requirement_review`' }),
    entity_id: id,
    changes: z.record(z.string(), z.object({ from: z.unknown(), to: z.unknown() })),
  })
  .meta({ id: 'AuditEntry' });
