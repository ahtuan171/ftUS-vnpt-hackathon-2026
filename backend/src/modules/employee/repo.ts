import type { z } from 'zod';
import type { AvailabilityPatch, Employee } from '../../contracts/bidscale.ts';
import type { Db } from '../../db/pool.ts';

export type EmployeeRow = z.output<typeof Employee>;

export async function findEmployees(db: Db, tenantId: string, id?: string): Promise<EmployeeRow[]> {
  const { rows } = await db.query<EmployeeRow>(
    `SELECT e.employee_id, e.employee_code, e.full_name, e.active_flag AS active,
            coalesce((SELECT jsonb_agg(jsonb_build_object('skill_code', s.skill_code, 'skill_name', s.skill_name,
                               'proficiency_level', rs.proficiency_level) ORDER BY s.skill_code)
                        FROM resource_skill rs JOIN skill s USING (skill_id)
                       WHERE rs.employee_id = e.employee_id), '[]') AS skills,
            coalesce((SELECT jsonb_agg(jsonb_build_object('availability_id', a.availability_id,
                               'bucket_start', a.bucket_start, 'bucket_end', a.bucket_end,
                               'allocated_hours', a.allocated_hours, 'committed_hours', a.committed_hours,
                               'free_hours', a.allocated_hours - a.committed_hours) ORDER BY a.bucket_start)
                        FROM resource_availability a WHERE a.employee_id = e.employee_id), '[]') AS availability
       FROM employee_resource e
      WHERE e.tenant_id = $1 AND ($2::uuid IS NULL OR e.employee_id = $2)
      ORDER BY e.employee_code`,
    [tenantId, id ?? null],
  );
  return rows;
}

export async function updateAvailability(
  db: Db, employeeId: string, patch: z.output<typeof AvailabilityPatch>,
): Promise<void> {
  await db.query(
    `UPDATE resource_availability SET allocated_hours = coalesce($3, allocated_hours),
                                      committed_hours = coalesce($4, committed_hours)
      WHERE employee_id = $1 AND availability_id = $2`,
    [employeeId, patch.availability_id, patch.allocated_hours ?? null, patch.committed_hours ?? null],
  );
}
