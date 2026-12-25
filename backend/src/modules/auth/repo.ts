import type { Db } from '../../db/pool.ts';

export interface DemoUser {
  user_id: string;
  full_name: string;
  membership_id: string;
  tenant_id: string;
  tenant_name: string;
  roles: string[];
}

/** Chỉ lấy người dùng minh họa (không có mật khẩu) đang hoạt động. */
export async function findDemoUsers(db: Db, userId?: string): Promise<DemoUser[]> {
  const { rows } = await db.query<DemoUser>(
    `SELECT u.user_id, u.full_name, m.membership_id, m.tenant_id, o.legal_name AS tenant_name,
            array_agg(r.role_code ORDER BY r.role_code) AS roles
       FROM app_user u
       JOIN membership m USING (user_id)
       JOIN organization o USING (tenant_id)
       JOIN membership_role mr USING (membership_id)
       JOIN role r USING (role_id)
      WHERE u.password_hash IS NULL AND u.status = 'ACTIVE' AND m.status = 'ACTIVE'
        AND ($1::uuid IS NULL OR u.user_id = $1)
      GROUP BY u.user_id, m.membership_id, o.tenant_id
      ORDER BY u.full_name`,
    [userId ?? null],
  );
  return rows;
}
