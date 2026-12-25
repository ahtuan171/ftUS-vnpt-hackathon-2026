import { afterAll, beforeAll, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.ts';
import { DEMO_TENANT_ID, seed } from '../src/db/seed.ts';
import { stableId } from '../src/lib/stable-id.ts';
import { TEST_DATABASE_URL } from './database.ts';

const pool = createPool(TEST_DATABASE_URL);
beforeAll(() => seed(pool));
afterAll(() => pool.end());

const TABLES = [
  'organization', 'app_user', 'role', 'membership', 'membership_role', 'employee_resource', 'skill',
  'resource_skill', 'resource_availability', 'source_system', 'tender', 'notice_version', 'document',
  'document_version', 'notice_attachment', 'evidence', 'requirement', 'requirement_source',
];

async function counts() {
  const { rows } = await pool.query(
    TABLES.map((t) => `SELECT '${t}' AS t, count(*)::int AS n FROM ${t}`).join(' UNION ALL '),
  );
  return Object.fromEntries(rows.map((r) => [r.t, r.n]));
}

it('nạp đủ bộ mẫu và chạy lại không trùng', async () => {
  const first = await counts();
  expect(first).toMatchObject({
    organization: 1, app_user: 2, employee_resource: 5, resource_skill: 6, tender: 3,
    notice_version: 3, document: 3, evidence: 27, requirement: 27, requirement_source: 27,
  });
  await seed(pool);
  expect(await counts()).toEqual(first);
});

it('chạy lại không ghi đè chỉnh sửa của người dùng', async () => {
  const id = stableId('availability:NV5');
  const set = (hours: number) =>
    pool.query('UPDATE resource_availability SET allocated_hours = $2 WHERE availability_id = $1', [id, hours]);
  await set(9);
  try {
    await seed(pool);
    const { rows } = await pool.query(
      'SELECT allocated_hours FROM resource_availability WHERE availability_id = $1', [id],
    );
    expect(rows[0].allocated_hours).toBe(9);
  } finally {
    await set(12);
  }
});

it('mọi yêu cầu có trang và câu gốc từ tài liệu đính kèm đúng gói', async () => {
  const { rows } = await pool.query(
    `SELECT count(*)::int AS n
       FROM requirement r
       JOIN requirement_source USING (requirement_id)
       JOIN evidence e USING (evidence_id)
       JOIN notice_attachment a ON a.notice_version_id = r.notice_version_id AND a.version_id = e.version_id
      WHERE e.page_no IS NOT NULL AND e.source_quote <> ''`,
  );
  expect(rows[0].n).toBe(27);
});

it('giữ đúng ngưỡng, hạn nộp và giờ của bộ mẫu', async () => {
  const ram = await pool.query('SELECT * FROM requirement WHERE requirement_id = $1', [
    stableId('requirement:T1-R06'),
  ]);
  expect(ram.rows[0]).toMatchObject({
    tenant_id: null, category: 'TECHNICAL', mandatory_status: 'MANDATORY', constraint_type: 'ram',
    constraint_operator: 'GTE', constraint_value_num: 16, constraint_unit: 'GB',
  });

  const notice = await pool.query('SELECT submission_deadline_at AS d FROM notice_version');
  expect(notice.rows.map((r) => r.d.toISOString())).toEqual(Array(3).fill('2027-01-15T10:00:00.000Z'));

  const hours = await pool.query(
    `SELECT employee_code, allocated_hours - committed_hours AS free
       FROM employee_resource JOIN resource_availability USING (employee_id)
      WHERE employee_resource.tenant_id = $1 ORDER BY employee_code`, [DEMO_TENANT_ID],
  );
  expect(hours.rows.map((r) => r.free)).toEqual([20, 20, 20, 25, 12]);
});
