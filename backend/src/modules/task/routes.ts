import { Router } from 'express';
import type { Pool } from 'pg';
import { TaskPatch } from '../../contracts/bidexpand.ts';
import { withTransaction } from '../../db/pool.ts';
import { notFound } from '../../lib/errors.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { findBidCase } from '../assessment/repo.ts';
import { currentUser } from '../auth/middleware.ts';
import { findTasks, updateTask } from './repo.ts';

export function taskRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/bid-cases/:id/tasks', async (req, res) => {
    const { tenant_id } = currentUser(req);
    const bidCaseId = pathId(req);
    if (!(await findBidCase(pool, tenant_id, bidCaseId))) throw notFound('Không tìm thấy hồ sơ theo đuổi');
    res.json({ items: await findTasks(pool, tenant_id, { bidCaseId }) });
  });

  router.patch('/tasks/:id', async (req, res) => {
    const { tenant_id } = currentUser(req);
    const taskId = pathId(req);
    const body = readBody(req, TaskPatch);
    const [task] = await withTransaction(pool, async (db) => {
      await updateTask(db, tenant_id, taskId, body);
      return findTasks(db, tenant_id, { taskId });
    });
    if (!task) throw notFound('Không tìm thấy công việc');
    res.json(task);
  });

  return router;
}
