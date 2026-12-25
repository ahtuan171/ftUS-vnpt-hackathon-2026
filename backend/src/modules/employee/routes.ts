import { Router } from 'express';
import type { Pool } from 'pg';
import { AvailabilityPatch } from '../../contracts/bidscale.ts';
import { withTransaction } from '../../db/pool.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { currentUser, requireRole } from '../auth/middleware.ts';
import { findEmployees, updateAvailability } from './repo.ts';

export function employeeRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/employees', async (req, res) => {
    res.json({ items: await findEmployees(pool, currentUser(req).tenant_id) });
  });

  router.patch('/employees/:id/availability', requireRole('BID_MANAGER'), async (req, res) => {
    const { tenant_id } = currentUser(req);
    const id = pathId(req);
    const body = readBody(req, AvailabilityPatch);
    const employee = await withTransaction(pool, async (db) => {
      await db.query('SELECT 1 FROM employee_resource WHERE employee_id = $1 AND tenant_id = $2 FOR UPDATE', [id, tenant_id]);
      const [current] = await findEmployees(db, tenant_id, id);
      const bucket = current?.availability.find((a) => a.availability_id === body.availability_id);
      if (!bucket) throw notFound('Không tìm thấy nhân sự hoặc khoảng thời gian');
      const next = { ...bucket, ...body };
      if (next.committed_hours > next.allocated_hours) {
        throw conflict('COMMITTED_EXCEEDS_ALLOCATED', 'Giờ đã cam kết vượt giờ phân bổ');
      }
      await updateAvailability(db, id, body);
      return (await findEmployees(db, tenant_id, id))[0];
    });
    res.json(employee);
  });

  return router;
}
