/**
 * What a sliced plate prints, layer by layer: read from the G-code that Bambu Studio writes, for showing it (W-65). Reading only: nothing here
 * runs, changes or sends G-code. Learned from files the installed version made (docs/design/PRINT_WORKSPACE.md); none of its code is used.
 *
 * The file is given in pieces of bytes, so that it never has to be one long text. Lines are kept as flat arrays in the order they are printed:
 * "everything up to layer k" is then the first `layers[k].to` lines, also when parts are printed one after another and the height starts again.
 */

import { toolChangeDefaults } from '@charm-studio/defaults';

/** The kinds of line that are told apart, in the order of their numbers in `SlicedPlate.kind`. `piece`: in a purge piece, whatever kind it is there. */
export const LINE_KINDS = ['other', 'outer-wall', 'inner-wall', 'overhang', 'top', 'bottom', 'solid', 'filling', 'bridge', 'gap', 'support', 'support-top', 'brim', 'tower', 'ironing', 'piece'] as const;
export type LineKind = (typeof LINE_KINDS)[number];

const KIND_OF: Readonly<Record<string, LineKind>> = {
  'Outer wall': 'outer-wall', 'Inner wall': 'inner-wall', 'Overhang wall': 'overhang', 'Top surface': 'top', 'Bottom surface': 'bottom', 'Internal solid infill': 'solid',
  'Floating vertical shell': 'solid', 'Sparse infill': 'filling', Bridge: 'bridge', 'Internal Bridge': 'bridge', 'Gap infill': 'gap', Support: 'support', 'Support transition': 'support',
  'Support interface': 'support-top', Brim: 'brim', Skirt: 'brim', 'Prime tower': 'tower', Ironing: 'ironing',
};
const OTHER = LINE_KINDS.indexOf('other'), TOWER = LINE_KINDS.indexOf('tower'), PIECE = LINE_KINDS.indexOf('piece');
/** These keep their own kind, also where a purge piece stands. */
const NOT_PIECE: ReadonlySet<number> = new Set((['support', 'support-top', 'brim', 'tower'] as const).map((k) => LINE_KINDS.indexOf(k)));

/** Where something stands on its plate, as the printer counts, mm. */
export interface PlateArea { x0: number; y0: number; x1: number; y1: number }
const inArea = (a: PlateArea, x: number, y: number): boolean => x >= a.x0 && x <= a.x1 && y >= a.y0 && y <= a.y1;

export interface SlicedLayer {
  /** Top of the layer above the plate, mm. */
  z: number;
  heightMm: number;
  /** Its lines: from, up to but without. */
  from: number;
  to: number;
  /** Our own share of the slicer's time: it says the time that is left in whole minutes only, and between those it is divided by length and speed. */
  seconds: number;
  /** Plastic of each filament, with what is flushed at its changes. */
  grams: number[];
  /** Of that, flushed out of the nozzle beside the plate. */
  flushedGrams: number;
  /** Changes of filament in it. */
  changes: number;
  /** The filaments that print something in it, in the order they begin. */
  order: number[];
}
export interface SlicedPlate {
  layers: SlicedLayer[];
  /** Number of lines. A curve counts as several, straight ones. */
  count: number;
  /** x and y of the start and the end of each line on the plate, mm: four numbers for each. */
  xy: Float32Array;
  /** Of each line: its place in `LINE_KINDS`, its filament counted from 0, its part in `parts`, its width and height in thousandths of a mm. */
  kind: Uint8Array;
  filament: Uint8Array;
  part: Uint16Array;
  width: Uint16Array;
  height: Uint16Array;
  /** The numbers the slicer gave the parts; the first, 0, is for what belongs to none, such as the tower. */
  parts: number[];
  filaments: { type: string; colour: string; gramsPerCm3: number; /** Of all layers; what the printer pushes out while it gets ready is not in it, nor in the slicer's own total. */ grams: number }[];
  /** Plastic in the lines of each kind, by `LINE_KINDS`: without what is flushed. */
  kindGrams: number[];
  /** What was flushed at the changes from one filament to another, on average for each pair that there is. */
  flushes: { from: number; to: number; count: number; grams: number }[];
  /** How long a change takes: cutting, loading and flushing, without what is then printed on the tower or the purge piece. */
  changeSeconds: number;
  /** Time for the lines of each kind, by `LINE_KINDS`, by length and speed. */
  kindSeconds: number[];
  /** As the slicer says, with getting ready; and up to the first layer. */
  seconds: number;
  readySeconds: number;
  /** The slicer's own total, to compare. */
  slicerGrams: number;
  /** The number of layers the slicer says it made. */
  slicerLayers: number;
  /** Names of kinds of line that are not known here: a newer slicer may have more. Their lines are kept as `other`. */
  unknown: string[];
  /** The slicer's version, as it writes it. */
  madeBy: string;
  set: SlicedWith;
}
/** Settings the plate was sliced with, as far as the checks of the layers need them. */
export interface SlicedWith {
  /** Width of a line and height of a layer, mm. */
  lineMm: number;
  layerMm: number;
  /** Left free between support and what lies on it, mm. */
  supportGapMm: number;
  /** Share of the inside that is filled, 0 to 1. */
  filled: number;
  /** For each filament: a layer that takes less time than this is slowed down so that it can cool, s. 0: it is not. */
  coolSeconds: number[];
}

export class LayersError extends Error {
  constructor(readonly code: 'not-sliced' | 'too-large' | 'broken', message: string) { super(message); this.name = 'LayersError'; }
}

export interface LayerLimits {
  /** Lines at most, about 24 bytes each. */
  lines: number;
  layers: number;
  /** How far a curve may lie from the straight lines that are drawn for it, mm. */
  curveMm: number;
}
export const LAYER_LIMITS: LayerLimits = { lines: 12_000_000, layers: 20_000, curveMm: 0.02 };
/** One line of text in the file; Bambu Studio's longest are lists of settings and start code. */
const LONGEST = 4 * 2 ** 20;
const MOST_FILAMENTS = 64;
/** No printer has a place, a length or a speed beyond this (mm). A larger number would become infinite further on, in the picture and the times. */
const LARGEST = 1e9;
/** Unknown kinds of line that are named; the time left that is believed, minutes. */
const MOST_UNKNOWN = 50, LONGEST_PRINT = 1e6;
/** What is kept of the settings and totals in the file. */
const KEPT = new Set(['filament', 'filament_colour', 'filament_type', 'filament_density', 'filament_diameter', 'total filament weight [g]', 'total layer number', 'machine_load_filament_time', 'machine_unload_filament_time',
  'filament_map', 'machine_switch_extruder_time', 'handle_hotend_as_extruder', 'line_width', 'nozzle_diameter', 'layer_height', 'support_top_z_distance', 'sparse_infill_density', 'slow_down_layer_time', 'slow_down_for_layer_cooling']);

const seconds = (t: string): number => ([['d', 86400], ['h', 3600], ['m', 60], ['s', 1]] as const).reduce((n, [u, f]) => n + Number(new RegExp(`(?<!\\d)(\\d{1,7})${u}`).exec(t)?.[1] ?? 0) * f, 0);
const numbers = (t: string): number[] => t.split(/[,;]/).map((v) => Number.parseFloat(v)).filter((v) => Math.abs(v) <= LARGEST);
/** A size of the filament that can be, or the usual one. */
const within = (v: number | undefined, least: number, most: number, usual: number): number => (v !== undefined && v >= least && v <= most ? v : usual);

/** Twice as long, with what is in it. */
function longer<T extends Float32Array | Uint8Array | Uint16Array>(a: T): T {
  const b = new (a.constructor as new (n: number) => T)(a.length * 2);
  b.set(a);
  return b;
}

/** The head going from one place to another, for measuring (tools/bambu/even-check.ts). `kind`: what it draws, by `LINE_KINDS`; -1 when it draws nothing. A curve is one, as if it were straight. */
export interface Move { layer: number; kind: number; part: number; x0: number; y0: number; x1: number; y1: number; mm: number; /** mm/s. */ speed: number }

/** `turns`: the filaments one after another as they print. Of the changes of filament, the share for which one has to be loaded: all with one nozzle. `nozzle`: of each filament, counted from 1. */
export function loadedShare(turns: readonly number[], nozzle: readonly number[]): number {
  if (new Set(nozzle).size < 2) return 1;
  const holds = new Map<number, number>();
  let now = -1, changes = 0, loads = 0;
  for (const f of turns) {
    if (f === now) continue;
    const e = nozzle[f] ?? 1, has = holds.get(e);
    if (now >= 0) { changes++; if (has !== undefined && has !== f) loads++; }
    holds.set(e, f);
    now = f;
  }
  return changes ? loads / changes : 1;
}

/** Give it the file with `push`, in pieces of any size, then ask for `end`. */
export class LayerReader {
  private rest: Uint8Array = new Uint8Array(0);
  private readonly text = new TextDecoder();
  private readonly head = new Map<string, string>();
  private xy = new Float32Array(1 << 18);
  private kindOf = new Uint8Array(1 << 16);
  private filamentOf = new Uint8Array(1 << 16);
  private partOf = new Uint16Array(1 << 16);
  private widthOf = new Uint16Array(1 << 16);
  private heightOf = new Uint16Array(1 << 16);
  private n = 0;
  /** The filaments as they really follow each other on the plate, also when one comes back in the same layer. */
  private readonly turns: number[] = [];
  private readonly found: { z: number; height: number; from: number; to: number; at: number; e: Float64Array; flushed: Float64Array; changes: number; order: number[] }[] = [];
  private readonly parts = new Map<number, number>([[0, 0]]);
  private readonly unknown = new Set<string>();
  /** Length of filament in the lines, for each filament and kind. */
  private readonly drawn = new Float64Array(MOST_FILAMENTS * LINE_KINDS.length);
  private readonly timed = new Float64Array(LINE_KINDS.length);
  /** The change that goes on, or was the last; and all of them, by from and to. */
  private last: { count: number; mm: number } | null = null;
  private readonly pairs = new Map<number, { count: number; mm: number }>();
  private changeClock = 0;
  /** Time by length and speed so far, s, and what the slicer said was left at that moment. */
  private clock = 0;
  private readonly said: [clock: number, left: number][] = [];
  /** Where the head is, and how the next numbers are meant. */
  private x = 0; private y = 0; private z = 0; private e = 0; private speed = 0;
  private relative = false; private relativeE = false;
  private kind = OTHER; private width = 0; private height = 0; private part = 0; private filament = 0;
  /** Several parts on the plate are marked where each starts and stops; one alone is only named. */
  private marked = false;
  /** Between a change of filament and the next kind of line: that plastic is flushed, not printed. */
  private changing = false;
  /** Only this part of a change is plastic that goes out: the rest puts back what the printer pulled in by a command of its own. */
  private flushing = false;
  private itself = false;
  private runs = false; private ended = false;
  /** The words of the last command: X Y Z E F I J, and which of them were there. */
  private readonly word = new Float64Array(7);
  private has = 0;

  /** `pieces`: where purge pieces stand. The file does not say it: there they are parts like any other. `seen`: told of every move that is not part of a change. */
  constructor(private readonly limits: LayerLimits = LAYER_LIMITS, private readonly pieces: readonly PlateArea[] = [], private readonly seen?: (m: Move) => void) {}

  push(bytes: Uint8Array): void {
    let data = bytes, from = 0;
    if (this.rest.length) {
      const end = bytes.indexOf(10);
      if (this.rest.length + (end < 0 ? bytes.length : end) > LONGEST) throw new LayersError('broken', 'A line in the sliced file is too long.');
      data = new Uint8Array(this.rest.length + (end < 0 ? bytes.length : end + 1));
      data.set(this.rest);
      data.set(end < 0 ? bytes : bytes.subarray(0, end + 1), this.rest.length);
      if (end < 0) { this.rest = data; return; }
      this.line(data, 0, data.length - 1);
      data = bytes;
      from = end + 1;
    }
    for (let end = data.indexOf(10, from); end >= 0; end = data.indexOf(10, from)) {
      this.line(data, from, end);
      from = end + 1;
    }
    if (data.length - from > LONGEST) throw new LayersError('broken', 'A line in the sliced file is too long.');
    this.rest = data.slice(from);
  }

  private line(b: Uint8Array, from: number, to: number): void {
    if (to > from && b[to - 1] === 13) to--;
    if (to <= from) return;
    switch (b[from]) {
      case 59: this.comment(b, from, to); break; // ;
      case 71: if (this.runs) this.move(b, from, to); break; // G
      case 84: if (this.runs) this.change(b, from, to); break; // T
      case 77: if (this.runs) this.machine(b, from, to); break; // M
      case 32: case 9: { // The filament a plate begins with: the printer's start code loads it, on a line that is set in.
        if (!this.runs) break;
        let i = from + 1;
        while (i < to && (b[i] === 32 || b[i] === 9)) i++;
        if (b[i] === 84) this.change(b, i, to);
        break;
      }
      default:
    }
  }

  private comment(b: Uint8Array, from: number, to: number): void {
    // Most comments say the width of a line.
    const t = this.text.decode(b.subarray(from, Math.min(to, from + LONGEST)));
    if (!this.runs) {
      if (t.startsWith('; EXECUTABLE_BLOCK_START')) {
        this.runs = true;
        // With only one filament on the plate no command names it, only this line: counted from 1.
        const only = /^\d+$/.exec(this.head.get('filament') ?? ''), f = only ? Number(only[0]) - 1 : 0;
        if (f > 0 && f < MOST_FILAMENTS) this.filament = f;
        return;
      }
      if (t.startsWith('; BambuStudio')) { this.head.set('made by', t.slice(2).trim()); return; }
      const m = /^; ([\w .[\]^]+?) ?[:=] (.*)$/.exec(t);
      if (m && KEPT.has(m[1]!) && !this.head.has(m[1]!)) this.head.set(m[1]!, m[2]!.trim());
      const whole = t.length < 1000 && /; total estimated time: (.*)$/.exec(t);
      if (whole) this.head.set('total estimated time', whole[1]!.trim());
      return;
    }
    if (this.ended) {
      // Only the printer's own code for the end comes after this. More layers would be missing in the picture.
      if (t.startsWith('; CHANGE_LAYER')) throw new LayersError('broken', 'The sliced file goes on after its end.');
      return;
    }
    if (t.startsWith('; LINE_WIDTH:')) this.width = this.small(t.slice(13));
    else if (t.startsWith('; FEATURE:')) {
      const name = t.slice(10).trim(), kind = KIND_OF[name];
      this.changing = name === 'Custom' || name === 'Flush';
      if (!kind && !this.changing && this.unknown.size < MOST_UNKNOWN) this.unknown.add(name.slice(0, 60));
      this.kind = LINE_KINDS.indexOf(kind ?? 'other');
    } else if (t.startsWith('; LAYER_HEIGHT:')) {
      this.height = this.small(t.slice(15));
      const l = this.found.at(-1);
      if (l && !l.height) l.height = this.height / 1000;
    } else if (t.startsWith('; Z_HEIGHT:')) {
      const l = this.found.at(-1), z = Number(t.slice(11));
      if (l && Math.abs(z) <= LARGEST) l.z = z;
    } else if (t.startsWith('; CHANGE_LAYER')) {
      if (this.found.length >= this.limits.layers) throw new LayersError('too-large', 'This print has too many layers to show.');
      this.found.push({ z: 0, height: 0, from: this.n, to: this.n, at: this.clock, e: new Float64Array(MOST_FILAMENTS), flushed: new Float64Array(MOST_FILAMENTS), changes: 0, order: [] });
    } else if (t.startsWith('; start printing object')) {
      this.marked = true;
      this.part = this.partFrom(t);
    } else if (t.startsWith('; stop printing object')) this.part = 0;
    else if (t.startsWith('; OBJECT_ID:')) { if (!this.marked) this.part = this.partFrom(t); }
    // What the tower takes first after a change comes without the name of the tower.
    else if (t.startsWith('; CP_TOOLCHANGE_WIPE')) { this.kind = TOWER; this.changing = false; }
    else if (t.startsWith('; FLUSH_START')) this.flushing = true;
    else if (t.startsWith('; FLUSH_END')) this.flushing = false;
    // A printer that flushes by itself (X2D): the file only notes how much.
    else if (t.startsWith('; VFLUSH_START')) this.itself = true;
    else if (t.startsWith('; VFLUSH_END')) this.itself = false;
    else if (this.itself && t.startsWith(';VG1 E')) {
      const e = Number(/^;VG1 E([\d.]+)/.exec(t)?.[1]), layer = this.found.at(-1);
      if (layer && e > 0 && e <= LARGEST) this.flush(layer, e);
    }
    else if (t.startsWith('; MACHINE_END_GCODE_START')) { this.ended = true; this.found.push({ z: 0, height: 0, from: this.n, to: this.n, at: this.clock, e: new Float64Array(MOST_FILAMENTS), flushed: new Float64Array(MOST_FILAMENTS), changes: 0, order: [] }); }
  }
  private flush(layer: { e: Float64Array; flushed: Float64Array }, e: number): void {
    layer.e[this.filament]! += e;
    layer.flushed[this.filament]! += e;
    if (this.last) this.last.mm += e;
  }
  /** In thousandths of a mm. */
  private small(t: string): number {
    const v = Number(t);
    return Number.isFinite(v) ? Math.min(65535, Math.max(0, Math.round(v * 1000))) : 0;
  }
  private partFrom(t: string): number {
    const id = Number(/: (\d+)/.exec(t)?.[1] ?? 0), had = this.parts.get(id);
    if (had !== undefined) return had;
    if (this.parts.size > 65535) return 0;
    this.parts.set(id, this.parts.size);
    return this.parts.size - 1;
  }

  private change(b: Uint8Array, from: number, to: number): void {
    let v = 0, i = from + 1;
    for (; i < to && b[i]! >= 48 && b[i]! <= 57; i++) v = v * 10 + b[i]! - 48;
    // Numbers above are not filaments: T1000 and T255 are for the printer itself.
    if (i === from + 1 || v >= MOST_FILAMENTS) return;
    if (v !== this.filament && this.found.length && !this.ended) {
      this.found.at(-1)!.changes++;
      const key = this.filament * MOST_FILAMENTS + v, had = this.pairs.get(key) ?? { count: 0, mm: 0 };
      had.count++;
      this.pairs.set(key, had);
      this.last = had;
    }
    if (v !== this.filament) this.changing = true;
    this.filament = v;
  }

  private machine(b: Uint8Array, from: number, to: number): void {
    // M73 P12 R68, M82, M83.
    if (b[from + 1] === 56 && (b[from + 2] === 50 || b[from + 2] === 51) && !(b[from + 3]! >= 48 && b[from + 3]! <= 57)) this.relativeE = b[from + 2] === 51;
    else if (b[from + 1] === 55 && b[from + 2] === 51 && b[from + 3] === 32) {
      const left = / R(\d+)/.exec(this.text.decode(b.subarray(from, to)))?.[1];
      // Only when less is left than before: the others say nothing new.
      if (left !== undefined && Number(left) < (this.said.at(-1)?.[1] ?? LONGEST_PRINT)) this.said.push([this.clock, Number(left)]);
    }
  }

  /** Reads the words of a command. Anything after a semicolon is a comment. */
  private words(b: Uint8Array, i: number, to: number): void {
    this.has = 0;
    while (i < to) {
      const c = b[i]!;
      if (c === 59) return;
      const k = c === 88 ? 0 : c === 89 ? 1 : c === 90 ? 2 : c === 69 ? 3 : c === 70 ? 4 : c === 73 ? 5 : c === 74 ? 6 : -1;
      i++;
      if (k < 0) continue;
      let sign = 1, v = 0, digits = 0;
      if (b[i] === 45) { sign = -1; i++; } else if (b[i] === 43) i++;
      for (; i < to && b[i]! >= 48 && b[i]! <= 57; i++, digits++) v = v * 10 + b[i]! - 48;
      if (b[i] === 46 && i < to) for (let f = 0.1, j = i + 1; ; j++, f /= 10, digits++) { if (j >= to || b[j]! < 48 || b[j]! > 57) { i = j; break; } v += (b[j]! - 48) * f; }
      if (!digits) continue;
      if (v > LARGEST) throw new LayersError('broken', 'There is a number in the sliced file that cannot be.');
      this.word[k] = sign * v;
      this.has |= 1 << k;
    }
  }

  private move(b: Uint8Array, from: number, to: number): void {
    let i = from + 1, g = 0;
    for (; i < to && b[i]! >= 48 && b[i]! <= 57; i++) g = g * 10 + b[i]! - 48;
    // G29.1 and the like are for the printer.
    if (b[i] === 46) return;
    // How E is meant is said by M82 and M83 alone.
    if (g === 90 || g === 91) { this.relative = g === 91; return; }
    if (g !== 0 && g !== 1 && g !== 2 && g !== 3 && g !== 92) return;
    this.words(b, i, to);
    const w = this.word, has = this.has;
    if (g === 92) {
      if (has & 1) this.x = w[0]!;
      if (has & 2) this.y = w[1]!;
      if (has & 4) this.z = w[2]!;
      if (has & 8) this.e = w[3]!;
      return;
    }
    if (has & 16) this.speed = w[4]! < 0.001 ? 0 : w[4]! / 60;
    const x = has & 1 ? w[0]! + (this.relative ? this.x : 0) : this.x, y = has & 2 ? w[1]! + (this.relative ? this.y : 0) : this.y, z = has & 4 ? w[2]! + (this.relative ? this.z : 0) : this.z;
    let e = 0;
    if (has & 8) {
      if (this.relativeE) e = w[3]!;
      else { e = w[3]! - this.e; this.e = w[3]!; }
    }
    const curve = g > 1, cx = has & 32 ? w[5]! : 0, cy = has & 64 ? w[6]! : 0, r = curve ? Math.hypot(cx, cy) : 0;
    let mm = Math.hypot(x - this.x, y - this.y), a = 0, turn = 0;
    if (r > 0) {
      a = Math.atan2(-cy, -cx);
      const c = Math.atan2(y - this.y - cy, x - this.x - cx);
      turn = g === 3 ? c - a : a - c;
      while (turn <= 1e-9) turn += 2 * Math.PI;
      mm = r * turn;
    }
    const took = this.speed > 0 ? Math.max(mm, Math.abs(z - this.z), mm || z !== this.z ? 0 : Math.abs(e)) / this.speed : 0;
    this.clock += took;
    const layer = this.found.at(-1);
    if (this.changing && this.last && layer && !this.ended) this.changeClock += took;
    if (e && layer && !this.ended && (!this.changing || this.flushing)) {
      if (this.flushing) this.flush(layer, e);
      else layer.e[this.filament]! += e;
    }
    if (this.seen && layer && !this.ended && !this.changing && mm > 0) this.seen({ layer: this.found.length - 1, kind: e > 0 ? this.kind : -1, part: this.part, x0: this.x, y0: this.y, x1: x, y1: y, mm, speed: this.speed });
    if (layer && !this.ended && e > 0 && mm > 0 && !this.changing) {
      const own = this.kind;
      if (this.pieces.length && !NOT_PIECE.has(own) && this.pieces.some((q) => inArea(q, this.x, this.y) && inArea(q, x, y))) this.kind = PIECE;
      this.drawn[this.filament * LINE_KINDS.length + this.kind]! += e;
      this.timed[this.kind]! += took;
      if (this.turns.at(-1) !== this.filament) this.turns.push(this.filament);
      if (layer.order.at(-1) !== this.filament && !layer.order.includes(this.filament)) layer.order.push(this.filament);
      if (r > 0) {
        const step = r > this.limits.curveMm ? 2 * Math.acos(1 - this.limits.curveMm / r) : Math.PI / 2, k = Math.max(1, Math.min(720, Math.ceil(turn / step)));
        let px = this.x, py = this.y;
        for (let j = 1; j <= k; j++) {
          const at = a + (g === 3 ? 1 : -1) * (turn * j) / k, qx = j === k ? x : this.x + cx + r * Math.cos(at), qy = j === k ? y : this.y + cy + r * Math.sin(at);
          this.add(px, py, qx, qy);
          px = qx;
          py = qy;
        }
      } else this.add(this.x, this.y, x, y);
      layer.to = this.n;
      this.kind = own;
    }
    this.x = x;
    this.y = y;
    this.z = z;
  }

  private add(x0: number, y0: number, x1: number, y1: number): void {
    const n = this.n++;
    if (n >= this.limits.lines) throw new LayersError('too-large', 'This print has too many lines to show.');
    if (n >= this.kindOf.length) {
      this.xy = longer(this.xy);
      this.kindOf = longer(this.kindOf);
      this.filamentOf = longer(this.filamentOf);
      this.partOf = longer(this.partOf);
      this.widthOf = longer(this.widthOf);
      this.heightOf = longer(this.heightOf);
    }
    this.xy[4 * n] = x0;
    this.xy[4 * n + 1] = y0;
    this.xy[4 * n + 2] = x1;
    this.xy[4 * n + 3] = y1;
    this.kindOf[n] = this.kind;
    this.filamentOf[n] = this.filament;
    this.partOf[n] = this.part;
    this.widthOf[n] = this.width;
    this.heightOf[n] = this.height;
  }

  end(): SlicedPlate {
    if (this.rest.length) this.line(this.rest, 0, this.rest.length);
    const { found, n } = this, last = this.ended ? found.length - 1 : found.length;
    if (!last || !n) throw new LayersError('not-sliced', 'There are no layers in this file.');
    const has = (...names: string[]): string => names.map((k) => this.head.get(k)).find((v) => v !== undefined) ?? '';
    const total = seconds(has('total estimated time')) || this.clock, time = this.times(total);
    const colours = has('filament_colour').split(';'), types = has('filament_type').split(';'), densities = numbers(has('filament_density')), wide = numbers(has('filament_diameter'));
    let count = Math.min(MOST_FILAMENTS, colours.length);
    for (let i = 0; i < n; i++) if (this.filamentOf[i]! >= count) count = this.filamentOf[i]! + 1;
    const heavy = (f: number) => within(densities[f] ?? densities[0], 0.01, 30, 1.24), perMm = Array.from({ length: count }, (_, f) => ((Math.PI * (within(wide[f] ?? wide[0], 0.5, 5, 1.75) / 2) ** 2) / 1000) * heavy(f));
    const gramsOf = (e: Float64Array): number[] => perMm.map((g, f) => Math.max(0, e[f]! * g));
    const layers = found.slice(0, last).map((l, k): SlicedLayer => ({ z: l.z, heightMm: l.height, from: l.from, to: l.to, seconds: Math.max(0, time(found[k + 1]?.at ?? this.clock) - time(l.at)), grams: gramsOf(l.e), flushedGrams: gramsOf(l.flushed).reduce((s, g) => s + g, 0), changes: l.changes, order: l.order }));
    const pairs = [...this.pairs], changes = pairs.reduce((s, [, p]) => s + p.count, 0), one = (name: string): number => within(numbers(has(name))[0], 0, 600, 0);
    // With two nozzles some changes only go over to the other one, whose filament is there already.
    const share = loadedShare(this.turns, numbers(has('filament_map'))), loading = share * (one('machine_load_filament_time') + one('machine_unload_filament_time')) + (1 - share) * one('machine_switch_extruder_time');
    // With a tool for each filament nothing is cut or loaded, whatever the profile says of that: the slicer does not count it either.
    const tools = has('handle_hotend_as_extruder').trim() === '1';
    const hex = (c: string | undefined): string => (/^#[0-9a-f]{6}/i.exec(c?.trim() ?? '')?.[0] ?? '#808080').toUpperCase();
    return {
      layers, count: n, xy: this.xy.slice(0, 4 * n), kind: this.kindOf.slice(0, n), filament: this.filamentOf.slice(0, n), part: this.partOf.slice(0, n), width: this.widthOf.slice(0, n), height: this.heightOf.slice(0, n),
      parts: [...this.parts.keys()], filaments: perMm.map((_, f) => ({ type: (types[f] ?? '').trim().slice(0, 40), colour: hex(colours[f]), gramsPerCm3: heavy(f), grams: layers.reduce((s, l) => s + l.grams[f]!, 0) })),
      kindGrams: LINE_KINDS.map((_, k) => perMm.reduce((g, one, f) => g + one * this.drawn[f * LINE_KINDS.length + k]!, 0)),
      flushes: pairs.map(([key, p]) => { const from = Math.floor(key / MOST_FILAMENTS), to = key % MOST_FILAMENTS; return { from, to, count: p.count, grams: (p.mm * (perMm[to] ?? 0)) / p.count }; }),
      changeSeconds: changes ? (tools ? toolChangeDefaults.seconds : loading + this.changeClock / changes) : 0, kindSeconds: [...this.timed],
      seconds: total, readySeconds: time(found[0]!.at), slicerGrams: numbers(has('total filament weight [g]')).reduce((s, v) => s + v, 0), slicerLayers: numbers(has('total layer number'))[0] ?? 0, unknown: [...this.unknown], madeBy: has('made by').slice(0, 60), set: this.settings(has, count),
    };
  }

  private settings(has: (name: string) => string, count: number): SlicedWith {
    const one = (name: string, least: number, most: number, usual: number): number => within(numbers(has(name))[0], least, most, usual), nozzle = one('nozzle_diameter', 0.1, 2, 0.4), cool = numbers(has('slow_down_layer_time')), slows = has('slow_down_for_layer_cooling').split(',');
    // Some files give the width of a line as a share of the nozzle.
    const wide = has('line_width'), lineMm = wide.includes('%') ? nozzle * one('line_width', 50, 300, 105) / 100 : one('line_width', 0.05, 5, nozzle * 1.05);
    return {
      lineMm, layerMm: one('layer_height', 0.02, 2, 0.2), supportGapMm: one('support_top_z_distance', 0, 2, 0.2), filled: one('sparse_infill_density', 0, 100, 15) / 100,
      coolSeconds: Array.from({ length: count }, (_, f) => ((slows[f] ?? slows[0])?.trim() === '0' ? 0 : within(cool[f] ?? cool[0], 0, 300, 0))),
    };
  }

  /** From our clock to the slicer's: through the moments at which it says that another minute has gone. */
  private times(total: number): (clock: number) => number {
    const at: [number, number][] = [[0, 0]];
    let left = Infinity;
    for (const [clock, r] of this.said) {
      if (r >= left) continue;
      const first = left === Infinity;
      left = r;
      const gone = total - r * 60, p = at.at(-1)!;
      if (!first && gone > p[1] && gone < total && clock > p[0]) at.push([clock, gone]);
    }
    if (this.clock > at.at(-1)![0]) at.push([this.clock, total]);
    let k = 1;
    return (clock) => {
      while (k > 1 && at[k - 1]![0] > clock) k--;
      while (k < at.length - 1 && at[k]![0] < clock) k++;
      const [a, s] = at[k - 1]!, [b, t] = at[k] ?? [a + 1, s];
      return s + (Math.min(b, Math.max(a, clock)) - a) / (b - a) * (t - s);
    };
  }
}

/** The whole file at once. */
export function readLayers(gcode: Uint8Array, limits: LayerLimits = LAYER_LIMITS, pieces: readonly PlateArea[] = []): SlicedPlate {
  const r = new LayerReader(limits, pieces);
  r.push(gcode);
  return r.end();
}
