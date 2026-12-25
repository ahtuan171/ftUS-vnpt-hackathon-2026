import pg from 'pg';
import { actor } from '../lib/actor.ts';

// Mặc định `pg` trả NUMERIC dạng chuỗi, DATE và TIMESTAMPTZ dạng Date.
// Ở đây trả thẳng dạng dùng trong API: số, `yyyy-mm-dd` và ISO 8601.
// Giờ công và số tiền trong hệ thống đều nằm trong khoảng số chính xác của JavaScript.
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);
const parseTimestamp = pg.types.getTypeParser(pg.types.builtins.TIMESTAMPTZ) as (value: string) => Date;
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (value) => parseTimestamp(value).toISOString());

/** Pool hoặc client đang trong transaction; `repo` nhận kiểu này để dùng được cả hai. */
export type Db = pg.Pool | pg.PoolClient;

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({ connectionString, connectionTimeoutMillis: 5_000 });
}

export async function withTransaction<T>(
  pool: pg.Pool,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const membershipId = actor.getStore();
    // `true`: chỉ có hiệu lực trong transaction này, không dính sang người dùng khác qua pool.
    if (membershipId) await client.query(`SELECT set_config('app.membership_id', $1, true)`, [membershipId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    // Không rollback được thì bỏ hẳn kết nối, tránh trả transaction dở về pool.
    await client.query('ROLLBACK').catch((e: Error) => (broken = e));
    throw err;
  } finally {
    client.release(broken);
  }
}
