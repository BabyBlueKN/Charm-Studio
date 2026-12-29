import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module without types
import { callsOf, LANES, lanesOf } from './ci-lanes.mjs';
// @ts-expect-error plain ES module without types
import { renewed, timesIn } from './ci-times.mjs';
// @ts-expect-error plain ES module without types
import { filesOf, LONG, LONG_PARTS, piecesOf, share } from './ci-share.mjs';

const times = JSON.parse(readFileSync(new URL('ci-times.json', import.meta.url), 'utf8')) as Record<string, number>;
const workflow = readFileSync(new URL('../.github/workflows/full.yml', import.meta.url), 'utf8');
/** The parts named in the workflow for a job, "1/3, 2/3, 3/3". */
const partsOf = (name: string): string[] => new RegExp(`${name}: \\[([^\\]]+)\\]`).exec(workflow)![1]!.split(',').map((s) => s.trim());

describe('the shares of the CI', () => {
  it.each(['unit', 'browser'] as const)('run every %s file on exactly one machine', (kind) => {
    const files = piecesOf(kind) as string[], named = partsOf(`${kind}-part`), of = named.length * (kind === 'browser' ? LANES : 1), shares = share(files, times, of);
    expect(named).toEqual(named.map((_, i) => `${i + 1}/${named.length}`));
    expect(files.length).toBeGreaterThan(100);
    expect(shares.flatMap((s) => s.files).sort()).toEqual([...files].sort());
    const took = shares.map((s) => s.seconds);
    expect(Math.max(...took)).toBeLessThan(1.25 * Math.min(...took));
  });

  it('take every browser test, but the two that need the finished build', () => {
    const all = execFileSync('git', ['ls-files', 'apps/web/e2e/*.spec.ts'], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8' }).split('\n').filter(Boolean);
    const shared = filesOf('browser') as string[];
    expect(all.filter((f) => !shared.includes(f))).toEqual(['apps/web/e2e/shared-folder.spec.ts', 'apps/web/e2e/shared-lists.spec.ts']);
  });

  it('cut the longest file into parts, no two on one machine', () => {
    const of = LANES * partsOf('browser-part').length, parts = share(piecesOf('browser'), times, of).map((s: { files: string[] }) => s.files.filter((f) => f.startsWith(LONG)));
    expect(parts.flat().sort()).toEqual(Array.from({ length: LONG_PARTS }, (_, i) => `${LONG}#${i + 1}/${LONG_PARTS}`));
    expect(Math.max(...parts.map((p) => p.length))).toBe(1);
    // Playwright without a file would run all of them.
    for (const s of share(piecesOf('browser'), times, of) as { files: string[] }[]) expect(s.files.some((f) => !f.startsWith(LONG))).toBe(true);
    const others = Object.entries(times).filter(([f]) => f.includes('/e2e/') && f !== LONG).map(([, s]) => s), total = others.reduce((a, b) => a + b, times[LONG]!);
    expect(Math.max(...others)).toBeLessThan(total / of);
  });

  it('run in lanes that take each share once, with every file and part of it', () => {
    const machines = partsOf('browser-part').length, lanes = Array.from({ length: machines }, (_, i) => lanesOf(i + 1, machines) as string[]).flat();
    expect(lanes).toEqual(Array.from({ length: machines * LANES }, (_, i) => `${i + 1}/${machines * LANES}`));
    const calls = lanes.flatMap((l) => callsOf(l) as string[][]), long = calls.filter((c) => c.includes('--fully-parallel'));
    expect(calls.filter((c) => !long.includes(c)).flat().sort()).toEqual((filesOf('browser') as string[]).filter((f) => f !== LONG).map((f) => f.replace('apps/web/', '')).sort());
    expect(long.map((c) => c[2]).sort()).toEqual(['--shard=1/3', '--shard=2/3', '--shard=3/3']);
    expect(calls.every((c) => c.some((a) => a.endsWith('.spec.ts')))).toBe(true);
  });

  it('count a file nobody has timed, too', () => {
    expect(share(['a', 'b', 'new'], { a: 30, b: 5 }, 2).map((s) => s.files)).toEqual([['a'], ['new', 'b']]);
  });
});

describe('the table of times', () => {
  it('is read from the logs of Vitest and Playwright', () => {
    const at = '2026-12-29T06:52:24.2059591Z ', log = [
      `${at} \u001b[32m✓\u001b[39m packages/a/test/one.test.ts (3 tests | 1 skipped) 16886ms`, `${at}   ✓ one of its tests 4434ms`,
      `${at}  ✓   1 [chrome] › e2e/a11y.spec.ts:22:1 › menus (and dialogs) (15.8s)`, `${at}  ✓   2 [chrome] › e2e/a11y.spec.ts:40:3 › more (1.5m)`, `${at}  -   3 [chrome] › e2e/a11y.spec.ts:50:3 › left out`,
    ].join('\n');
    expect(timesIn(log)).toEqual({ 'packages/a/test/one.test.ts': 16.886, 'apps/web/e2e/a11y.spec.ts': expect.closeTo(105.8, 5) as number });
  });
  it('takes the mean of the runs, keeps what they do not have and drops files that are gone', () => {
    expect(renewed({ a: 1, b: 2, gone: 3 }, [{ a: 10, gone: 1 }, { a: 20 }], ['b', 'a', 'new'])).toEqual({ a: 15, b: 2 });
  });
});
