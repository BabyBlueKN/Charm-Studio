/** The smallest MP4 file there is for a short clip without sound: one H.264 track, all that a player asks for first in front (so it starts at once). ISO 14496-12 and -15. */
export interface Coded { data: Uint8Array; key: boolean; /** How long it is shown, ms. */ ms: number }
export interface Colours { primaries: number; transfer: number; matrix: number; full: boolean }

/** Units of time in a second: whole milliseconds. */
const TICKS = 1000;
const join = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; };
const text = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u16 = (...v: number[]): Uint8Array => join(v.map((x) => Uint8Array.of((x >> 8) & 255, x & 255)));
const u32 = (...v: number[]): Uint8Array => join(v.map((x) => Uint8Array.of((x >>> 24) & 255, (x >>> 16) & 255, (x >>> 8) & 255, x & 255)));
const box = (kind: string, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => { const body = join(parts); return join([u32(body.length + 8), text(kind), body]); };
/** With a version and flags in front. */
const full = (kind: string, flags: number, ...parts: Uint8Array[]): Uint8Array<ArrayBuffer> => box(kind, u32(flags), ...parts);
const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), none = (n: number): Uint8Array => new Uint8Array(n);

/** `setup`: the avcC record of the encoder. */
export function mp4({ width, height, setup, colours, frames }: { width: number; height: number; setup: Uint8Array; colours: Colours; frames: readonly Coded[] }): Uint8Array<ArrayBuffer> {
  const whole = frames.reduce((n, f) => n + Math.round(f.ms), 0), runs: [number, number][] = [];
  for (const f of frames) { const ms = Math.round(f.ms), last = runs.at(-1); if (last?.[1] === ms) last[0]++; else runs.push([1, ms]); }
  const picture = box('avc1', none(6), u16(1), none(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), none(32), u16(24, 0xffff), box('avcC', setup), box('colr', text('nclx'), u16(colours.primaries, colours.transfer, colours.matrix), Uint8Array.of(colours.full ? 128 : 0)));
  const keys = frames.flatMap((f, i) => (f.key ? [i + 1] : []));
  const head = (at: number): Uint8Array => box('moov',
    full('mvhd', 0, u32(0, 0, TICKS, whole, 0x10000), u16(0x100), none(10), MATRIX, none(24), u32(2)),
    box('trak', full('tkhd', 3, u32(0, 0, 1, 0, whole), none(8), u16(0, 0, 0, 0), MATRIX, u32(width << 16, height << 16)),
      box('mdia', full('mdhd', 0, u32(0, 0, TICKS, whole), u16(0x55c4, 0)), full('hdlr', 0, none(4), text('vide'), none(12), text('Clip\0')),
        box('minf', full('vmhd', 1, none(8)), box('dinf', full('dref', 0, u32(1), full('url ', 1))),
          box('stbl', full('stsd', 0, u32(1), picture), full('stts', 0, u32(runs.length), ...runs.map((r) => u32(...r))), full('stsc', 0, u32(1, 1, frames.length, 1)),
            full('stsz', 0, u32(0, frames.length), ...frames.map((f) => u32(f.data.length))), full('stco', 0, u32(1, at)), full('stss', 0, u32(keys.length, ...keys)))))));
  const kind = box('ftyp', text('isom'), u32(512), text('isomiso2avc1mp41'));
  return join([kind, head(kind.length + head(0).length + 8), box('mdat', ...frames.map((f) => f.data))]);
}
