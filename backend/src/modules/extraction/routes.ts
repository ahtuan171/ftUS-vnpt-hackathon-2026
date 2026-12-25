import { AsyncResource } from 'node:async_hooks';
import { type RequestHandler, Router } from 'express';
import multer from 'multer';
import { UploadFields } from '../../contracts/bidexpand.ts';
import { AppError } from '../../lib/errors.ts';
import { pathId, readBody } from '../../lib/http.ts';
import { currentUser } from '../auth/middleware.ts';
import * as service from './service.ts';

const MAX_MB = 50; // Bằng giới hạn trong proto/ai_worker.proto

const parseForm = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1, fields: 10, fieldSize: 10_000 },
  defParamCharset: 'utf8', // Mặc định là latin1, làm hỏng tên file tiếng Việt
}).single('file');

const readForm: RequestHandler = (req, res, done) => {
  // multer gọi lại từ sự kiện của luồng dữ liệu nên làm mất người thao tác (`actor`).
  const next = AsyncResource.bind(done);
  parseForm(req, res, (err: unknown) => {
    if (!err) return next();
    next(
      err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
        ? new AppError(413, 'FILE_TOO_LARGE', `File lớn hơn ${MAX_MB} MB`)
        : new AppError(422, 'INVALID_UPLOAD', 'Không đọc được form tải file; gửi 1 file ở trường `file`'),
    );
  });
};

export function extractionRoutes(deps: service.ExtractionDeps): Router {
  const router = Router();

  router.post('/tenders/upload', readForm, async (req, res) => {
    if (!req.file) throw new AppError(422, 'INVALID_UPLOAD', 'Thiếu file ở trường `file`');
    const fields = readBody(req, UploadFields);
    const file = { name: req.file.originalname, data: req.file.buffer };
    res.status(201).json(await service.upload(deps, currentUser(req).tenant_id, file, fields));
  });

  router.get('/jobs/:id', async (req, res) => {
    res.json(await service.getJob(deps.pool, currentUser(req).tenant_id, pathId(req)));
  });

  router.post('/jobs/:id/retry', async (req, res) => {
    res.json(await service.retry(deps, currentUser(req).tenant_id, pathId(req)));
  });

  return router;
}
