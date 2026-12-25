import { Router } from 'express';
import type { Pool } from 'pg';
import { AnalyzeBody } from '../../contracts/bidscale.ts';
import { ReviewDecision } from '../../contracts/common.ts';
import { pathId, readBody } from '../../lib/http.ts';
import type { WorkerClient } from '../../worker/client.ts';
import { currentUser, requireRole } from '../auth/middleware.ts';
import { workloadSummary } from './repo.ts';
import * as service from './service.ts';

export function consolidationRoutes(pool: Pool, worker: WorkerClient): Router {
  const router = Router();

  router.post('/consolidation/analyze', async (req, res) => {
    const { bid_case_ids } = readBody(req, AnalyzeBody);
    res.json({ items: await service.analyze(pool, worker, currentUser(req).tenant_id, bid_case_ids) });
  });

  router.get('/clusters', async (req, res) => {
    res.json({ items: await service.listOpen(pool, currentUser(req).tenant_id) });
  });

  router.post('/clusters/:id/decision', requireRole('BID_MANAGER'), async (req, res) => {
    const body = readBody(req, ReviewDecision);
    res.json(await service.decide(pool, currentUser(req), pathId(req), body));
  });

  router.get('/workload-summary', async (req, res) => {
    res.json(await workloadSummary(pool, currentUser(req).tenant_id));
  });

  return router;
}
