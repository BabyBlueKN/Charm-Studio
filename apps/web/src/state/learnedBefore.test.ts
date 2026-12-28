/** The day of the update (W-72): what earlier versions of the app really stored is opened by this one, and nothing is lost, also at the second start. The stored entries were written by the code of those versions, see tools/fixtures/learned-before/make.mjs. */
import 'fake-indexeddb/auto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Entry, Shared } from '@charm-studio/learning';
import { DesignFolder } from '../../../../tools/designFolder';

interface Before { storage: Record<string, string>; photos?: string[]; file?: Shared }
const before = (sha: string) => JSON.parse(readFileSync(new URL(`../../../../tools/fixtures/learned-before/${sha}.json`, import.meta.url), 'utf8')) as Before;
/** In use before this version, and one that was only tried out: it knew photos and the shared file. */
const USED = '626872cb', TRIED = '5b6787b8', KEY = 'charm-studio:learning';
const kept = new Map<string, string>();
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });

const photos = <T>(what: (s: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((ok, no) => {
  const open = indexedDB.open('charm-studio-print-photos', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('photos');
  open.onsuccess = () => { const tx = open.result.transaction('photos', 'readwrite'), r = what(tx.objectStore('photos')); tx.oncomplete = () => ok(r.result); tx.onabort = () => no(tx.error); open.result.close(); };
});
/** The app is opened anew: only what is stored is left. */
async function start() {
  vi.resetModules();
  const learning = await import('./learning'), pics = await import('./printPhotos'), lib = await import('@charm-studio/learning');
  await pics.tidyPhotos();
  return { ...learning, ...pics, ...lib };
}
type App = Awaited<ReturnType<typeof start>>;
const plain = (all: readonly object[]) => all.map((d) => { const { by: _by, n: _n, ...rest } = d as Entry; return rest; }).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
const stored = (b: Before) => plain((JSON.parse(b.storage[KEY]!) as { decisions: Entry[] }).decisions);
const open = (b: Before) => { for (const [k, v] of Object.entries(b.storage)) kept.set(k, v); };
beforeEach(async () => { kept.clear(); await photos((s) => s.clear()); });

it.each([USED, TRIED])('every entry of %s is there, the lines of 0.4 mm as they are, at the first start and at the second, and after something new was kept', async (sha) => {
  const b = before(sha), all = stored(b);
  expect(all.filter((d) => d.about === 'picture-line-width').map((d) => d.kept).sort()).toEqual([0.4, 1.2, 1.4]);
  open(b);
  for (let i = 0; i < 2; i++) { const app = await start(); expect([plain(app.decisionsKept()), app.unreadCount()]).toEqual([all, 0]); }
  expect((await start()).keepDecisions([{ about: 'picture-line-smooth', of: 'p-new', situation: {}, usual: 0, proposed: 0, kept: 30 }])).toBe(true);
  expect(plain((await start()).decisionsKept())).toEqual(expect.arrayContaining(all));
});

it('lines that no slider can be set to are kept and never offered', async () => {
  const b = before(USED), record = JSON.parse(b.storage[KEY]!) as { decisions: { of: string; kept: number; about: string }[] }, thin = record.decisions.find((d) => d.kept === 0.4)!;
  kept.set(KEY, JSON.stringify({ ...record, decisions: Array.from({ length: 12 }, (_, i) => ({ ...thin, of: `p-${i}`, usual: 1, proposed: 1 })) }));
  const app = await start();
  expect(app.decisionsKept()).toHaveLength(12);
  expect(app.startValue(app.LINE_WIDTH, {}, 1)).toMatchObject({ value: 1, learned: false, from: 0 });
});

const folderWith = async (file: unknown, what: (f: () => Promise<DesignFolder>, read: () => Shared) => Promise<void>) => {
  const dir = mkdtempSync(join(tmpdir(), 'learned-')), at = join(dir, 'what-i-learned.json');
  try { if (file !== null) writeFileSync(at, JSON.stringify(file)); await what(() => DesignFolder.open(dir), () => JSON.parse(readFileSync(at, 'utf8')) as Shared); } finally { rmSync(dir, { recursive: true }); }
};
/** As sharedLists.ts does it. */
async function meet(app: App, f: DesignFolder): Promise<void> {
  const there = app.readShared(await f.learned());
  expect(there).not.toBeNull();
  expect(app.takeLearned(there!)).toBe(true);
  const more = app.learnedAnswer(there!);
  if (more) await f.joinLearned(app.sharedFile(more));
}

it('an empty folder gets every entry of the version in use, and so does a second device', async () => {
  await folderWith(null, async (f, read) => {
    const b = before(USED), all = stored(b);
    open(b);
    for (let i = 0; i < 2; i++) await meet(await start(), await f());
    expect(plain(read().decisions)).toEqual(all);
    kept.clear();
    const other = await start();
    await meet(other, await f());
    expect(plain(other.decisionsKept())).toEqual(all);
  });
});

it('a shared file with lines of 0.4 mm is read; an entry that cannot be read stays in it, is counted, and costs none of the others', async () => {
  const b = before(TRIED), all = stored(b), odd = [{ about: 'later kind', by: 'd-later', n: 3 }, 5];
  for (const broken of [[], odd]) {
    kept.clear();
    await folderWith({ ...b.file!, decisions: [...broken.slice(0, 1), ...b.file!.decisions, ...broken.slice(1)] }, async (f, read) => {
      for (let i = 0; i < 2; i++) {
        const app = await start();
        await meet(app, await f());
        app.keepDecisions([{ about: 'picture-line-smooth', of: `p-new-${i}`, situation: {}, usual: 0, proposed: 0, kept: 30 }]);
        await meet(app, await f());
        expect([plain(app.decisionsKept()), app.unreadCount()]).toEqual([expect.arrayContaining(all), broken.length]);
        expect(app.decisionsKept()).toHaveLength(all.length + i + 1);
      }
      expect(plain(read().decisions.filter((d) => !broken.includes(d) && typeof d === 'object' && d.by !== 'd-later'))).toEqual(expect.arrayContaining(all));
      for (const o of broken) expect(read().decisions).toContainEqual(o);
    });
  }
});

it('an entry of this browser that cannot be read stays, is counted, and goes only with Forget all', async () => {
  const b = before(USED), all = stored(b), odd = { about: 'later kind', of: 'x' };
  const record = JSON.parse(b.storage[KEY]!) as { decisions: unknown[] };
  kept.set(KEY, JSON.stringify({ ...record, decisions: [odd, ...record.decisions] }));
  for (let i = 0; i < 2; i++) {
    const app = await start();
    app.keepDecisions([{ about: 'picture-line-smooth', of: 'p-new', situation: {}, usual: 0, proposed: 0, kept: 30 }]);
    expect([plain(app.decisionsKept()), app.unreadCount()]).toEqual([expect.arrayContaining(all), 1]);
  }
  expect((JSON.parse(kept.get(KEY)!) as { decisions: unknown[] }).decisions).toContainEqual(odd);
  const app = await start();
  app.forget();
  expect([app.decisionsKept(), app.unreadCount(), (await start()).unreadCount()]).toEqual([[], 0, 0]);
});

const answer = (of: string) => ({ about: 'print-surface', of, situation: { case: of }, usual: 'smooth', proposed: 'smooth', kept: 'on-the-sides', from: 'print' as const });
it('photos go over to the answer they belong to; one that belongs to none stays, and no later answer takes it', async () => {
  const b = before(TRIED), keys = b.photos!;
  expect(keys).toHaveLength(2);
  open(b);
  for (const k of [...keys, 'print-surface|p-gone']) await photos((s) => s.put(new Blob([k]), k));
  for (let i = 0; i < 2; i++) {
    const app = await start(), its = app.decisionsKept().filter((d) => d.about === 'print-surface').map((d) => app.photoKey(d)!);
    expect((await app.photosKept()).sort()).toEqual([...its, '|print-surface|p-gone'].sort());
    for (const k of its) expect(await (await app.photoOf(k))!.text()).toBe(k.split('|').slice(0, 2).join('|'));
  }
  const app = await start(), has = async (part: string) => { await app.tidyPhotos(); return (await app.photosKept()).filter((k) => k.includes(part)); };
  app.keepDecisions([answer('p-gone')]);
  expect(await has('p-gone')).toEqual(['|print-surface|p-gone']);
  // The person removes that entry, and then the kind.
  app.forget('print-surface', 'p-gone');
  await expect.poll(() => has('p-gone')).toEqual([]);
  app.forget('print-surface');
  await expect.poll(app.photosKept).toEqual([]);
});
it('photos wait while the record cannot be read', async () => {
  const b = before(TRIED), keys = b.photos!;
  for (const k of keys) await photos((s) => s.put(new Blob([k]), k));
  kept.set(KEY, '{{');
  expect((await (await start()).photosKept()).sort()).toEqual([...keys].sort());
  open(b);
  const app = await start();
  expect((await app.photosKept()).every((k) => app.keptKeys()!.has(k))).toBe(true);
});
