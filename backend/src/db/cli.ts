import { loadConfig } from '../config.ts';
import { dropAll, migrate } from './migrate.ts';
import { createPool } from './pool.ts';

const { DATABASE_URL } = loadConfig();
const pool = createPool(DATABASE_URL);
const command = process.argv[2];

try {
  if (command === 'reset') {
    await dropAll(pool, DATABASE_URL);
    console.log('Đã xóa toàn bộ dữ liệu');
  } else if (command !== 'migrate') {
    throw new Error('Dùng: cli.ts migrate | reset');
  }
  const ran = await migrate(pool);
  console.log(ran.length ? `Đã chạy: ${ran.join(', ')}` : 'Schema đã mới nhất');
} finally {
  await pool.end();
}
