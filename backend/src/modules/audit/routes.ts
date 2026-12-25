import { Router } from 'express';
import type { Pool } from 'pg';
import { AuditQuery } from '../../contracts/audit.ts';
import { currentUser } from '../auth/middleware.ts';

export function auditRoutes(pool: Pool): Router {
  const router = Router();

  router.get('/audit-log', async (req, res) => {
    const { entity_id, before, limit } = AuditQuery.parse(req.query);
    const { rows } = await pool.query(
      `SELECT a.seq::float8 AS seq, a.occurred_at, u.full_name AS actor, a.action, a.entity_table AS entity,
              a.entity_pk AS entity_id, a.changes_json AS changes
         FROM audit_log a
         JOIN membership m ON m.membership_id = a.actor_membership_id
         JOIN app_user u USING (user_id)
        WHERE a.tenant_id = $1 AND ($2::uuid IS NULL OR a.entity_pk = $2) AND ($3::bigint IS NULL OR a.seq < $3)
        ORDER BY a.seq DESC LIMIT $4`,
      [currentUser(req).tenant_id, entity_id ?? null, before ?? null, limit],
    );
    res.json({ items: rows });
  });

  return router;
}
