import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';

/** Lỗi có chủ đích, trả về client dạng `{ code, message, details }`. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message);

/** Vi phạm luật nghiệp vụ. */
export const conflict = (code: string, message: string, details?: unknown) =>
  new AppError(409, code, message, details);

export const notFoundHandler: RequestHandler = (req) => {
  throw notFound(`Không có ${req.method} ${req.path}`);
};

function toAppError(err: unknown): AppError | null {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return new AppError(422, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', issues);
  }
  // Lỗi 4xx do Express ném ra: JSON hỏng, body quá lớn, URL sai mã hóa...
  if (err instanceof Error && 'status' in err && typeof err.status === 'number') {
    if (err.status >= 400 && err.status < 500) {
      return new AppError(err.status, 'BAD_REQUEST', 'Yêu cầu không đọc được');
    }
  }
  return null;
}

export function errorHandler(log: Logger): ErrorRequestHandler {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);
    let appError = toAppError(err);
    if (!appError) {
      // Chi tiết chỉ nằm trong log, không trả ra ngoài.
      log.error({ err, method: req.method, path: req.path }, 'Lỗi không lường trước');
      appError = new AppError(500, 'INTERNAL_ERROR', 'Lỗi hệ thống');
    }
    const { status, code, message, details } = appError;
    res.status(status).json({ code, message, details });
  };
}
