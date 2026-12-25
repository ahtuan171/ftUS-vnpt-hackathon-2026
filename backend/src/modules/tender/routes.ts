import { Router } from 'express';
import type { Pool } from 'pg';
import { RequirementReviewBody } from '../../contracts/bidexpand.ts';
import { withTransaction } from '../../db/pool.ts';
import { notFound } from '../../lib/errors.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { reassessAffected } from '../assessment/service.ts';
import { currentUser } from '../auth/middleware.ts';
import { findNotice, findRequirements, listTenders, saveReview } from './repo.ts';

export function tenderRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/tenders', async (req, res) => {
    res.json({ items: await listTenders(pool, currentUser(req).tenant_id) });
  });

  router.get('/tenders/:id/requirements', async (req, res) => {
    const { tenant_id } = currentUser(req);
    const notice = await findNotice(pool, tenant_id, pathId(req));
    if (!notice) throw notFound('Không tìm thấy gói thầu');
    const filter = { noticeVersionId: notice.notice_version_id };
    res.json({ items: await findRequirements(pool, tenant_id, filter) });
  });

  router.patch('/requirements/:id/review', async (req, res) => {
    const { tenant_id, membership_id } = currentUser(req);
    const requirementId = pathId(req);
    const body = readBody(req, RequirementReviewBody);
    const requirement = await withTransaction(pool, async (db) => {
      const find = () => findRequirements(db, tenant_id, { requirementIds: [requirementId] });
      if (!(await find()).length) throw notFound('Không tìm thấy yêu cầu');
      await saveReview(db, { tenantId: tenant_id, membershipId: membership_id, requirementId, ...body });
      await reassessAffected(db, tenant_id, { requirementId });
      return (await find())[0];
    });
    res.json(requirement);
  });

  return router;
}
