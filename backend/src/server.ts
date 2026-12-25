import { pino } from 'pino';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });

// Chỉ nghe trên máy cục bộ: bản demo chưa có đăng nhập thật.
const server = createApp({ log }).listen(config.PORT, '127.0.0.1', (err) => {
  if (err) {
    log.fatal({ err }, 'Không mở được cổng');
    process.exit(1);
  }
  log.info({ port: config.PORT }, 'Backend đã chạy');
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close());
}
