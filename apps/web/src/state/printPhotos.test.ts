/** A photo goes with its entry, whoever removes that, and without any page being open (W-72g). */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
let broken = false;
vi.stubGlobal('localStorage', { getItem: (k: string) => { if (broken) throw Error('no'); return kept.get(k) ?? null; }, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 3, close: () => undefined }));
vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ drawImage: () => undefined }), toBlob: (done: (b: Blob) => void) => done(new Blob(['small'], { type: 'image/jpeg' })) }) });
const { decisionsKept, forget, keepDecisions, LEARNING_KEY, photoKey, setLearning, takeLearned, useLearning } = await import('./learning');
const { keepPhoto, photosKept, tidyPhotos } = await import('./printPhotos');

const answer = (of: string) => keepDecisions([{ about: 'print-surface', of, situation: { case: of }, usual: 'smooth', proposed: 'smooth', kept: 'on-top', from: 'print' }]);
const key = (of: string) => { const d = decisionsKept().find((e) => e.of === of); return (d && photoKey(d)) ?? `print-surface|${of}|1`; }, photo = new Blob(['big']);
beforeEach(async () => { broken = false; kept.clear(); setLearning(true); forget(); await tidyPhotos(); expect(await photosKept()).toEqual([]); });

it('is gone with the last entry, by Remove or Forget all', async () => {
  for (const remove of [() => forget('print-surface', 'p-1'), () => forget()]) {
    answer('p-1');
    expect(await keepPhoto(key('p-1'), photo)).toBe(true);
    remove();
    await expect.poll(photosKept).toEqual([]);
  }
});
it('is gone when the other device removed the entry; the photo of another one stays', async () => {
  takeLearned({ decisions: [], seen: {} });
  answer('p-1'); answer('p-2');
  await keepPhoto(key('p-1'), photo); await keepPhoto(key('p-2'), photo);
  const me = JSON.parse(kept.get(LEARNING_KEY)!) as { decisions: never[]; seen: Record<string, number> };
  takeLearned({ decisions: me.decisions.filter((d: { of: string }) => d.of === 'p-2'), seen: me.seen });
  await expect.poll(photosKept).toEqual([key('p-2')]);
});
it('is gone when a newer answer about the same print takes the place of its own', async () => {
  answer('p-1');
  const own = key('p-1');
  expect(await keepPhoto(own, photo)).toBe(true);
  answer('p-1');
  expect(key('p-1')).not.toBe(own);
  await expect.poll(photosKept).toEqual([]);
  // One that comes too late is not kept either.
  expect(await keepPhoto(own, photo)).toBe(false);
});
it('is not kept for an entry that was removed meanwhile', async () => {
  expect(await keepPhoto(key('p-9'), photo)).toBe(false);
  expect(await photosKept()).toEqual([]);
});
it('stays while the record cannot be read, is damaged or is of a newer app', async () => {
  answer('p-1');
  const own = key('p-1');
  await keepPhoto(own, photo);
  const text = kept.get(LEARNING_KEY)!;
  for (const now of ['{{', JSON.stringify({ version: 99, decisions: [] })]) { kept.set(LEARNING_KEY, now); useLearning.setState({ rev: 1 }); expect(await tidyPhotos()).toEqual([own]); }
  broken = true;
  expect(await tidyPhotos()).toEqual([own]);
  broken = false;
  kept.set(LEARNING_KEY, text);
  expect(await tidyPhotos()).toEqual([own]);
});
