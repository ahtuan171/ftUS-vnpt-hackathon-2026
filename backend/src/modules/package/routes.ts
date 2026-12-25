import { Router } from 'express';
import type { Pool } from 'pg';
import { ReviewDecision } from '../../contracts/common.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { currentUser, requireRole } from '../auth/middleware.ts';
import { findNoticeOf } from './repo.ts';
import * as service from './service.ts';
import { toXlsx } from './xlsx.ts';

export function packageRoutes(pool: Pool): Router {
  const router = Router();

  router.post('/bid-cases/:id/packages', async (req, res) => {
    res.status(201).json(await service.createVersion(pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.get('/bid-cases/:id/packages/current', async (req, res) => {
    res.json(await service.currentVersion(pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.get('/package-versions/:id', async (req, res) => {
    res.json(await service.getVersion(pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.post('/package-versions/:id/decision', requireRole('APPROVER'), async (req, res) => {
    const body = readBody(req, ReviewDecision);
    res.json(await service.decide(pool, currentUser(req), pathId(req), body));
  });

  router.post('/package-versions/:id/ready', async (req, res) => {
    res.json(await service.markReady(pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.get('/package-versions/:id/export.xlsx', async (req, res) => {
    const version = await service.getVersion(pool, currentUser(req).tenant_id, pathId(req));
    const file = await toXlsx(version, await findNoticeOf(pool, version.package_version_id));
    res.type('xlsx').attachment(`bang-dap-ung-v${version.version_no}.xlsx`).send(file);
  });

  return router;
}
