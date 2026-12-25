import type { Request } from 'express';
import type { z } from 'zod';
import { idParams } from '../contracts/common.ts';

/** `{id}` trong đường dẫn; sai định dạng UUID thì trả 422. */
export const pathId = (req: Request): string => idParams.parse(req.params).id;

/** Body đã kiểm tra theo hợp đồng. Không gửi body thì coi là `{}`. */
export const readBody = <T extends z.ZodType>(req: Request, schema: T): z.output<T> =>
  schema.parse(req.body ?? {});
