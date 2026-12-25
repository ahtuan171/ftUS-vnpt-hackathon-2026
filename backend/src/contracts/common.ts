import { z } from 'zod';

export const id = z.uuid();
/** Database giữ 2 chữ số thập phân. */
export const hours = z.number().nonnegative().max(999_999);
export const timestamp = z.iso.datetime({ offset: true });
export const date = z.iso.date();
export const list = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item) });
export const idParams = z.object({ id });

export const ApiError = z
  .object({ code: z.string(), message: z.string(), details: z.unknown() })
  .meta({ id: 'Error' });

export const Decision = z
  .object({ decision: z.string(), reason: z.string().nullable(), decided_by: z.string(), decided_at: timestamp })
  .meta({ id: 'Decision', description: 'Ai đã duyệt, lúc nào, vì sao' });

/** Duyệt hoặc từ chối; từ chối phải ghi lý do. */
export const ReviewDecision = z
  .object({ decision: z.enum(['APPROVED', 'REJECTED']), reason: z.string().trim().min(1).optional() })
  .refine((b) => b.decision !== 'REJECTED' || b.reason, { path: ['reason'], message: 'Từ chối phải ghi lý do' })
  .meta({ id: 'ReviewDecision', description: 'REJECTED bắt buộc có reason' });
