/** A part as it goes into the file, as something to draw: every triangle in the colour of its filament. */
import type { CareSaid, Clash, DrawnTines, FitSaid, OverTop, Slopes, HeadRoom, Stood, BambuExportResult, CradleSaid, TinyColour, ExportIssue, FilamentNeed, Hold, OrderPart, PartPlace, PieceBlock, PlateEstimate, PostBlock, Risk, Stand, Waste } from '@charm-studio/bambu3mf';
import { lessChangingDefaults } from '@charm-studio/defaults';
import { wasteOf } from '@charm-studio/bambu3mf/waste';
import type { PlateLoad } from '@charm-studio/bambu3mf/load';
import type { PartShape } from '@charm-studio/render';
import { coloursOfPlates } from '@charm-studio/learning';

/** A place with a filling of its own, in the coordinates of its part. */
export interface BambuDense { lo: [number, number, number]; hi: [number, number, number]; percent: number; own?: true }
export interface ShownPart { shape: PartShape; /** The colour of the part's own filament. */ tint: string; /** Its filaments, counted from 1. */ filaments: number[] }
export type FigureLook =
  | { ok: false; issues: ExportIssue[] }
  | { ok: true; issues: ExportIssue[]; /** As in `FigureResult`. */ thin?: boolean[]; between?: boolean[]; /** The filaments of each plate, counted from 1. */ plates: number[][]; parts: (ShownPart & PartPlace & { name: string; /** 1 for each triangle of a hidden face. */ hidden?: Uint8Array })[]; /** The purge pieces that stand beside them. */ blocks: PieceBlock[]; /** The thin posts beside parts. */ posts: PostBlock[]; /** The joined feet round parts. */ feet: PostBlock[]; /** How each part holds on the plate. */ holds: Hold[]; /** Whether the brim of each is drawn by us as part of its shape: no brim of the slicer is then looked for. */ ownBrims?: boolean[]; /** What speaks against each standing while it prints. */ risks: (Risk | null)[]; /** What is measured of those, for their order. */ stands: (Stand | null)[]; /** Support of our own for each. */ cradles: CradleSaid[]; /** The colours of each that are mostly tiny loops. */ tiny: TinyColour[][]; /** Of each filament of the file, its number among those that were given, from 1. */ given: number[]; /** Filaments that only the figures printed together with this one have: they follow those that were given. */ more?: MoreFilament[]; /** Of each plate, where a roll outside feeds the second nozzle: the filament from there. */ outside?: (number | null)[]; /** Painted parts are on more plates, as their colours cannot be loaded at once. */ parted?: true; /** Room for the print head between parts that are printed one after another, mm. */ headMm?: number; /** The layers of each part, where some are not even: see `Ordered`. */ layering?: (string | null)[]; slopes?: (Slopes | null)[]; /** One after another: the objects as they are printed, and the room the head needs: see `Ordered`. */ objects?: (Stood & { plate: number; parts: number[] })[]; room?: HeadRoom; /** Where the filling of each is denser, and how full it is elsewhere: see `Ordered`. */ dense?: BambuDense[][]; full?: number[]; /** Parts whose layers stay even though they should follow the shape. */ even?: number[]; /** Places by hand over the top of their part, and plates in the usual order after all: see `FigureResult`. */ over?: OverTop[]; usualOrder?: number[]; /** Hidden edges on the plate that are set back: see `FigureResult`. */ fits?: (FitSaid | null)[]; /** What weak places get, and the tines of fins: see `FigureResult`. */ cares?: (CareSaid | null)[]; tines?: (DrawnTines | null)[]; /** Parts that were put by hand where they cannot stay, and those that made room: see `platesByHand`. */ clashes?: Clash[] };

export interface MoreFilament { name: string; colour: string; hex: string }
/** Some of the parts on one printer. */
export interface FigureShare { cost: PrintCost; plates: PlateLoad[]; given: number[]; more?: MoreFilament[]; outside: boolean; /** Which parts, by their place among those held. */ only: number[]; /** How they lie, when that was asked. */ look?: FigureLook }

/** What it takes to print something in one way. `about`: worked out here, not by the slicer. `problem`: it cannot be printed like that, and why. */
export type PrintCost = { seconds: number; grams: number; binGrams: number; changes: number; plates: number; about: boolean; /** The same weight by filament. */ uses: readonly FilamentNeed[]; /** What the changes of color cost of that, as estimated here. `part`: its place among the held parts, -1 for one of another figure. */ waste?: Waste; /** With layers that follow the shape: how many parts keep even ones all the same. */ even?: number; /** The most filaments on one of its plates, as far as it was worked out here. */ colours?: 'one' | 'two' | 'more'; /** Threads and inserts that print with solid plastic round them. */ solid?: number; /** What each plate takes. */ each?: readonly { seconds: number; grams: number }[] } | { problem: string };
export function figuresOf(r: BambuExportResult): PrintCost {
  const list = r.ok ? r.estimate : undefined;
  if (!list) return { problem: (!r.ok && r.issues.find((i) => i.severity === 'error')?.message) || 'This could not be worked out.' };
  const sum = (of: (e: PlateEstimate) => number): number => list.reduce((n, e) => n + of(e), 0);
  const waste = wasteOf(list, lessChangingDefaults.band);
  return { ...(waste && { waste }), seconds: sum((e) => e.seconds), grams: sum((e) => e.grams), binGrams: sum((e) => e.binGrams), changes: sum((e) => e.changes), plates: list.length, about: true, uses: (r.ok && r.needs) || [], colours: coloursOfPlates(list.map((e) => e.each)), each: list.map(({ seconds, grams }) => ({ seconds, grams })), ...(r.ok && r.summary.solid && { solid: r.summary.solid }) };
}
/** Several files together. One that cannot be printed stands for all. */
export function allCosts(list: readonly PrintCost[]): PrintCost {
  const wrong = list.find((c) => 'problem' in c), good = list.flatMap((c) => ('problem' in c ? [] : [c])), sum = (of: (c: (typeof good)[number]) => number): number => good.reduce((n, c) => n + of(c), 0);
  return wrong ?? { seconds: sum((c) => c.seconds), grams: sum((c) => c.grams), binGrams: sum((c) => c.binGrams), changes: sum((c) => c.changes), plates: sum((c) => c.plates), about: good.some((c) => c.about), uses: good.flatMap((c) => c.uses), ...(good.some((c) => c.solid) && { solid: sum((c) => c.solid ?? 0) }), ...(good.every((c) => c.colours) && { colours: (['more', 'two', 'one'] as const).find((k) => good.some((c) => c.colours === k)) ?? 'one' }) };
}

/** `hexes`: the colour of each filament. Every triangle has corners of its own, for hard edges and one colour. */
export function shownPart({ positions: p, indices: x, paint, filament }: Pick<OrderPart, 'positions' | 'indices' | 'paint' | 'filament'>, hexes: readonly string[]): ShownPart {
  const n = x.length / 3, positions = new Float32Array(9 * n), normals = new Float32Array(9 * n), indices = new Uint32Array(3 * n), used = new Set<number>();
  const several = !!paint && Array.prototype.some.call(paint, (f: number) => f && f !== filament), colours = several ? new Uint8Array(9 * n) : undefined;
  const rgb = hexes.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)));
  for (let t = 0; t < n; t++) {
    const at = 9 * t, f = paint?.[t] || filament;
    used.add(f);
    for (let k = 0; k < 3; k++) {
      indices[3 * t + k] = 3 * t + k;
      for (let a = 0; a < 3; a++) {
        positions[at + 3 * k + a] = p[3 * x[3 * t + k]! + a]!;
        if (colours) colours[at + 3 * k + a] = rgb[f - 1]?.[a] ?? 128;
      }
    }
    const [a, b, c, d, e, g] = [3, 4, 5, 6, 7, 8].map((k) => positions[at + k]! - positions[at + (k % 3)]!) as [number, number, number, number, number, number];
    const nx = b * g - c * e, ny = c * d - a * g, nz = a * e - b * d, long = Math.hypot(nx, ny, nz) || 1;
    for (let k = 0; k < 9; k += 3) { normals[at + k] = nx / long; normals[at + k + 1] = ny / long; normals[at + k + 2] = nz / long; }
  }
  return { shape: { positions, normals, ...(colours && { colours }), indices, cut: { positions: new Float32Array(0), indices: new Uint32Array(0) } }, tint: hexes[filament - 1] ?? '#888888', filaments: [...used].sort((a, b) => a - b) };
}
