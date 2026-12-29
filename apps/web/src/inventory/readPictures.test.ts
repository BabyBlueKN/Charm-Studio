/** Reading several pictures (W-71): stopped at any moment, nothing that was started stays. The reader is a stand-in; the real one runs in e2e/order-pictures.spec.ts. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { letGo, readPictures } from './fromPictures';
import { sizeOf } from './pictureSize';

const ocr = vi.hoisted(() => ({ openReader: (_: AbortSignal): Promise<unknown> => Promise.reject(new Error()) }));
vi.mock('./ocr', () => ({ openReader: (s: AbortSignal) => ocr.openReader(s) }));
const urls = new Set<string>(), say = () => undefined, line = [{ slope: 0, words: 'Bambu Lab PLA Matte Plum 1kg'.split(' ').map((text, i) => ({ text, sure: 95, box: [60 * i, 0, 60 * i + 50, 20] })) }];
let ended = 0, n = 0;
const reader = (more: object = {}) => ({ open: async () => 'ready', lines: async () => line, number: async () => 2, cut: async () => new Blob(['x']), end: () => { ended++; }, ...more });
const files = [new Blob(['1']), new Blob(['2'])];
beforeEach(() => {
  [ended, n] = [0, 0];
  urls.clear();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => { const u = `blob:${n++}`; urls.add(u); return u; });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => void urls.delete(u));
});

describe('reading pictures', () => {
  it('gives the rows, and keeps only the pieces that are shown', async () => {
    ocr.openReader = async () => reader();
    const r = await readPictures(files, cat, say, new AbortController().signal);
    expect(r && 'rows' in r && r.rows.map((x) => [x.item.colour, x.cut])).toEqual([['Plum', 'blob:0']]);
    expect([[...urls], ended]).toEqual([['blob:0'], 1]);
    letGo(r);
    expect(urls.size).toBe(0);
  });
  it('stopped while the reader starts, ends it as soon as it has started', async () => {
    const stop = new AbortController();
    let started: (r: object) => void = () => undefined;
    let opened = false;
    ocr.openReader = () => new Promise((r) => { started = r; opened = true; });
    const got = readPictures(files, cat, say, stop.signal);
    await vi.waitFor(() => expect(opened).toBe(true));
    stop.abort();
    expect(await got).toBeNull();
    started(reader());
    await vi.waitFor(() => expect(ended).toBe(1));
    expect([await got, ended, urls.size]).toEqual([null, 1, 0]);
  });
  it('stopped or broken at the second picture, lets the pieces of the first go', async () => {
    const stop = new AbortController();
    let k = 0;
    ocr.openReader = async () => reader({ lines: async () => { if (k++) stop.abort(); return line; } });
    expect(await readPictures(files, cat, say, stop.signal)).toBeNull();
    let m = 0;
    ocr.openReader = async () => reader({ lines: async () => { if (m++) throw new Error('broke'); return line; } });
    expect(await readPictures(files, cat, say, new AbortController().signal)).toMatchObject({ problem: expect.stringContaining('could not be read') });
    await new Promise((r) => setTimeout(r, 5));
    expect([urls.size, n, ended]).toEqual([0, 2, 2]);
  });
  it('says which picture has too many points, and reads the others', async () => {
    let k = 0;
    ocr.openReader = async () => reader({ open: async () => (k++ ? 'ready' : 'large') });
    const r = await readPictures(files, cat, say, new AbortController().signal);
    expect(r && 'rows' in r && [r.rows.length, r.notes]).toEqual([1, [expect.stringMatching(/^Picture 1 has too many points/)]]);
  });
});

describe('the size of a picture before it is opened', () => {
  const bytes = (...parts: (string | number[])[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : p)));
  it('is read from the kinds that browsers open', () => {
    const size = { width: 0x4e20, height: 0x7530 }, w = [0, 0, 0x4e, 0x20], h = [0, 0, 0x75, 0x30];
    expect(sizeOf(bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', w, h))).toEqual(size);
    // A block before the frame, as a camera writes it.
    expect(sizeOf(bytes([0xff, 0xd8, 0xff, 0xe1, 0, 6, 1, 2, 3, 4, 0xff, 0xc2, 0, 17, 8, 0x75, 0x30, 0x4e, 0x20, 3]))).toEqual(size);
    expect(sizeOf(bytes('GIF89a', [0x20, 0x4e, 0x30, 0x75]))).toEqual(size);
    expect(sizeOf(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, 0, 0, 0, 0, 0x1f, 0x4e, 0, 0x2f, 0x75, 0]))).toEqual(size);
    expect(sizeOf(bytes([0, 0, 0, 24], 'ftypavif', [0, 0, 0, 20], 'ispe', [0, 0, 0, 0], [0, 0, 2, 0], [0, 0, 2, 0], 'ispe', [0, 0, 0, 0], w, h))).toEqual(size);
  });
  it('is not guessed', () => {
    for (const b of [bytes('<svg/>'), bytes([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), bytes([0x89], 'PNG'), new Uint8Array()]) expect(sizeOf(b)).toBeNull();
  });
});
