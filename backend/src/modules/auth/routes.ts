import { Router } from 'express';
import type { Pool } from 'pg';
import { currentUser } from './middleware.ts';
import { findDemoUsers } from './repo.ts';

/** Mở cho màn hình chọn người dùng, chưa cần header. */
export function demoUserRoutes(pool: Pool): Router {
  return Router().get('/demo-users', async (_req, res) => {
    res.json({ items: await findDemoUsers(pool) });
  });
}

export function meRoutes(): Router {
  return Router().get('/me', (req, res) => {
    res.json(currentUser(req));
  });
}
