import { createHash } from 'node:crypto';

export const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

/** UUID cố định theo tên, để seed chạy nhiều lần vẫn ra cùng mã. */
export function stableId(name: string): string {
  const h = createHash('sha256').update(`bidscale-seed:${name}`).digest('hex');
  // Phiên bản 8 (RFC 9562): UUID tự định nghĩa cách sinh.
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
