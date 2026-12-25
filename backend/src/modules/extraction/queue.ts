import { setTimeout } from 'node:timers/promises';
import { Queue, Worker } from 'bullmq';
import type { Logger } from 'pino';

/** Hàng đợi chỉ giữ mã job; trạng thái thật nằm ở `ai_processing_job`. */
export interface JobQueue {
  /** Thêm job đang nằm trong hàng đợi thì không có tác dụng. */
  add(jobId: string): Promise<void>;
  close(): Promise<void>;
}

const QUEUE = 'extraction';
const ATTEMPTS = 3;

export interface QueueOptions {
  redisUrl: string;
  log: Logger;
  run: (jobId: string, lastAttempt: boolean) => Promise<void>;
  prefix?: string;
  /** Chờ trước lần thử lại đầu tiên; các lần sau gấp đôi. */
  backoffMs?: number;
  /** Chờ Redis tối đa bao lâu khi thêm job và khi tắt. */
  timeoutMs?: number;
}

/** Khi Redis tắt, lệnh của thư viện chờ mãi. Trả false nếu quá giờ. */
async function within(ms: number, work: Promise<unknown>): Promise<boolean> {
  const timer = new AbortController();
  const finished = work.then(() => true);
  try {
    return await Promise.race([finished, setTimeout(ms, false, { signal: timer.signal })]);
  } finally {
    timer.abort();
    finished.catch(() => {}); // Lỗi đến sau khi hết giờ thì không ai chờ nữa
  }
}

export function createJobQueue({ redisUrl, log, run, prefix = 'bidscale', backoffMs = 5_000, timeoutMs = 3_000 }: QueueOptions): JobQueue {
  const queue = new Queue(QUEUE, {
    prefix,
    connection: { url: redisUrl },
    defaultJobOptions: {
      attempts: ATTEMPTS,
      backoff: { type: 'exponential', delay: backoffMs },
      // Xóa khi xong để có thể thêm lại đúng mã job đó lúc thử lại.
      removeOnComplete: true,
      removeOnFail: true,
    },
  });
  const worker = new Worker(
    QUEUE,
    (job) => run(job.data.jobId, job.attemptsMade + 1 >= ATTEMPTS),
    { prefix, connection: { url: redisUrl, maxRetriesPerRequest: null }, concurrency: 2 },
  );
  let lastLogged = 0;
  const onError = (err: Error) => {
    // Khi Redis tắt, thư viện báo lỗi liên tục.
    if (Date.now() - lastLogged < 30_000) return;
    lastLogged = Date.now();
    log.error({ err }, 'Hàng đợi gặp lỗi kết nối');
  };
  queue.on('error', onError);
  worker.on('error', onError);

  return {
    async add(jobId) {
      // Hết giờ mà sau đó lệnh vẫn chạy thì cũng không thêm trùng.
      if (!(await within(timeoutMs, queue.add('extract', { jobId }, { jobId })))) throw new Error('Redis không trả lời');
    },
    async close() {
      // Job chưa xong khi hết giờ sẽ được chạy lại ở lần khởi động sau.
      await within(timeoutMs, Promise.all([worker.close(), queue.close()]));
    },
  };
}
