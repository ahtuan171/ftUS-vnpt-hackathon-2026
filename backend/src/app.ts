import express, { type Express } from 'express';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import { AppError, errorHandler, notFoundHandler } from './lib/errors.ts';

export interface AppDeps {
  log: Logger;
  pool: Pool;
}

export function createApp({ log, pool }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const start = performance.now();
    res.on('finish', () => {
      const ms = Math.round(performance.now() - start);
      log.info({ method: req.method, url: req.originalUrl, status: res.statusCode, ms }, 'request');
    });
    next();
  });
  app.use(express.json());

  app.get('/health', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
    } catch (err) {
      log.error({ err }, 'Không kết nối được database');
      throw new AppError(503, 'DATABASE_UNAVAILABLE', 'Không kết nối được database');
    }
    res.json({ status: 'ok' });
  });

  const api = express.Router();
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler(log));
  return app;
}
