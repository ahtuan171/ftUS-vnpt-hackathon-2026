import { Router } from 'express';
import type { Pool } from 'pg';
import { NewRequirementBody, RequirementReviewBody, TenderPatch } from '../../contracts/bidexpand.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { currentUser } from '../auth/middleware.ts';
import { listTenders } from './repo.ts';
import * as service from './service.ts';

export function tenderRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/tenders', async (req, res) => {
    res.json({ items: await listTenders(pool, currentUser(req).tenant_id) });
  });

  router.patch('/tenders/:id', async (req, res) => {
    const body = readBody(req, TenderPatch);
    res.json(await service.updateTender(pool, currentUser(req).tenant_id, pathId(req), body));
  });

  router.get('/tenders/:id/requirements', async (req, res) => {
    res.json({ items: await service.requirementsOf(pool, currentUser(req).tenant_id, pathId(req)) });
  });

  router.post('/tenders/:id/requirements', async (req, res) => {
    const body = readBody(req, NewRequirementBody);
    res.status(201).json(await service.addRequirement(pool, currentUser(req).tenant_id, pathId(req), body));
  });

  router.patch('/requirements/:id/review', async (req, res) => {
    const body = readBody(req, RequirementReviewBody);
    res.json(await service.reviewRequirement(pool, currentUser(req), pathId(req), body));
  });

  return router;
}
