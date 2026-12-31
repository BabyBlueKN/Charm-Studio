/**
 * What Bambu Studio lays on its prime tower, for estimate.ts: of a printer where each filament has a tool of its own (Bambu Lab H3C) and, with `by`, of an A1 and an X2D.
 * Where nothing is flushed, the tower is most of what a change costs. Read layer by layer from sliced files (tools/bambu/nine-tools.ts). Filaments that hardly stick to each other, as PLA and Support for PLA, get a
 * block each, side by side: each as large as its largest layer needs, and thus by the thinnest layers. Where the second block begins or ends, some layers of it are laid full.
 */
import { toolChangeDefaults as T } from '@charm-studio/defaults';

export interface TowerFilament { /** Goes onto the tower after a change, mm³. */ primeMm3: number; /** The most it can flow, mm³/s. */ flow: number; /** Filaments of one kind share a block. */ kind: string }
export interface TowerLayer { h: number; /** Filaments of the layer, from 1 on. */ uses: readonly number[] }
export interface TowerLaid { /** Filament and mm³. */ laid: [number, number][]; seconds: number }

/** The least side of a tower this high, mm. */
function leastSide(high: number): number {
  const l = T.leastSide, i = l.findIndex(([z]) => z >= high);
  if (i <= 0) return i ? l.at(-1)![1] : l[0]![1];
  const [a, b] = [l[i - 1]!, l[i]!];
  return a[1] + ((high - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
}
/** `layers`: those with a tower, from the plate up. `gap`: how far apart its lines lie, 1 for touching. `thickest`: the thickest layer of the tower, mm. The answer is asked for layer by layer: `into`, the filaments changed to; `now`, the one that is on the head then. */
export function toolTower(layers: readonly TowerLayer[], filaments: readonly TowerFilament[], gap: number, thickest: number, by: { primeShare: number; sideMm: number; aroundMm: number; mostMm2: number } = T): (k: number, into: readonly number[], now: number) => TowerLaid {
  const of = (f: number): TowerFilament => filaments[f - 1] ?? { primeMm3: 30, flow: 12, kind: '' }, prime = (f: number): number => of(f).primeMm3 * by.primeShare, need = new Map<string, number>();
  for (const [k, { h, uses }] of layers.entries()) {
    // One filament alone is changed to where the layer below has only others.
    const fresh = k > 0 && !uses.some((f) => layers[k - 1]!.uses.includes(f));
    if (uses.length < 2 && !fresh) continue;
    const kinds = new Map<string, number[]>();
    for (const f of uses) kinds.set(of(f).kind, [...(kinds.get(of(f).kind) ?? []), prime(f)]);
    // One is on the head already: with one kind it is one of these.
    for (const [kind, all] of kinds) need.set(kind, Math.max(need.get(kind) ?? 0, (all.reduce((s, v) => s + v, 0) - (kinds.size === 1 && !fresh ? Math.min(...all) : 0)) / h));
  }
  const usual = of(layers[0]?.uses[0] ?? 1).kind, blocks = new Map([...need].map(([kind, mm2]): [string, number] => [kind, mm2 * gap])), area = [...blocks.values()].reduce((s, v) => s + v, 0), side = area ? T.ribs * Math.sqrt(area) + by.sideMm : 0, other = area - (blocks.get(usual) ?? 0), several = blocks.size > 1;
  /** A high tower stands on a wider foot, which gets narrower up to its top. */
  const tops: number[] = [], high = layers.reduce((z, { h }) => { tops.push(z + h); return z + h; }, 0), wider = area ? Math.max(0, leastSide(high) - side) : 0;
  /** Layers on which both kinds are printed, and how far each layer is from where that begins and ends. */
  const both = layers.map(({ uses }) => several && new Set(uses.map((f) => of(f).kind)).size > 1), since: number[] = [], till: number[] = [];
  both.forEach((b, k) => { since[k] = k && both[k - 1] === b ? since[k - 1]! + 1 : 0; });
  for (let k = both.length - 1; k >= 0; k--) till[k] = k + 1 < both.length && both[k + 1] === both[k] ? till[k + 1]! + 1 : 0;
  const ends = both.map((_, k) => k + till[k]! + 1 >= both.length), begins = both.map((_, k) => k - since[k]! <= 0), last = new Map<string, number>();
  return (k, into, now) => {
    const { h } = layers[k]!, each = new Map<number, number>(), add = (f: number, mm3: number): void => { if (mm3 > 0) each.set(f, (each.get(f) ?? 0) + mm3); };
    let primed = 0;
    for (const f of into) {
      // A block that was left out on the layer below is laid as thick as both.
      const kind = of(f).kind, thick = several && (last.get(kind) ?? k - 1) < k - 1 ? Math.max(1, Math.min(2 * h, thickest) / h) : 1;
      primed += prime(f);
      add(f, prime(f) * thick);
      last.set(kind, k);
    }
    if (!into.length) for (const kind of blocks.keys()) last.set(kind, k);
    if (!k) add(now, ((side + wider) ** 2 + (side + wider) * T.footMm) * h);
    else {
      const frame = (Math.min(by.mostMm2, by.aroundMm * side + T.within * Math.max(0, area - (primed / h) * gap)) + T.widerMm * wider * (1 - tops[k]! / high)) * h, second = both[k] ? [...layers[k]!.uses].find((f) => of(f).kind !== usual) : undefined;
      if (second) { add(second, (frame * other) / area); add(now === second ? layers[k]!.uses.find((f) => f !== second) ?? now : now, (frame * (area - other)) / area); } else add(now, frame);
    }
    const slow = several && k > 0 && since[k]! < T.full.slow && !(begins[k] && !both[k]), full = slow || (several && k > 0 && !ends[k] && till[k]! < T.full.before);
    if (full) add(both[k] ? layers[k]!.uses.find((f) => of(f).kind !== usual) ?? now : now, (both[k] ? T.full.among : T.full.alone) * other * h);
    let seconds = 0, all = 0;
    for (const [f, mm3] of each) { all += mm3; seconds += mm3 / (T.flowShare * Math.min(T.mostFlow, of(f).flow)); }
    if (!k) seconds = all / h / T.footMm2S; else if (slow) seconds = all / h / T.slowMm2S;
    return { laid: [...each], seconds };
  };
}
