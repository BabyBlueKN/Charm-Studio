/* eslint-disable -- runs inside an earlier version of the app, see make.mjs */
import 'fake-indexeddb/auto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, vi } from 'vitest';
import { commands, createProject, DocumentStore } from '@charm-studio/document';

const at: any = vi.hoisted(() => {
  const kept = new Map<string, string>(), listeners = new Set<any>();
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) },
    createImageBitmap: async () => ({ width: 4, height: 3, close: () => undefined }),
    document: { createElement: () => ({ getContext: () => ({ drawImage: () => undefined }), toBlob: (done: any) => done(new Blob(['small'], { type: 'image/jpeg' })) }) },
  });
  return { kept, listeners, api: {} };
});
vi.mock('./app', () => ({
  docStore: new Proxy({}, { get: (_, k) => (k === 'subscribe' ? (f: any) => at.listeners.add(f) : typeof at.doc[k] === 'function' ? at.doc[k].bind(at.doc) : at.doc[k]) }),
  kernel: { whenIdle: async () => true }, toast: () => undefined, viewportRef: { current: null }, storage: {},
  useApp: Object.assign(() => undefined, { subscribe: () => () => undefined, getState: () => ({ selection: [], results: new Map() }), setState: () => undefined }),
}));
vi.mock('./artworkSources', () => ({ designChecks: () => at.api }));
vi.mock('../printing/printing', () => ({ usePrinting: { subscribe: () => undefined, getState: () => ({}), setState: () => undefined } }));

it('writes what this version stores', async () => {
  const { applyLineMarks, lineFacts }: any = await import('./designOps'), { keepLines, startLines }: any = await import('./pictureLines');
  at.api = { openLines: async (d: any, m: any) => lineFacts(d, m), applyLines: async (d: any, m: any) => { const c = structuredClone(d); applyLineMarks(c, m); return c; }, thinPieces: async () => [] };
  const box = (x0: number, y0: number, x1: number, y1: number): any => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });
  // Three pictures, the second with lines of 0.4 mm. The last one is imported and not saved yet.
  for (const [i, mm] of [1.2, 0.4, 1.4, 1].entries()) {
    at.doc = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(at.doc, { name: 'A', artwork: { detail: [box(-25, -10, 25, -10 + mm), box(-25, 5, 25, 5 + mm)], silhouette: [box(-30, -15, 30, 15)], source: { kind: 'png', fileName: 'a.png' } } });
    await startLines(stampId);
    if (i < 3) await keepLines();
  }
  let photos: string[] = [], file: unknown = null;
  if (existsSync(join(__dirname, 'printPhotos.ts'))) {
    const used: any = await import('./learnedUse' as string), pics: any = await import('./printPhotos' as string), learning: any = await import('./learning'), lib: any = await import('@charm-studio/learning'), { DesignFolder }: any = await import('../../../../tools/designFolder' as string);
    for (const id of ['one', 'two']) { used.askAbout({ id, name: '', materials: [], at: 1 }); if (!(await pics.keepPhoto(used.answerPrint({ rough: 'on-top' }), new Blob(['big'])))) throw Error('no photo'); }
    photos = await pics.photosKept();
    const dir = mkdtempSync(join(tmpdir(), 'learned-')), folder = await DesignFolder.open(dir);
    learning.takeLearned(lib.readShared(await folder.learned()));
    await folder.joinLearned(lib.sharedFile(learning.learnedAnswer(lib.noShared)));
    file = JSON.parse(readFileSync(join(dir, 'what-i-learned.json'), 'utf8'));
    rmSync(dir, { recursive: true });
  }
  writeFileSync(process.env.LEARNED_OUT!, `${JSON.stringify({ storage: Object.fromEntries(at.kept), ...(file ? { photos, file } : {}) }, null, 1)}\n`);
});
