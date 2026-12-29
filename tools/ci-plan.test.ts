import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module without types
import { verdictOf } from './ci-ready.mjs';
// @ts-expect-error plain ES module without types
import { AREAS, WHOLE } from './ci-areas.mjs';
// @ts-expect-error plain ES module without types
import { belongs, blocksOf, documentsOnly, linksOf, numbersOf, planOf, reachOf } from './ci-plan.mjs';

type Links = Map<string, Set<string>>;
interface Machine { checks: boolean; unit: string[]; browser: string[]; built: string[]; parts: string[]; seconds: number }
interface Plan { documents: boolean; used: number; unsure: string[]; areas: string[]; each: Machine[]; left: string[] }

const root = fileURLToPath(new URL('..', import.meta.url));
const files = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(Boolean);
const links = linksOf(files, (f: string) => readFileSync(root + f, 'utf8')) as Links;
const times = JSON.parse(readFileSync(new URL('ci-times.json', import.meta.url), 'utf8')) as Record<string, number>;
const plan = (...changed: string[]): Plan => planOf({ changed, files, links, times, machines: 4 }) as Plan;
const unitOf = (p: Plan) => p.each.flatMap((m) => m.unit), browserOf = (p: Plan) => [...new Set(p.each.flatMap((m) => [...m.browser, ...m.built, ...m.parts]))];
const NUMBERS = 'packages/defaults/src/index.ts';

describe('the table of the browser tests', () => {
  const rows = Object.entries(AREAS as Record<string, { files: RegExp[]; specs: string[] }>);
  it('names only browser tests that are there', () => {
    const named = [...new Set([...(WHOLE as string[]), ...rows.flatMap(([, a]) => a.specs)])];
    expect(named.filter((n) => !files.includes(`apps/web/e2e/${n}.spec.ts`))).toEqual([]);
  });
  it('has files for every row', () => {
    expect(rows.filter(([, a]) => !files.some((f) => a.files.some((r) => r.test(f)))).map(([n]) => n)).toEqual([]);
  });
  it('is led to by every source of the app', () => {
    const sources = files.filter((f) => /^(apps\/web|packages\/[^/]+)\/src\/.+\.(tsx?|css)$/.test(f) && !/\.(test|testing|d)\.ts$/.test(f));
    expect(sources.length).toBeGreaterThan(700);
    expect(sources.filter((f) => !(belongs(f, links) as string[]).length)).toEqual([]);
  });
});

describe('what a change reaches', () => {
  const small: Record<string, string> = {
    'packages/a/package.json': '{"name":"@x/a","exports":{".":"./src/index.ts","./far":"./src/far.ts"}}',
    'packages/a/src/index.ts': "export * from './one';\nexport { two, type Two } from './two';\n",
    'packages/a/src/one.ts': 'export const one = 1;\n', 'packages/a/src/two.ts': 'export function two() {}\nexport interface Two { a: 1 }\n', 'packages/a/src/far.ts': 'export const far = 1;\n',
    'packages/a/src/work.ts': "new Worker(new URL('./one.ts', import.meta.url));\n",
    'packages/a/test/one.test.ts': "import { one } from '@x/a';\n", 'packages/a/test/two.test.ts': "import {\n  two as other,\n  type Two,\n} from '@x/a';\n",
    'packages/a/test/all.test.ts': "import * as all from '@x/a';\n", 'packages/a/test/type.test.ts': "import type { one } from '@x/a';\n",
    'packages/a/test/far.test.ts': "const { far } = await import('@x/a/far');\n", 'packages/a/test/read.test.ts': "readFileSync(join(here, 'list', 'table.csv'));\n",
    'packages/a/test/work.test.ts': "import '../src/work';\n", 'data/table.csv': 'a',
  };
  const web = linksOf(Object.keys(small), (f: string) => small[f]) as Links;
  const tests = (f: string) => [...(reachOf([f], web) as Map<string, number>).keys()].filter((t) => t.endsWith('.test.ts')).map((t) => t.slice(16, -8)).sort();

  it('follows a name through a package to the file that has it', () => {
    expect(tests('packages/a/src/one.ts')).toEqual(['all', 'one', 'work']);
    expect(tests('packages/a/src/two.ts')).toEqual(['all', 'two']);
  });
  it('follows workers, late imports and files that are read', () => {
    expect(tests('packages/a/src/far.ts')).toEqual(['far']);
    expect(tests('data/table.csv')).toEqual(['read']);
  });
  it('reaches a real test through real files', () => {
    expect((reachOf(['packages/mesh/src/pegs.ts'], links) as Map<string, number>).has('apps/web/src/split/recipe.test.ts')).toBe(true);
    expect((reachOf(['.github/workflows/full.yml'], links) as Map<string, number>).get('tools/ci-share.test.ts')).toBe(1);
  });

  it('follows one number of the defaults, not all of them', () => {
    const text = readFileSync(root + NUMBERS, 'utf8'), blocks = blocksOf(text) as [string, number, number][], [name, first] = blocks[5]!;
    expect(blocks.length).toBeGreaterThan(60);
    expect(numbersOf(`@@ -${first} +${first} @@\n`, text)).toEqual([`${NUMBERS}#${name}`]);
    expect(numbersOf('@@ -1 +1 @@\n', text)).toEqual([NUMBERS]);
    const all = (reachOf([NUMBERS], links) as Map<string, number>).size;
    for (const [n] of blocks) expect((reachOf([`${NUMBERS}#${n}`], links) as Map<string, number>).size).toBeLessThanOrEqual(all);
    // The whole file reaches everybody who uses one of its numbers.
    const users = [...links].filter(([f, to]) => !f.includes('#') && [...to].some((t) => t.startsWith(`${NUMBERS}#`))).map(([f]) => f), whole = plan(NUMBERS);
    expect(users.length).toBeGreaterThan(100);
    expect([...unitOf(whole), ...whole.left].filter((f) => /\.test\.ts$/.test(f)).length).toBeGreaterThan(100);
  });
});

describe('the short run of a draft', () => {
  it('runs what changed itself, and what belongs to it', () => {
    const p = plan('apps/web/src/inventory/csv.ts', 'apps/web/src/inventory/table.test.ts', 'apps/web/e2e/copy-set.spec.ts');
    expect(unitOf(p)).toContain('apps/web/src/inventory/table.test.ts');
    expect(browserOf(p)).toEqual(expect.arrayContaining(['apps/web/e2e/copy-set.spec.ts', 'apps/web/e2e/inventory.spec.ts', 'apps/web/e2e/smoke.spec.ts']));
    expect(browserOf(p)).not.toContain('apps/web/e2e/cut-tools.spec.ts');
  });
  it('takes a browser test whose helper changed', () => {
    const p = plan('apps/web/e2e/sharedHost.ts');
    expect(p.each[0]!.built).toEqual(expect.arrayContaining(['apps/web/e2e/shared-folder.spec.ts', 'apps/web/e2e/shared-lists.spec.ts']));
  });
  it('runs or names everything that belongs, once, in the time there is', () => {
    for (const f of ['packages/mesh/src/pegs.ts', 'packages/core/src/index.ts', 'apps/web/src/state/app.ts', NUMBERS]) {
      const p = plan(f), far = reachOf([f], links) as Map<string, number>, always = ['tools/ci-plan.test.ts', 'tools/ci-share.test.ts', 'apps/web/src/ui/keyLabels.test.ts'], units = unitOf(p), here = [...units, ...p.each.flatMap((m) => [...m.browser, ...m.built])];
      expect(new Set(here).size).toBe(here.length);
      expect(here.filter((t) => p.left.includes(t))).toEqual([]);
      expect([...units, ...p.left.filter((t) => t.endsWith('.test.ts'))].sort()).toEqual([...new Set([...far.keys(), ...always])].filter((t) => /^(packages\/[^/]+\/(src|test)|apps\/web\/src|tools)\/.*\.test\.ts$/.test(t)).sort());
      expect(browserOf(p).length).toBeGreaterThan(0);
      for (const m of p.each) expect(m.seconds).toBeLessThanOrEqual(420);
    }
  });
  it('takes tests of the whole program when it is not sure', () => {
    for (const f of ['package-lock.json', 'vitest.config.ts', 'apps/web/src/state/nobodyKnowsThis.ts']) {
      const p = plan(f);
      expect(p.unsure).toEqual([f]);
      expect(browserOf(p).length + p.left.filter((t) => t.endsWith('.spec.ts')).length).toBeGreaterThanOrEqual((WHOLE as string[]).length);
      expect(unitOf(p).length).toBeGreaterThan(200);
    }
  });
  it('takes a browser test that is not in the table yet with every change of the app', () => {
    const fresh = 'apps/web/e2e/just-written.spec.ts', p = planOf({ changed: ['apps/web/src/inventory/csv.ts'], files: [...files, fresh], links, times, machines: 4 }) as Plan;
    expect([...browserOf(p), ...p.left]).toContain(fresh);
  });
  it('shares a long file whose tests stand alone over all machines', () => {
    const p = plan('apps/web/e2e/model-split.spec.ts');
    expect(p.each.map((m) => m.parts)).toEqual(Array(4).fill(['apps/web/e2e/model-split.spec.ts']));
  });
});

describe('documents', () => {
  const only = (...changed: string[]) => documentsOnly(changed, links) as boolean;
  it('are told from the program', () => {
    expect(only('docs/ROADMAP.md', 'README.md', 'docs/changes/README.md')).toBe(true);
    expect(only('docs/ROADMAP.md', 'apps/web/src/App.tsx')).toBe(false);
    expect(only('fixtures/README.md')).toBe(false);
    expect(only()).toBe(false);
  });
  it('that the program reads are not only documents', () => {
    expect(only('docs/ARTWORK_STYLE.md')).toBe(false);
    expect(browserOf(plan('docs/ARTWORK_STYLE.md'))).toContain('apps/web/e2e/assistant.spec.ts');
  });
  it('take the unit tests that read them, on one machine', () => {
    const p = plan('reference/charm-cookie-cutter/R23.5/STANDARD.md');
    expect([p.documents, p.used, unitOf(p), browserOf(p)]).toEqual([true, 1, ['apps/web/src/printing/cookieSet.test.ts'], []]);
  });
});

describe('the workflow', () => {
  const read = (name: string) => readFileSync(`${root}.github/workflows/${name}.yml`, 'utf8'), ci = read('ci'), full = read('full');
  const job = (yml: string, name: string) => new RegExp(`\\n  ${name}:\\n([\\s\\S]*?)(?=\\n  [a-z]+:\\n|\\n  #|$)`).exec(yml)![1]!;
  const FULL = ['test', 'build', 'browser'];
  it('gives a draft the short run only, and says so in its name', () => {
    expect(job(ci, 'short')).toMatch(/name: SHORT run .*not enough to merge\n {4}if: github\.event\.pull_request\.draft\n/);
    expect(job(ci, 'full')).toContain('if: ${{ !github.event.pull_request.draft }}\n    uses: ./.github/workflows/full.yml');
    expect(ci).toContain('types: [opened, synchronize, reopened, ready_for_review]');
    expect(ci).toMatch(/push:\n {4}branches: \[main\]\n {4}tags: \['v\*'\]\n[\s\S]*\n {2}workflow_dispatch:\n/);
  });
  it('ends the full run with one job that needs all the others', () => {
    expect(job(full, 'passed')).toContain(`name: All checks passed\n    needs: [${FULL.join(', ')}]\n    if: \${{ !cancelled() }}`);
    for (const j of FULL) expect(job(full, 'passed')).toContain(`needs.${j}.result`);
  });
  it('starts every machine of the full run at once, and leaves work out for documents only', () => {
    const jobs = [...full.slice(full.indexOf('\njobs:')).matchAll(/\n {2}([a-z]+):\n/g)].map((m) => m[1]!);
    expect(jobs.sort()).toEqual([...FULL, 'passed', 'release'].sort());
    for (const j of FULL) {
      const text = job(full, j), steps = text.slice(text.indexOf('    steps:\n')).split(/\n {6}- /).slice(1);
      expect(text).not.toMatch(/^ {4}(needs|if|continue-on-error):/m);
      expect(steps[1]).toContain("if: github.event_name == 'pull_request'\n        run: node tools/ci-plan.mjs kind");
      // A step that is left out for documents names them; nothing else may switch the work off.
      for (const step of steps.slice(2)) {
        const when = /^ {8}if: (.*)$/m.exec(step)?.[1];
        if (/npm test -- \$\(|ci-browser|"e2e\/model-split"|npm run build/.test(step)) expect(when).toBe("steps.kind.outputs.documents != 'true'");
      }
      expect(text).not.toContain('continue-on-error');
    }
    expect(full).toContain("- run: npm run lint\n        if: matrix.unit-part == '1/3'\n");
    expect(full).toContain("- run: npm run typecheck\n        if: matrix.unit-part == '1/3' && steps.kind.outputs.documents != 'true'\n");
  });
});

describe('the answer before merging', () => {
  type Job = { name: string; conclusion: string | null };
  const jobs = (o: Record<string, string | null> = {}): Job[] => {
    const names = [['test', 3], ['build', 2], ['browser', 13]].flatMap(([p, n]) => Array.from({ length: n as number }, (_, i) => `${p} (${i + 1}/${n})`));
    return Object.entries({ ...Object.fromEntries(names.map((n) => [n, 'success'])), ...o }).map(([n, conclusion]) => ({ name: `Full run / ${n}`, conclusion }));
  };
  const of = (j: Job[]) => verdictOf(j) as { is: string; names: string[] };
  it('is yes when every machine is green, also while the closing job stands in line', () => {
    expect(of(jobs()).is).toBe('ok');
    expect(of(jobs({ 'All checks passed': null })).is).toBe('ok');
    expect(of(jobs({ 'All checks passed': 'cancelled', release: 'cancelled' })).is).toBe('ok');
    expect(of(jobs({ 'What changed': 'success', Documents: 'skipped' })).is).toBe('ok');
  });
  it('is no while a machine works, is missing, failed or was stopped', () => {
    expect(of(jobs({ 'browser (3/13)': null }))).toEqual({ is: 'waiting', names: ['browser (3/13)'] });
    expect(of(jobs().filter((j) => !j.name.includes('test (2/3)')))).toEqual({ is: 'waiting', names: ['test (2/3)'] });
    expect(of(jobs().filter((j) => !j.name.includes('build')))).toEqual({ is: 'waiting', names: ['build'] });
    for (const c of ['failure', 'cancelled', 'timed_out']) expect(of(jobs({ 'browser (3/13)': c }))).toEqual({ is: 'failed', names: ['browser (3/13)'] });
    expect(of(jobs({ 'All checks passed': 'failure' })).is).toBe('failed');
    expect(of(jobs({ 'test (1/3)': 'skipped' })).is).toBe('waiting');
  });
  it('is never taken from the short run of a draft', () => {
    expect(of([{ name: 'SHORT run 1/4, not enough to merge', conclusion: 'success' }, { name: 'Full run', conclusion: 'skipped' }]).is).toBe('short');
    expect(of([]).is).toBe('short');
  });
});
