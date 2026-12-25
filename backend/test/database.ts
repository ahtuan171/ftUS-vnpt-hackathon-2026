import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://bidscale:change-me@localhost:5432/bidscale_test';
