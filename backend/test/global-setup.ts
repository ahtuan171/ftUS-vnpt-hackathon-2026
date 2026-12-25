import { rm } from 'node:fs/promises';
import type { Pool } from 'pg';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import { TEST_DATABASE_URL } from './database.ts';
import { TEMP_DIR } from './stubs.ts';

/** Tạo lại database test từ rỗng, nên migration luôn được thử từ đầu. */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^\w+_test$/.test(name)) throw new Error(`Tên database test phải kết thúc bằng _test: ${name}`);

  url.pathname = '/postgres';
  const admin = createPool(url.href);
  await dropApiDatabases(admin); // Còn sót nếu lần chạy trước bị ngắt giữa chừng
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);

  const pool = createPool(TEST_DATABASE_URL);
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }

  return async function teardown() {
    await rm(TEMP_DIR, { recursive: true, force: true });
    await dropApiDatabases(admin);
    await admin.end();
  };
}

/** Database riêng của từng file test, tạo trong api.ts. */
async function dropApiDatabases(admin: Pool): Promise<void> {
  const { rows } = await admin.query<{ datname: string }>(
    "SELECT datname FROM pg_database WHERE datname ~ '^api_[0-9a-f]{32}_test$'",
  );
  for (const { datname } of rows) await admin.query(`DROP DATABASE ${datname} WITH (FORCE)`);
}
