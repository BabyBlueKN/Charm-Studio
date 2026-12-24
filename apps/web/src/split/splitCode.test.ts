/** The version of the code that works out a split (`splitCode.ts`): any of that code gives it another, and what is only shown does not. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { splitCode, splitFiles, splitVersion } from '../../splitCode';

it('is made of all code behind the parts: the mesh code, the defaults, the workers and the cutting library', () => {
  const { files, others } = splitFiles(), has = (end: string): boolean => files.some((f) => f.replace(/\\/g, '/').endsWith(end));
  for (const f of ['packages/mesh/src/cut.ts', 'packages/mesh/src/cleanSplit.ts', 'packages/mesh/src/pegs.ts', 'packages/mesh/src/magnets.ts', 'packages/mesh/src/ready.ts', 'packages/defaults/src/index.ts', 'packages/io/src/model.ts', 'src/split/worker.ts', 'src/split/pegs.worker.ts', 'src/split/holding.ts', 'src/split/readyJob.ts', 'src/split/lightenJob.ts', 'src/split/recipe.ts', 'src/split/keptResults.ts', 'src/state/modelColours.ts']) expect(has(f), f).toBe(true);
  for (const f of ['src/split/model.ts', 'src/split/ModelSplit.tsx', 'src/split/codeVersion.ts']) expect(has(f), f).toBe(false);
  expect(others.some((o) => /^manifold-3d \d/.test(o))).toBe(true);
});
it('is another when any file it is made of is, however far down, and not for other line ends', () => {
  const at = mkdtempSync(join(tmpdir(), 'split-code-')), put = (name: string, text: string) => writeFileSync(join(at, name), text), version = () => splitVersion([join(at, 'a.ts')]);
  try {
    put('a.ts', "import { b } from './b';\nimport type { D } from './d';\nexport const a: D = b;\n");
    put('b.ts', "export * from './c';\nconst w = () => new URL('./e.ts', import.meta.url);\n");
    put('c.ts', 'export const b = 1;\n'); put('d.ts', 'export type D = number;\n'); put('e.ts', 'export const e = 1;\n');
    const was = version();
    put('d.ts', 'export type D = string;\n');
    expect(version()).toBe(was);
    put('c.ts', 'export const b = 1;\r\n');
    expect(version()).toBe(was);
    put('c.ts', 'export const b = 2;\n');
    const next = version();
    expect(next).not.toBe(was);
    put('e.ts', 'export const e = 2;\n');
    expect(version()).not.toBe(next);
  } finally {
    rmSync(at, { recursive: true });
  }
});
it('takes the place of the empty one in the app', () => {
  const load = splitCode().load as (id: string) => string | null;
  expect(load('C:\\app\\src\\split\\codeVersion.ts')).toMatch(/^export const codeVersion = '[0-9a-f]{32}';$/);
  expect(load('/app/src/split/model.ts')).toBeNull();
});
