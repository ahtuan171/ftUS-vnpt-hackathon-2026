import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diskStorage } from '../src/lib/storage.ts';
import type { JobQueue } from '../src/modules/extraction/queue.ts';

/** Xóa ở global-setup khi mọi test đã xong. */
export const TEMP_DIR = join(tmpdir(), 'bidscale-test');

export const tempStorage = async () => diskStorage(join(TEMP_DIR, randomUUID()));

/** Hàng đợi chỉ ghi nhớ mã job, để test tự quyết định lúc nào chạy. */
export function manualQueue(): JobQueue & { waiting: string[] } {
  const waiting: string[] = [];
  return {
    waiting,
    add: async (jobId) => void waiting.push(jobId),
    close: async () => {},
  };
}
