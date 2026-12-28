// What earlier versions of the app really stored, made by their own code: takes that commit out of git and lets it import pictures, save them and answer for a print.
// Run from the repository: node tools/fixtures/learned-before/make.mjs   (needs the git history, so the results are kept beside this file)
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../../..'), out = join(here, 'out');
rmSync(out, { recursive: true, force: true });
// The first is what was in use when prints and sharing came; the second knew both, and was only ever tried out.
for (const sha of ['626872cb', '5b6787b8']) {
  const at = join(out, sha), app = join(at, 'apps/web/src/state');
  mkdirSync(at, { recursive: true });
  execFileSync('git', ['archive', '-o', join(out, `${sha}.tar`), sha, 'packages', 'apps', 'tsconfig*.json', 'tools/designFolder.ts', 'tools/ownerOnly.ts'], { cwd: root });
  execFileSync('tar', ['-xf', `../${sha}.tar`], { cwd: at });
  copyFileSync(join(here, 'write.ts'), join(app, 'write-before.test.ts'));
  const alias = Object.fromEntries(readdirSync(join(at, 'packages')).map((p) => [`@charm-studio/${p}`, join(at, 'packages', p, 'src/index.ts')]));
  writeFileSync(join(at, 'vitest.config.mjs'), `export default ${JSON.stringify({ resolve: { alias }, test: { include: ['apps/web/src/state/write-before.test.ts'], testTimeout: 60000 } })};\n`);
  execFileSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', '--root', at, '--config', join(at, 'vitest.config.mjs')], { cwd: at, stdio: 'inherit', env: { ...process.env, LEARNED_OUT: join(here, `${sha}.json`) } });
}
rmSync(out, { recursive: true, force: true });
