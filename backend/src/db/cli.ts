import { loadConfig } from '../config.ts';
import { dropAll, migrate } from './migrate.ts';
import { createPool } from './pool.ts';
import { seed } from './seed.ts';

const { DATABASE_URL } = loadConfig();
const pool = createPool(DATABASE_URL);
const command = process.argv[2];

try {
  if (command === 'reset') {
    await dropAll(pool, DATABASE_URL);
    console.log('Đã xóa toàn bộ dữ liệu');
  } else if (command !== 'migrate' && command !== 'seed') {
    throw new Error('Dùng: cli.ts migrate | seed | reset');
  }
  const ran = await migrate(pool);
  console.log(ran.length ? `Đã chạy: ${ran.join(', ')}` : 'Schema đã mới nhất');
  if (command !== 'migrate') {
    await seed(pool);
    console.log('Đã có dữ liệu mẫu');
  }
} finally {
  await pool.end();
}
