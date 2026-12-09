// Runs the TypeScript fixture generator with tsx (workspace packages export TypeScript sources).
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = fileURLToPath(new URL('./generate-fixtures.ts', import.meta.url));
const r = spawnSync(process.execPath, ['--import', 'tsx', script], { cwd: root, stdio: 'inherit' });
process.exit(r.status ?? 1);
