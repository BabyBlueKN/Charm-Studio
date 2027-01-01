import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { workspaceDefaults } from '@charm-studio/defaults';
import { clipOf, TOOLS } from './catalogue';
import { placeClip, type Box } from './place';

const folder = join(import.meta.dirname, 'files'), files = readdirSync(folder);
/** The boxes inside a part of an MP4 file. */
function boxes(all: Buffer): { kind: string; body: Buffer }[] {
  const out: { kind: string; body: Buffer }[] = [];
  for (let at = 0; at + 8 <= all.length;) { const size = all.readUInt32BE(at); out.push({ kind: all.toString('latin1', at + 4, at + 8), body: all.subarray(at + 8, at + size) }); at += size; }
  return out;
}
const inside = (all: Buffer, ...path: string[]): Buffer => path.reduce((b, kind) => boxes(b).find((x) => x.kind === kind)!.body, all);

describe('the clips of the tools', () => {
  it('has one for every tool, light and dark, and none left over', () => {
    const wanted = Object.keys(TOOLS).flatMap((t) => ['light', 'dark'].flatMap((way) => [`${t}-${way}.mp4`, `${t}-${way}.webp`]));
    expect(files.sort()).toEqual(wanted.sort());
    for (const t of Object.keys(TOOLS)) expect(clipOf(t, 'light')).toMatchObject({ clip: expect.stringContaining(`${t}-light.mp4`), still: expect.stringContaining(`${t}-light.webp`) });
    expect(clipOf('nothing', 'light')).toBeNull();
  });
  it('is small: all together under 5 MB, each a few seconds, without sound, ready to start before it is all there', () => {
    expect(files.reduce((n, f) => n + statSync(join(folder, f)).size, 0)).toBeLessThan(5e6);
    for (const f of files.filter((x) => x.endsWith('.mp4'))) {
      const all = readFileSync(join(folder, f)), top = boxes(all), head = inside(all, 'moov'), times = inside(head, 'mvhd');
      expect(top.map((b) => b.kind), f).toEqual(['ftyp', 'moov', 'mdat']);
      expect(top.reduce((n, b) => n + b.body.length + 8, 0), f).toBe(all.length);
      expect(boxes(head).filter((b) => b.kind === 'trak'), `${f}: only the picture`).toHaveLength(1);
      const seconds = times.readUInt32BE(16) / times.readUInt32BE(12), sizes = inside(head, 'trak', 'mdia', 'minf', 'stbl', 'stsz');
      expect(seconds, f).toBeGreaterThan(2);
      expect(seconds, f).toBeLessThan(12);
      // Every picture is in the file.
      const n = sizes.readUInt32BE(8);
      expect(Array.from({ length: n }, (_, i) => sizes.readUInt32BE(12 + 4 * i)).reduce((a, b) => a + b, 0), f).toBe(top[2]!.body.length);
    }
  });
});

describe('where a clip goes', () => {
  const sizes = workspaceDefaults.clips.widthsPx.map((w) => ({ width: w, height: Math.round(w * 0.625) + 60 })), at = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });
  const apart = (a: Box, b: Box): boolean => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
  it('on the panel it hides nothing one can press, and stays close to its button', () => {
    const tile = at(4, 278, 67, 62), tiles = at(0, 76, 76, 460), view = at(398, 76, 700, 796), model = at(420, 100, 660, 740), room = { width: 1440, height: 900 };
    const presses = [at(92, 160, 288, 36), at(92, 235, 288, 34), at(92, 320, 288, 200), at(84, 835, 305, 30)];
    const to = placeClip(tile, tiles, model, sizes, room, view, [], presses, true)!, own = at(to.left, to.top, sizes[to.size]!.width, sizes[to.size]!.height);
    expect(to).toMatchObject({ left: 86, size: 0 });
    for (const p of presses) expect(apart(own, p)).toBe(true);
    // The nearest free place: right under what is pressed there.
    expect(to.top - 520).toBeGreaterThanOrEqual(0);
    expect(to.top - 520).toBeLessThan(14);
  });
  it('with no free place it does not come by itself; pointed at, it comes beside its button, not in a far corner', () => {
    const args = [at(4, 278, 67, 62), at(0, 76, 76, 460), at(420, 100, 660, 740), sizes, { width: 1440, height: 900 }, at(398, 76, 700, 796), [], [at(84, 80, 305, 790)]] as const;
    expect(placeClip(...args, true)).toBeNull();
    expect(placeClip(...args)).toEqual({ left: 86, top: 278, size: 0 });
  });
  const check = (button: Box, model: Box | null, room: { width: number; height: number }, tools = button) => {
    const to = placeClip(button, tools, model, sizes, room);
    if (!to) return null;
    const own = at(to.left, to.top, sizes[to.size]!.width, sizes[to.size]!.height);
    expect(apart(own, tools)).toBe(true);
    if (model) expect(apart(own, model)).toBe(true);
    expect(own.left >= 0 && own.top >= 0 && own.right <= room.width && own.bottom <= room.height).toBe(true);
    return to;
  };
  it('is beside the button when there is room', () => expect(check(at(12, 100, 90, 60), at(600, 100, 400, 700), { width: 1440, height: 900 })).toEqual({ left: 112, top: 100, size: 0 }));
  it('gets smaller where there is no room for it as it is', () => expect(check(at(12, 100, 90, 60), at(310, 20, 420, 460), { width: 760, height: 500 }, at(8, 8, 98, 480))).toEqual({ left: 116, top: 100, size: 2 }));
  it('is close to the tools in the view of the model, not over the panel: under them when the model is beside them', () => {
    const tools = at(12, 90, 94, 474), view = at(0, 78, 1100, 794), model = at(310, 265, 450, 455), to = placeClip(at(17, 449, 84, 71), tools, model, sizes, { width: 1440, height: 900 }, view)!;
    expect(to).toEqual({ left: 8, top: 574, size: 0 });
    expect(apart(at(to.left, to.top, sizes[to.size]!.width, sizes[to.size]!.height), model)).toBe(true);
  });
  it('is a smaller one there before it goes over the panel', () => {
    expect(placeClip(at(17, 449, 84, 71), at(12, 90, 94, 700), at(310, 265, 450, 455), sizes, { width: 1440, height: 900 }, at(0, 78, 1100, 794))).toEqual({ left: 116, top: 449, size: 2 });
  });
  it('is in the view of the model for a button in the panel beside it', () => {
    expect(placeClip(at(93, 292, 129, 28), at(93, 292, 129, 28), at(690, 265, 440, 455), sizes, { width: 1440, height: 900 }, at(398, 76, 1042, 796))).toMatchObject({ left: 406, size: 1 });
  });
  it('is in the lower corner, not on the first buttons of the panel, when the model fills the view', () => {
    expect(placeClip(at(17, 449, 84, 71), at(12, 90, 94, 474), at(110, 80, 980, 780), sizes, { width: 1440, height: 900 }, at(0, 78, 1100, 794))).toMatchObject({ left: 1144, size: 0 });
  });
  it('leaves the tools beside the model free as well, for a tile or a button of the panel', () => {
    const rail = at(410, 88, 94, 316), tile = [at(4, 278, 67, 62), at(0, 76, 76, 420), at(690, 265, 440, 455), sizes, { width: 1440, height: 900 }, at(398, 76, 1042, 796)] as const;
    expect(apart(at(406, placeClip(...tile)!.top, sizes[0]!.width, sizes[0]!.height), rail)).toBe(false);
    const to = placeClip(...tile, [rail])!;
    expect(to.left).toBe(406);
    expect(apart(at(to.left, to.top, sizes[to.size]!.width, sizes[to.size]!.height), rail)).toBe(true);
    // With tools everywhere it still comes.
    expect(placeClip(...tile, [at(0, 0, 1440, 900)])).toEqual(placeClip(...tile));
  });
  it('stays inside at the lower edge', () => expect(check(at(12, 840, 90, 50), null, { width: 1440, height: 900 })!.top).toBeLessThan(840));
  it('is over the panel on a phone, with the model above and the button between', () => expect(check(at(80, 380, 66, 48), at(60, 60, 250, 300), { width: 375, height: 812 })!.top).toBeGreaterThan(420));
  it('does not come where it would cover the model anyway', () => expect(placeClip(at(12, 100, 90, 60), at(12, 100, 90, 60), at(0, 0, 700, 500), sizes, { width: 700, height: 500 })).toBeNull());
});
