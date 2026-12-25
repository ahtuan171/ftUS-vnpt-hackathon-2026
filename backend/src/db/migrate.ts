import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import type pg from 'pg';
import { withTransaction } from './pool.ts';

export const MIGRATIONS_DIR = new URL('../../db/migrations/', import.meta.url);

/**
 * Chạy các file `NNN_ten.sql` chưa chạy, theo thứ tự tên. Tất cả nằm trong một transaction:
 * một file lỗi thì database giữ nguyên như trước khi chạy.
 */
export async function migrate(pool: pg.Pool, dir: URL = MIGRATIONS_DIR): Promise<string[]> {
  const files = (await readdir(dir)).filter((f) => /^\d{3}_\w+\.sql$/.test(f)).sort();

  return withTransaction(pool, async (client) => {
    // Khóa để hai tiến trình không cùng chạy migration.
    await client.query('SELECT pg_advisory_xact_lock(727001)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migration (
        filename   text PRIMARY KEY,
        checksum   char(64) NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    const { rows } = await client.query<{ filename: string; checksum: string }>(
      'SELECT filename, checksum FROM schema_migration',
    );
    const applied = new Map(rows.map((r) => [r.filename, r.checksum]));

    const ran: string[] = [];
    for (const file of files) {
      const sql = await readFile(new URL(file, dir), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = applied.get(file);
      if (previous === checksum) continue;
      if (previous) {
        throw new Error(
          `${file} đã chạy rồi nhưng nội dung bị sửa. Tạo file migration mới, hoặc chạy "npm run db:reset" nếu chỉ là dữ liệu trên máy.`,
        );
      }
      await client.query(sql);
      await client.query('INSERT INTO schema_migration (filename, checksum) VALUES ($1, $2)', [
        file,
        checksum,
      ]);
      ran.push(file);
    }
    return ran;
  });
}

/** Xóa toàn bộ dữ liệu. Chỉ chạy với database trên máy này. */
export async function dropAll(pool: pg.Pool, connectionString: string): Promise<void> {
  const { hostname } = new URL(connectionString);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    throw new Error(`Từ chối xóa database trên máy khác (${hostname})`);
  }
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
}
