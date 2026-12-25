import { Router } from 'express';
import type { Pool } from 'pg';
import { CapabilityPatch, NewEvidenceBody } from '../../contracts/bidexpand.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { currentUser } from '../auth/middleware.ts';
import { findCapabilities } from './repo.ts';
import { addEvidence, updateCapability } from './service.ts';

export function capabilityRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/capabilities', async (req, res) => {
    res.json({ items: await findCapabilities(pool, currentUser(req).tenant_id) });
  });

  router.patch('/capabilities/:id', async (req, res) => {
    const body = readBody(req, CapabilityPatch);
    res.json(await updateCapability(pool, currentUser(req).tenant_id, pathId(req), body));
  });

  router.post('/capabilities/:id/evidence', async (req, res) => {
    const body = readBody(req, NewEvidenceBody);
    res.status(201).json(await addEvidence(pool, currentUser(req).tenant_id, pathId(req), body));
  });

  return router;
}
