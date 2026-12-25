import { Router } from 'express';
import type { Pool } from 'pg';
import { AssignmentDecisionBody, OptimizeBody, ReassignBody } from '../../contracts/bidscale.ts';
import { ReviewDecision } from '../../contracts/common.ts';
import { pathId, readBody } from '../../lib/http.ts';
import type { WorkerClient } from '../../worker/client.ts';
import { currentUser, requireRole } from '../auth/middleware.ts';
import { listVersions } from './repo.ts';
import * as service from './service.ts';

export function portfolioRoutes(pool: Pool, worker: WorkerClient): Router {
  const router = Router();

  router.post('/portfolios/optimize', async (req, res) => {
    const body = readBody(req, OptimizeBody);
    res.status(201).json(await service.optimize(pool, worker, currentUser(req).tenant_id, body));
  });

  router.get('/portfolio-versions', async (req, res) => {
    res.json({ items: await listVersions(pool, currentUser(req).tenant_id) });
  });

  router.get('/portfolio-versions/:id', async (req, res) => {
    res.json(await service.getVersion(pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.post('/portfolio-versions/:id/decision', requireRole('APPROVER'), async (req, res) => {
    const body = readBody(req, ReviewDecision);
    res.json(await service.decideVersion(pool, currentUser(req), pathId(req), body));
  });

  router.post('/assignments/:id/decision', requireRole('BID_MANAGER'), async (req, res) => {
    const body = readBody(req, AssignmentDecisionBody);
    res.json(await service.decideAssignment(pool, currentUser(req), pathId(req), body));
  });

  router.post('/assignments/:id/reassign', requireRole('BID_MANAGER'), async (req, res) => {
    const body = readBody(req, ReassignBody);
    res.status(201).json(await service.reassign(pool, currentUser(req), pathId(req), body));
  });

  return router;
}
