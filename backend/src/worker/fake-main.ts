import { startFakeWorker } from './fake.ts';

const { address, stop } = await startFakeWorker(50051);
console.log(`Worker giả đang chạy ở ${address}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
