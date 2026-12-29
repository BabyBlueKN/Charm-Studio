import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module without types
import { filesOf, share } from './ci-share.mjs';

const times = JSON.parse(readFileSync(new URL('ci-times.json', import.meta.url), 'utf8')) as Record<string, number>;
const workflow = readFileSync(new URL('../.github/workflows/full.yml', import.meta.url), 'utf8');
/** The parts named in the workflow for a job, "1/3, 2/3, 3/3". */
const partsOf = (name: string): string[] => new RegExp(`${name}: \\[([^\\]]+)\\]`).exec(workflow)![1]!.split(',').map((s) => s.trim());

describe('the shares of the CI', () => {
  it.each(['unit', 'browser'] as const)('run every %s file on exactly one machine', (kind) => {
    const files = filesOf(kind), named = partsOf(`${kind}-part`), of = named.length, shares = share(files, times, of);
    expect(named).toEqual(Array.from({ length: of }, (_, i) => `${i + 1}/${of}`));
    expect(files.length).toBeGreaterThan(100);
    expect(shares.flatMap((s) => s.files).sort()).toEqual([...files].sort());
    const took = shares.map((s) => s.seconds);
    expect(Math.max(...took)).toBeLessThan(1.25 * Math.min(...took));
  });

  it('take every browser test the splitter and the finished build do not run', () => {
    const left = ['model-split', 'clean-split', 'quick-reopen', 'shared-folder', 'shared-lists'];
    expect(filesOf('browser').filter((f) => left.some((l) => f.includes(`/${l}`)))).toEqual([]);
    for (const l of left) expect(workflow).toContain(l.replace(/^(model|clean)-split$/, '(model|clean)-split'));
  });

  it('count a file nobody has timed, too', () => {
    expect(share(['a', 'b', 'new'], { a: 30, b: 5 }, 2).map((s) => s.files)).toEqual([['a'], ['new', 'b']]);
  });
});
