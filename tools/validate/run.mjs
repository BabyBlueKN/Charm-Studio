import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const local = (path) => fileURLToPath(new URL(path, import.meta.url));
const generator = local('generate-fixtures.mjs');
const python = local(process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  if (result.error) {
    console.error(`Could not start ${command}: ${result.error.message}`);
    process.exit(1);
  }
  if (result.signal) {
    console.error(`${command} was terminated by ${result.signal}`);
    process.exit(1);
  }
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(generator)) {
  console.error('Missing tools/validate/generate-fixtures.mjs. Add the fixture generator before running this command.');
  process.exit(1);
}

if (!existsSync(python)) {
  run('python', ['-m', 'venv', local('.venv')]);
}
run(python, ['-I', '-m', 'pip', 'install', '-r', local('requirements.txt')]);
run(process.execPath, [generator]);
run(python, ['-I', local('validate.py'), local('out/manifest.json'), '--report', local('out/report.json')]);
const studio = process.env.BAMBU_STUDIO_DIR ?? 'C:/Program Files/Bambu Studio';
// Use the same installed Studio for catalog and export validation.
run(python, ['-I', local('catalog.py'), fileURLToPath(new URL('../../packages/catalog/data/bambu.json', import.meta.url)), '--studio', join(studio, 'resources')]);
// Phase 7: Bambu Studio project export, loaded and sliced by the installed Bambu Studio, then the
// files it saves compared with ours. Needs Bambu Studio; skipped (and reported) without it.
if (existsSync(`${studio}/bambu-studio.exe`)) {
  run(process.execPath, ['--import', 'tsx', fileURLToPath(new URL('../bambu/check-export.ts', import.meta.url)), '--studio', studio]);
  run(python, ['-I', local('bambu_export.py'), fileURLToPath(new URL('../bambu/out/export.json', import.meta.url))]);
} else {
  console.log(`bambu export: not run (Bambu Studio not found at ${studio}; set BAMBU_STUDIO_DIR)`);
}
