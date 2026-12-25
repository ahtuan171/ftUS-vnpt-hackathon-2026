import { pino } from 'pino';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool } from './db/pool.ts';
import { diskStorage } from './lib/storage.ts';
import { createJobQueue } from './modules/extraction/queue.ts';
import { requeueOpenJobs, runJob } from './modules/extraction/service.ts';
import { createWorkerClient } from './worker/client.ts';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });

if (config.DEMO_AUTH) log.warn('DEMO_AUTH đang bật: ai cũng chọn được người dùng');

const pool = createPool(config.DATABASE_URL);
// Kết nối rảnh bị ngắt (Postgres khởi động lại) không được làm sập server.
pool.on('error', (err) => log.error({ err }, 'Mất kết nối database'));

// Kết nối khi có lời gọi đầu tiên, nên backend vẫn chạy khi worker chưa bật.
const worker = createWorkerClient(config.WORKER_ADDRESS);

const storage = diskStorage(config.STORAGE_DIR);
const queue = createJobQueue({
  redisUrl: config.REDIS_URL,
  log,
  run: (jobId, lastAttempt) => runJob({ pool, log, storage, worker }, jobId, lastAttempt),
});
const requeue = () =>
  requeueOpenJobs(pool, queue).catch((err: unknown) => log.warn({ err }, 'Chưa đưa lại được job dở vào hàng đợi'));
const requeueTimer = setInterval(requeue, 30_000);

// Chỉ nghe trên máy cục bộ: bản demo chưa có đăng nhập thật.
const server = createApp({ log, pool, worker, demoAuth: config.DEMO_AUTH, storage, queue }).listen(config.PORT, '127.0.0.1', (err) => {
  if (err) {
    log.fatal({ err }, 'Không mở được cổng');
    process.exit(1);
  }
  log.info({ port: config.PORT }, 'Backend đã chạy');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () =>
    server.close(async () => {
      clearInterval(requeueTimer);
      await queue.close();
      worker.close();
      await pool.end();
      process.exit(); // Redis tắt thì kết nối đang thử lại sẽ giữ tiến trình mãi
    }),
  );
}
