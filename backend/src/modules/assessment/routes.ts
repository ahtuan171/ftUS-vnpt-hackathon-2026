import { Router } from 'express';
import type { Pool } from 'pg';
import { AssessmentDecisionBody, NewBidCaseBody } from '../../contracts/bidexpand.ts';
import { pathId, readBody } from '../../lib/http.ts';
import type { WorkerClient } from '../../worker/client.ts';
import { currentUser, requireRole } from '../auth/middleware.ts';
import { onAssessed } from '../change/service.ts';
import * as service from './service.ts';

export function assessmentRoutes(pool: Pool, worker: WorkerClient): Router {
  const router = Router();

  router.post('/bid-cases', async (req, res) => {
    const body = readBody(req, NewBidCaseBody);
    res.status(201).json(await service.createBidCase(pool, currentUser(req).tenant_id, body));
  });

  router.post('/bid-cases/:id/assessments', async (req, res) => {
    const { tenant_id } = currentUser(req);
    res.status(201).json(await service.runAssessment(pool, worker, tenant_id, pathId(req), onAssessed));
  });

  router.get('/bid-cases/:id/assessments/current', async (req, res) => {
    res.json(await service.currentAssessment(pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.post('/assessments/:id/decision', requireRole('APPROVER'), async (req, res) => {
    const body = readBody(req, AssessmentDecisionBody);
    res.json(await service.decide(pool, currentUser(req), pathId(req), body));
  });

  return router;
}
