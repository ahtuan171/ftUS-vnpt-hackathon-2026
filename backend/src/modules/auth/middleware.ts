import type { Request, RequestHandler } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod';
import { actor } from '../../lib/actor.ts';
import { AppError } from '../../lib/errors.ts';
import { type DemoUser, findDemoUsers } from './repo.ts';

export type RoleCode = 'BID_MANAGER' | 'APPROVER';

const current = new WeakMap<Request, DemoUser>();

/**
 * Nhận người dùng từ header `X-Demo-User`. Không phải bảo mật: ai cũng tự khai được,
 * nên chỉ bật khi `DEMO_AUTH=true` và chỉ dùng với dữ liệu giả lập hoặc công khai.
 */
export function authenticate(pool: Pool, demoAuth: boolean): RequestHandler {
  return async (req, _res, next) => {
    const userId = z.uuid().safeParse(req.get('X-Demo-User'));
    const [user] = demoAuth && userId.success ? await findDemoUsers(pool, userId.data) : [];
    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Chưa chọn người dùng hợp lệ');
    current.set(req, user);
    actor.run(user.membership_id, next);
  };
}

/** Người đang thao tác; `tenant_id` ở đây dùng để lọc mọi truy vấn dữ liệu riêng của công ty. */
export function currentUser(req: Request): DemoUser {
  const user = current.get(req);
  if (!user) throw new Error('Route này chưa đi qua authenticate');
  return user;
}

export function requireRole(role: RoleCode): RequestHandler {
  return (req, _res, next) => {
    if (!currentUser(req).roles.includes(role)) {
      throw new AppError(403, 'FORBIDDEN', 'Người dùng không có quyền thực hiện việc này', {
        required_role: role,
      });
    }
    next();
  };
}
