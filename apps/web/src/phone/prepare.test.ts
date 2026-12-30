import { beforeEach, expect, it, vi } from 'vitest';
import type { Region } from '@charm-studio/contours';
import type { TextSpec } from '@charm-studio/document';

/** What was asked for and given, in order, and the workers that were ended. */
const log: string[] = [];
let waiting: { tag: string; go: () => void }[] = [];
/** Whether the letters of a try are still too thin once it is fitted: of the plain letters, the first try and the second. */
let thin = { plain: true, first: false, second: false };
const box = (w: number): Region[] => [{ outer: [[0, 0], [w, 0], [w, w / 2], [0, w / 2]], holes: [] }];
const tagOf = (s: TextSpec) => (!s.thicken.enabled ? 'plain' : s.letterSpacingMm > 0 ? 'second' : 'first');

vi.mock('../text/fonts', () => {
  class FontService {
    outlines(_font: string, s: TextSpec) {
      const tag = tagOf(s), made = { regions: box(s.capHeightMm * (tag === 'second' ? 4.001 : 4)), notes: [] };
      if (tag === 'plain') return Promise.resolve(made);
      log.push(`${tag} begun`);
      return new Promise((done) => waiting.push({ tag, go: () => { log.push(`${tag} ready`); done(made); } }));
    }
    dispose() { log.push('ended'); }
  }
  const usual = new FontService();
  return { FontService, fonts: () => usual };
});
let trial = '';
vi.mock('../state/artworkSources', () => ({ designChecks: () => ({ thinPieces: () => Promise.resolve(thin[trial as keyof typeof thin] ? [box(1)[0]] : []) }) }));
vi.mock('../state/app', () => ({
  kernel: { measureSet: (a: { detail: Region[]; text: TextSpec }) => { trial = tagOf(a.text); return Promise.resolve({ stamp: a.detail[0]!.outer[1]![0], bore: 0 }); } },
}));
// Only for pictures, and they bring the whole page with them.
vi.mock('../ui/artworkImport', () => ({ mountOf: () => 'none', initialSettings: () => ({}), processArtwork: () => null }));
vi.mock('../ui/StartParts', () => ({ boundsOfRegions: ([r]: Region[]) => ({ x0: 0, y0: 0, x1: r!.outer[2]![0], y1: r!.outer[2]![1] }) }));
vi.mock('../contours/client', () => ({ ContourClient: class {} }));
vi.mock('../state/cookieLibrary', () => ({ libraryFile: () => null }));
const { prepare } = await import('./prepare');

/** The letters of this try are grown, and all that follows from it is done. */
const answer = async (tag: string) => {
  await vi.waitFor(() => expect(waiting.some((w) => w.tag === tag)).toBe(true));
  waiting.find((w) => w.tag === tag)!.go();
  await new Promise((done) => setTimeout(done, 20));
};
const start = (stop = new AbortController()) => prepare({ shape: null, name: 'Emma', mm: 65 }, stop.signal);
beforeEach(() => { log.length = 0; waiting = []; thin = { plain: true, first: false, second: false }; });

it('grows the letters both ways at once, and takes the first when it fits', async () => {
  const made = start();
  await vi.waitFor(() => expect(log.sort()).toEqual(['first begun', 'second begun']));
  await answer('first');
  expect((await made)!.artwork).toMatchObject({ text: { letterSpacingMm: 0, thicken: { enabled: true } } });
  expect(log.at(-1)).toBe('ended');
  expect(log).not.toContain('second ready');
});

it('takes the first also when the second was ready sooner', async () => {
  const made = start();
  await answer('second');
  await answer('first');
  expect((await made)!.artwork).toMatchObject({ text: { letterSpacingMm: 0 } });
});

it('takes the second when the first does not fit, and the plain letters when neither does', async () => {
  thin.first = true;
  let made = start();
  await answer('first');
  await answer('second');
  const { artwork } = (await made)! as { artwork: { text: TextSpec } };
  expect(artwork.text.letterSpacingMm).toBeGreaterThan(0);
  expect(log.at(-1)).toBe('ended');
  waiting = [];
  thin.second = true;
  made = start();
  await answer('first');
  await answer('second');
  expect((await made)!.artwork).toMatchObject({ text: { letterSpacingMm: 0, thicken: { enabled: false } } });
});

it('ends the second worker when the cookie is no longer wanted, and begins none for letters that are thick enough', async () => {
  const stop = new AbortController(), made = start(stop);
  await vi.waitFor(() => expect(waiting).toHaveLength(2));
  stop.abort();
  await answer('first');
  expect(await made).toBeNull();
  expect(log.at(-1)).toBe('ended');
  log.length = 0;
  thin.plain = false;
  expect((await start())!.artwork).toMatchObject({ text: { thicken: { enabled: false } } });
  expect(log).toEqual([]);
});
