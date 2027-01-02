/**
 * Plates printed one colour after another on which some parts stay where somebody put them. The others are put around them: first beside parts of their own colour, then where the
 * print head has its room, and on further plates (`colourPlates`) when there is none. What was put by hand is not moved, but for one over the edge, which comes back onto
 * the plate: where two stand too close, that is told (`clashes`).
 */
import { platesApart } from './arrange';
import { hullOf, type colourPlates, type ColourArea, type ColourPart, type ColourPlace, type ColourPlate, type ColourRules, type HighOf } from './byColour';
import type { HeadRoom } from './purge';
import { lowestFirst } from './turns';
import { marginsAt, onPlate, type Margins } from './sliceReach';

/** Where a part stays: turned by `spin` degrees, the middle of its box at x and y of the area. Without `at`: anywhere on that plate. `plate` only says which parts share one. */
export interface Stay { plate: number; at?: { x: number; y: number; spin: number }; /** Its plate is finished: only what was put on it by hand comes onto it. */ full?: true; /** For the plates of one model (`platesByHand`): the app put it there, and it may go elsewhere; or somebody put it on this plate, where it may be shifted. Else it stays at this very spot. */ by?: 'app' | 'plate' }
/** Two parts that cannot stay like that, by their places in the list: too close for the print head or to each other, both too tall, or with more filaments than can be loaded. `room`: there is no room for it on the plate it was put on, the same one twice. `left`: it went to another plate for one that was put there, twice too; nothing is wrong with that. */
export type Clash = { parts: [number, number]; why: 'close' | 'tall' | 'load' | 'room' | 'left' };

/** Whether nothing may be printed like that. */
export const stopsPrint = ({ why }: Clash): boolean => why !== 'room' && why !== 'left';

interface Box { part: number; spin: number; x0: number; y0: number; x1: number; y1: number; /** What the slicer puts beyond it by itself. */ more: Margins }
interface Block { object: string; x0: number; y0: number; x1: number; y1: number; high: number; brim: number; boxes: Box[] }
const E = 1e-6;

/** How wide and deep an outline is when it is turned. */
export function turnedSize(outline: readonly number[], deg: number): { w: number; d: number } {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < outline.length; i += 2) { const u = outline[i]! * c - outline[i + 1]! * s, v = outline[i]! * s + outline[i + 1]! * c; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
  return { w: x1 - x0, d: y1 - y0 };
}

export type Around = { plates: ColourPlate[]; clashes: Clash[] } | { plates: null; large: number[] };
/** Plates that nobody touched have nothing that is wrong. */
export const withoutClash = (r: ReturnType<typeof colourPlates>): Around => (r.plates ? { ...r, clashes: [] } : r);

/** `groups`: as `platemates` gives them. What was put on a plate by hand may be beside any. */
export function platesAround(parts: readonly ColourPart[], stays: readonly (Stay | undefined)[], area: ColourArea, room: HeadRoom, loads: (list: readonly number[]) => boolean, r: ColourRules, groups: readonly number[] = parts.map(() => 0), highOf: HighOf = (list) => Math.max(...list.map((i) => parts[i]!.heightMm))): Around {
  const { wideMm: W, deepMm: D } = area, hulls = parts.map((p) => hullOf(p.outline).flat()), clashes: Clash[] = [];
  const mores = new Map<string, Margins>(), moreOf = (part: number, spin: number): Margins => { const key = `${part} ${spin}`, had = mores.get(key) ?? marginsAt(hulls[part]!, parts[part]!.outer, spin); mores.set(key, had); return had; };
  const boxOf = (part: number, spin: number, x: number, y: number): Box => { const { w, d } = turnedSize(hulls[part]!, spin); return { part, spin, x0: x, y0: y, x1: x + w, y1: y + d, more: moreOf(part, spin) }; };
  /** All of an object on a plate, with its brim. */
  const blockOf = (object: string, boxes: Box[]): Block => {
    const brim = Math.max(...boxes.map((b) => parts[b.part]!.brimMm));
    return { object, boxes, brim, high: highOf(boxes.map((b) => b.part)), x0: Math.min(...boxes.map((b) => b.x0 - Math.max(brim, b.more.left))), y0: Math.min(...boxes.map((b) => b.y0 - Math.max(brim, b.more.front))), x1: Math.max(...boxes.map((b) => b.x1 + Math.max(brim, b.more.right))), y1: Math.max(...boxes.map((b) => b.y1 + Math.max(brim, b.more.back))) };
  };
  const blocksOf = (boxes: readonly Box[]): Block[] => [...new Set(boxes.map((b) => parts[b.part]!.object))].map((o) => blockOf(o, boxes.filter((b) => parts[b.part]!.object === o)));
  const apart = (a: Pick<Box, 'x0' | 'y0' | 'x1' | 'y1'>, b: Pick<Box, 'x0' | 'y0' | 'x1' | 'y1'>, gap: number): boolean => a.x1 + gap <= b.x0 + E || b.x1 + gap <= a.x0 + E || a.y1 + gap <= b.y0 + E || b.y1 + gap <= a.y0 + E;
  /** Room for the print head: also from corner to corner. */
  const clear = (a: Block, b: Block): boolean => Math.hypot(Math.max(0, a.x0 - b.x1, b.x0 - a.x1), Math.max(0, a.y0 - b.y1, b.y0 - a.y1)) >= room.aroundMm - E;
  /** What is wrong on a plate. */
  const wrong = (boxes: readonly Box[], first = false): Clash[] => {
    const out: Clash[] = [], blocks = blocksOf(boxes), say = (why: Clash['why'], a: number, b: number): boolean => { out.push({ parts: [a, b], why }); return first; };
    // Within a colour the parts are one object: they only may not run into each other, and each needs its brim.
    for (const k of blocks) for (const [i, a] of k.boxes.entries()) for (const b of k.boxes.slice(i + 1)) if (!apart(a, b, Math.max(Math.min(1, r.gapMm), k.brim)) && say('close', a.part, b.part)) return out;
    const tallest = (k: Block): number => k.boxes.reduce((a, b) => (parts[b.part]!.heightMm > parts[a.part]!.heightMm ? b : a)).part;
    /** The two of these objects that are nearest to each other. */
    const nearest = (a: Block, b: Block): [number, number] => { let to: [number, number] = [a.boxes[0]!.part, b.boxes[0]!.part], least = Infinity; for (const p of a.boxes) for (const q of b.boxes) { const g = Math.max(p.x0 - q.x1, q.x0 - p.x1, p.y0 - q.y1, q.y0 - p.y1); if (g < least) { least = g; to = [p.part, q.part]; } } return to; };
    for (const [i, a] of blocks.entries()) for (const b of blocks.slice(i + 1)) {
      if (!clear(a, b)) { if (say('close', ...nearest(a, b))) return out; continue; }
      // The rod passes over all that stands beside the head: of two in a row only the one that is printed last may be higher. Under the lid only the very last.
      const row = !(a.y1 + room.aroundMm <= b.y0 + E || b.y1 + room.aroundMm <= a.y0 + E);
      if (((row && Math.min(a.high, b.high) > room.underRodMm + E) || Math.min(a.high, b.high) > room.underLidMm + E) && say('tall', tallest(a), tallest(b))) return out;
    }
    if (!loads(boxes.map((b) => b.part)) && boxes.length) say('load', boxes[0]!.part, boxes.at(-1)!.part);
    return out;
  };

  // No place makes a part lower.
  const tooTall = parts.flatMap((p, i) => (p.heightMm > area.highMm + E ? [i] : []));
  if (tooTall.length) return { plates: null, large: tooTall };

  const plates = new Map<number, Box[]>(), rest: number[] = [], onto = new Map<number, Box[]>();
  parts.forEach((_, i) => {
    const s = stays[i], had = s && (plates.get(s.plate) ?? []);
    if (s && had) plates.set(s.plate, had);
    if (had && !s.at) { rest.push(i); onto.set(i, had); return; }
    const { w, d } = turnedSize(hulls[i]!, s?.at?.spin ?? 0), { object } = parts[i]!, brim = Math.max(...parts.map((p) => (p.object === object ? p.brimMm : 0)));
    // One that has no room on a plate like that does not stay.
    if (!s?.at || w + 2 * brim > W + E || d + 2 * brim > D + E) { rest.push(i); return; }
    const on = (v: number, own: number, all: number): number => Math.max(brim, Math.min(v - own / 2, all - brim - own));
    had!.push(boxOf(i, s.at.spin, on(s.at.x, w, W), on(s.at.y, d, D)));
  });
  const inOrder = [...plates].sort(([a], [b]) => a - b), kept = inOrder.map(([, boxes]) => boxes);
  for (const boxes of kept) clashes.push(...wrong(boxes));

  // The largest first. A place is tried at the edges of what stands there already, and of the plate.
  const spins = Array.from({ length: Math.round(180 / r.stepDeg) }, (_, k) => k * r.stepDeg), left: number[] = [];
  const least = (i: number, of: (s: { w: number; d: number }) => number): number => spins.reduce((a, b) => (of(turnedSize(hulls[i]!, b)) < of(turnedSize(hulls[i]!, a)) - 1e-3 ? b : a));
  const size = new Map(rest.map((i) => { const s = turnedSize(hulls[i]!, least(i, (q) => q.w * q.d)); return [i, s.w * s.d]; }));
  // One that clashes already takes no more: every place on it would look wrong.
  const open = kept.filter((boxes) => !wrong(boxes, true).length), full = new Set(stays.flatMap((s) => (s?.full ? [plates.get(s.plate)] : [])));
  for (const i of [...rest].sort((a, b) => Number(onto.has(b)) - Number(onto.has(a)) || size.get(b)! - size.get(a)! || a - b)) {
    const { object, brimMm } = parts[i]!, turns = [...new Set([least(i, (s) => s.w * s.d), least(i, (s) => s.w), least(i, (s) => s.d)])];
    let to = null as { boxes: Box[]; box: Box; cost: number } | null;
    const asked = onto.get(i);
    for (const boxes of (asked ? open.filter((b) => b === asked) : open.filter((b) => b.length && !full.has(b) && b.every((q) => groups[q.part] === groups[i]))).sort((a, b) => Number(b.some((q) => parts[q.part]!.object === object)) - Number(a.some((q) => parts[q.part]!.object === object)))) {
      const blocks = blocksOf(boxes), own = blocks.find((b) => b.object === object), brim = Math.max(brimMm, own?.brim ?? 0), gap = Math.max(r.gapMm, brim);
      for (const spin of turns) {
        const { w, d } = turnedSize(hulls[i]!, spin), more = moreOf(i, spin), out = (v: number): number => Math.max(0, v - brim), left = Math.max(brim, more.left), right = Math.max(brim, more.right), front = Math.max(brim, more.front), back = Math.max(brim, more.back);
        // With all that is printed round it, it stays on the plate as far as there is room.
        const [l, r1] = onPlate(out(more.left), out(more.right), w + 2 * brim, W), [f, b1] = onPlate(out(more.front), out(more.back), d + 2 * brim, D), x0 = brim + l, x1 = W - w - brim - r1, y0 = brim + f, y1 = D - d - brim - b1, xs = new Set([x0, x1]), ys = new Set([y0, y1]);
        // On an empty plate it stands in the middle.
        if (!boxes.length) { xs.clear(); ys.clear(); xs.add((W - w) / 2); ys.add((D - d) / 2); }
        for (const b of blocks) if (b === own) for (const q of b.boxes) { xs.add(q.x1 + gap).add(q.x0 - w - gap).add(q.x0); ys.add(q.y1 + gap).add(q.y0 - d - gap).add(q.y0); }
        else { xs.add(b.x1 + room.aroundMm + left).add(b.x0 - w - room.aroundMm - right).add(b.x0 + left); ys.add(b.y1 + room.aroundMm + front).add(b.y0 - d - room.aroundMm - back).add(b.y0 + front); }
        for (const x of xs) for (const y of ys) {
          if (x < x0 - E || y < y0 - E || x > x1 + E || y > y1 + E) continue;
          const box = boxOf(i, spin, x, y), cost = own ? Math.max(own.x1, box.x1) - Math.min(own.x0, box.x0) + Math.max(own.y1, box.y1) - Math.min(own.y0, box.y0) : 1e6 + x + y;
          if (to && cost >= to.cost - E) continue;
          if (own?.boxes.some((q) => !apart(q, box, gap)) || wrong([...boxes, box], true).length) continue;
          to = { boxes, box, cost };
        }
      }
      if (to && own) break;
    }
    if (to) to.boxes.push(to.box); else left.push(i);
    if (asked && !to) clashes.push({ parts: [i, i], why: 'room' });
  }
  const more = left.length ? platesApart(left.map((i) => parts[i]!), left.map((i) => groups[i]!), area, room, (list) => loads(list.map((k) => left[k]!)), r, (list) => highOf(list.map((k) => left[k]!))) : { plates: [] as ColourPlate[] };
  if (!more.plates) return { plates: null, large: more.large.map((k) => left[k]!) };
  const placed = (boxes: readonly Box[]): ColourPlate => lowestFirst(blocksOf(boxes).sort((a, b) => a.boxes[0]!.part - b.boxes[0]!.part), (b) => ({ high: b.high, filament: parts[b.boxes[0]!.part]!.filament })).map((k) => k.boxes.map(({ part, spin, x0, y0 }): ColourPlace => ({ part, spin, x: x0, y: y0 })).sort((a, b) => a.part - b.part));
  const others = more.plates.map((p) => p.map((o) => o.map((m) => ({ ...m, part: left[m.part]! })))), all: ColourPlate[] = [];
  // Each plate keeps its number where there are others to go before it.
  for (const [at, boxes] of inOrder) if (boxes.length) { while (all.length < at && others.length) all.push(others.shift()!); all.push(placed(boxes)); }
  return { plates: [...all, ...others], clashes };
}
