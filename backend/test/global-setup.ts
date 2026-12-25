import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';
import { TEST_DATABASE_URL } from './database.ts';

/** Tạo lại database test từ rỗng, nên migration luôn được thử từ đầu. */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^\w+_test$/.test(name)) throw new Error(`Tên database test phải kết thúc bằng _test: ${name}`);

  url.pathname = '/postgres';
  const admin = createPool(url.href);
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
  } finally {
    await admin.end();
  }

  const pool = createPool(TEST_DATABASE_URL);
  try {
    await migrate(pool);
  } finally {
    await pool.end();
  }
}
