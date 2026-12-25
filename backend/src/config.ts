import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Địa chỉ gRPC của worker AI. */
  WORKER_ADDRESS: z.string().min(1).default('127.0.0.1:50051'),
  /** Hàng đợi trích xuất HSMT. */
  REDIS_URL: z.url({ protocol: /^rediss?$/ }).default('redis://127.0.0.1:6379'),
  /** Thư mục lưu file HSMT, tính từ nơi chạy lệnh. */
  STORAGE_DIR: z.string().min(1).default('storage'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Bật người dùng minh họa; không dùng với dữ liệu thật của doanh nghiệp. */
  DEMO_AUTH: z.stringbool().default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    throw new Error(`Cấu hình không hợp lệ:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
