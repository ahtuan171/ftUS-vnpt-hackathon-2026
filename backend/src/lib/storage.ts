import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';

/** Nơi giữ file gốc. Hiện lưu trên ổ đĩa; chuyển sang MinIO thì chỉ thay file này. */
export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
}

export function diskStorage(dir: string): Storage {
  const root = resolve(dir);
  const pathOf = (key: string) => {
    const path = join(root, key);
    if (!path.startsWith(root + sep)) throw new Error(`Khóa file không hợp lệ: ${key}`);
    return path;
  };
  return {
    async put(key, data) {
      const path = pathOf(key);
      await mkdir(dirname(path), { recursive: true });
      // Ghi file tạm rồi đổi tên, để không bao giờ có file ghi dở dưới tên thật.
      const temp = `${path}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, data);
        await rename(temp, path);
      } finally {
        await rm(temp, { force: true });
      }
    },
    get: (key) => readFile(pathOf(key)),
  };
}
