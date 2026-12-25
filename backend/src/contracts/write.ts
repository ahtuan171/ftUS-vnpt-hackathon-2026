import { writeFile } from 'node:fs/promises';
import { buildOpenApi } from './openapi.ts';

await writeFile(new URL('../../openapi.json', import.meta.url), JSON.stringify(buildOpenApi(), null, 2) + '\n');
console.log(`Đã ghi openapi.json`);
