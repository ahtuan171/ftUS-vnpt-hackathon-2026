import express, { type Express } from 'express';
import type { Pool } from 'pg';
import type { Logger } from 'pino';
import { AppError, errorHandler, notFoundHandler } from './lib/errors.ts';
import type { Storage } from './lib/storage.ts';
import { assessmentRoutes } from './modules/assessment/routes.ts';
import { auditRoutes } from './modules/audit/routes.ts';
import { authenticate } from './modules/auth/middleware.ts';
import { demoUserRoutes, meRoutes } from './modules/auth/routes.ts';
import { capabilityRoutes } from './modules/capability/routes.ts';
import { consolidationRoutes } from './modules/consolidation/routes.ts';
import { employeeRoutes } from './modules/employee/routes.ts';
import type { JobQueue } from './modules/extraction/queue.ts';
import { extractionRoutes } from './modules/extraction/routes.ts';
import { packageRoutes } from './modules/package/routes.ts';
import { portfolioRoutes } from './modules/portfolio/routes.ts';
import { taskRoutes } from './modules/task/routes.ts';
import { tenderRoutes } from './modules/tender/routes.ts';
import type { WorkerClient } from './worker/client.ts';

export interface AppDeps {
  log: Logger;
  pool: Pool;
  worker: WorkerClient;
  demoAuth: boolean;
  storage: Storage;
  queue: JobQueue;
}

export function createApp({ log, pool, worker, demoAuth, storage, queue }: AppDeps): Express {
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
  if (demoAuth) api.use(demoUserRoutes(pool));
  api.use(authenticate(pool, demoAuth)); // Mọi route bên dưới đều cần người dùng
  api.use(meRoutes());
  api.use(tenderRoutes(pool));
  api.use(extractionRoutes({ pool, log, storage, queue }));
  api.use(capabilityRoutes(pool));
  api.use(assessmentRoutes(pool, worker));
  api.use(taskRoutes(pool));
  api.use(employeeRoutes(pool));
  api.use(consolidationRoutes(pool, worker));
  api.use(portfolioRoutes(pool, worker));
  api.use(packageRoutes(pool));
  api.use(auditRoutes(pool));
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler(log));
  return app;
}
