/**
 * What a Bambu Lab printer says about itself, in the few words the Print page needs (W-85, docs/design/PRINTER_LINK.md). Read on the
 * owner's computer (tools/printers.ts); the page gets only the result. The field names are not documented by Bambu: they are known from
 * open projects that read the same messages, so whatever is missing or strange is left out and never guessed.
 */
export type Phase = 'idle' | 'preparing' | 'printing' | 'paused' | 'finished' | 'failed';
export interface PrinterStatus {
  phase: Phase | null;
  /** 0 to 100; null: not said. */
  percent: number | null;
  minutesLeft: number | null;
  layer: number | null;
  layers: number | null;
  /** What is printed, as the printer calls it. */
  job: string;
  /** The printer shows a fault or a warning on its own screen. */
  fault: boolean;
  /** Its number as the printer shows it, such as 0300-400C. */
  faultCode?: string;
}
export interface Roll {
  /** The AMS, counted from 1, and its slot, counted from 1. Null: the roll outside. */
  ams: number | null;
  slot: number;
  /** An AMS for a single roll (AMS HT). */
  single?: true;
  filled: boolean;
  /** Such as "PLA"; empty: a roll is there, but the printer does not know which. */
  type: string;
  /** Such as "PLA Matte", which only rolls of Bambu Lab with a chip say. */
  line: string;
  /** Bambu's number of the filament, such as GFA01. */
  code: string;
  hex: string | null;
  /** What is left, percent; null: not known. */
  left: number | null;
  /** What a full one holds, grams, when the printer says so. */
  full?: number;
}
/** Degrees Celsius. `to`: where it is heating to; null: it is not heated, or that is not said. */
export interface Heat { now: number; to: number | null }
/** Only what the printer says. `nozzles`: one, or the left and the right one. */
export interface Temps { nozzles: Heat[]; bed: Heat | null; chamber: Heat | null }
export interface PrinterNow { status: PrinterStatus; rolls: Roll[]; temps: Temps }

type Plain = Record<string, unknown>;
const plain = (x: unknown): x is Plain => typeof x === 'object' && x !== null && !Array.isArray(x);
/** Numbers come as numbers or as text. */
const num = (x: unknown, least: number, most: number): number | null => { const n = typeof x === 'number' ? x : typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : NaN; return n >= least && n <= most ? n : null; };
// eslint-disable-next-line no-control-regex
const text = (x: unknown, most: number): string => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, most) : '');

/** Only these are kept of a report, so that a printer cannot fill the memory. */
const KEPT = ['gcode_state', 'mc_percent', 'mc_remaining_time', 'layer_num', 'total_layer_num', 'subtask_name', 'print_error', 'hms', 'nozzle_temper', 'nozzle_target_temper', 'bed_temper', 'bed_target_temper'] as const;
const MOST_UNITS = 16, MOST_SLOTS = 8, MOST_MINUTES = 60 * 24 * 60;
type Tray = Plain;
/** What is known so far. Some printers (A1) say everything once and then only what changes. */
export class Reports {
  private readonly now: Plain = {};
  private readonly units = new Map<number, Map<number, Tray>>();
  private readonly outside = new Map<number, Tray>();
  private exist: bigint | null = null;
  /** What printers with newer firmware say of their heat, two numbers in one: the left nozzle is 1, the right one 0. */
  private readonly packed: { nozzles: Map<number, number>; bed: number | null; chamber: number | null } = { nozzles: new Map(), bed: null, chamber: null };

  /** Takes one message. True: it says how the printer is, in a word or a number that is known. An empty one, or one with only strange things in it, does not. */
  take(message: unknown): boolean {
    const p = plain(message) ? message.print : null;
    if (!plain(p) || (p.command !== undefined && p.command !== 'push_status')) return false;
    for (const k of KEPT) if (p[k] !== undefined) this.now[k] = k === 'hms' ? Array.isArray(p[k]) && p[k].length > 0 && (hmsCode(p[k][0]) || true) : p[k];
    if (plain(p.device)) {
      const { extruder, bed, ctc } = p.device, of = (x: unknown): number | null => (plain(x) ? num(x.temp, 0, 2 ** 32 - 1) : null);
      this.packed.bed = of(plain(bed) ? bed.info : null) ?? this.packed.bed;
      this.packed.chamber = of(plain(ctc) ? ctc.info : null) ?? this.packed.chamber;
      for (const e of plain(extruder) && Array.isArray(extruder.info) ? extruder.info : []) { const id = plain(e) ? num(e.id, 0, 1) : null, t = of(e); if (id !== null && t !== null) this.packed.nozzles.set(id, t); }
    }
    if (plain(p.ams)) {
      for (const u of Array.isArray(p.ams.ams) ? p.ams.ams : []) {
        const id = plain(u) ? num(u.id, 0, 255) : null;
        if (id === null || !plain(u) || (!this.units.has(id) && this.units.size >= MOST_UNITS)) continue;
        const unit = this.units.get(id) ?? new Map<number, Tray>();
        this.units.set(id, unit);
        for (const t of Array.isArray(u.tray) ? u.tray : []) put(unit, t, MOST_SLOTS - 1);
      }
      if (typeof p.ams.tray_exist_bits === 'string' && /^[0-9a-f]{1,32}$/i.test(p.ams.tray_exist_bits)) this.exist = BigInt(`0x${p.ams.tray_exist_bits}`);
      // An AMS that was taken off is no longer among those that are there.
      if (typeof p.ams.ams_exist_bits === 'string' && /^[0-9a-f]{1,32}$/i.test(p.ams.ams_exist_bits)) {
        const there = BigInt(`0x${p.ams.ams_exist_bits}`);
        for (const id of [...this.units.keys()]) if (id < 4 && !((there >> BigInt(id)) & 1n)) this.units.delete(id);
      }
    }
    // Two nozzles: a list; one: a single one.
    if (Array.isArray(p.vir_slot)) for (const t of p.vir_slot) put(this.outside, t, 255);
    else if (plain(p.vt_tray)) put(this.outside, { id: 254, ...p.vt_tray }, 255);
    return phaseOf(p.gcode_state) !== null || num(p.mc_percent, 0, 100) !== null || num(p.mc_remaining_time, 0, MOST_MINUTES) !== null || num(p.layer_num, 0, 1e6) !== null;
  }

  read(): PrinterNow {
    const n = this.now, rolls: Roll[] = [];
    [...this.units].sort(([a], [b]) => a - b).forEach(([id, trays], k) => {
      for (const [slot, t] of [...trays].sort(([a], [b]) => a - b)) {
        // The bits know of a roll that nobody named yet. They are counted in fours, for the usual AMS only.
        const bit = this.exist !== null && id < 4 && slot < 4 ? ((this.exist >> BigInt(id * 4 + slot)) & 1n) === 1n : null;
        rolls.push({ ams: k + 1, slot: slot + 1, ...(id >= 128 && { single: true as const }), ...rollOf(t, bit) });
      }
    });
    [...this.outside].sort(([a], [b]) => b - a).forEach(([, t], k) => { const r = rollOf(t, null); if (r.filled) rolls.push({ ams: null, slot: k + 1, ...r }); });
    const phase = phaseOf(n.gcode_state), busy = phase === 'printing' || phase === 'paused' || phase === 'preparing';
    return {
      status: {
        phase, percent: busy ? num(n.mc_percent, 0, 100) : null, minutesLeft: busy ? num(n.mc_remaining_time, 0, MOST_MINUTES) : null,
        layer: busy ? num(n.layer_num, 0, 1e6) : null, layers: busy ? num(n.total_layer_num, 1, 1e6) : null,
        job: phase && phase !== 'idle' ? text(n.subtask_name, 120) : '', ...faultOf(n.print_error, n.hms),
      },
      rolls,
      temps: {
        nozzles: this.packed.nozzles.size ? [...this.packed.nozzles].sort(([a], [b]) => b - a).flatMap(([, t]) => unpack(t, MOST_HOT.nozzle) ?? []) : [heat(n.nozzle_temper, n.nozzle_target_temper, MOST_HOT.nozzle) ?? []].flat(),
        bed: this.packed.bed !== null ? unpack(this.packed.bed, MOST_HOT.bed) : heat(n.bed_temper, n.bed_target_temper, MOST_HOT.bed), chamber: this.packed.chamber !== null ? unpack(this.packed.chamber, MOST_HOT.chamber) : null,
      },
    };
  }
}
/** More than these is no temperature of a printer. */
const MOST_HOT = { nozzle: 400, bed: 150, chamber: 100 } as const;
function heat(now: unknown, to: unknown, most: number): Heat | null { const n = num(now, 0, most), t = num(to, 1, most); return n === null ? null : { now: Math.round(n), to: t === null ? null : Math.round(t) }; }
/** The lower half is what it is, the upper half what it is to be. */
const unpack = (t: number, most: number): Heat | null => heat(t % 0x10000, Math.floor(t / 0x10000), most);

const PHASES: Readonly<Record<string, Phase>> = { IDLE: 'idle', PREPARE: 'preparing', SLICING: 'preparing', RUNNING: 'printing', PAUSE: 'paused', FINISH: 'finished', FAILED: 'failed' };
const phaseOf = (x: unknown): Phase | null => PHASES[text(x, 20).toUpperCase()] ?? null;
const groups = (n: number): string => n.toString(16).toUpperCase().padStart(8, '0').replace(/(.{4})/, '$1-');
/** One entry of its list of warnings: two numbers, which its screen shows as one. */
const hmsCode = (x: unknown): string => { const a = plain(x) ? num(x.attr, 1, 2 ** 32 - 1) : null, b = plain(x) ? num(x.code, 1, 2 ** 32 - 1) : null; return a !== null && b !== null ? `${groups(a)}-${groups(b)}` : ''; };
function faultOf(error: unknown, hms: unknown): Pick<PrinterStatus, 'fault' | 'faultCode'> {
  const n = num(error, 1, 2 ** 53), code = n !== null && n < 2 ** 32 ? groups(n) : typeof hms === 'string' ? hms : '';
  return { fault: n !== null || !!hms, ...(code && { faultCode: code }) };
}
const FIELDS = ['tray_type', 'tray_sub_brands', 'tray_info_idx', 'tray_color', 'remain', 'tray_weight'] as const;
function put(into: Map<number, Tray>, t: unknown, most: number): void {
  const id = plain(t) ? num(t.id, 0, most) : null;
  if (id === null || !plain(t)) return;
  const said = FIELDS.filter((f) => t[f] !== undefined);
  // Only its number, perhaps with a state: it is empty now.
  into.set(id, said.length ? { ...into.get(id), ...Object.fromEntries(said.map((f) => [f, t[f]])) } : {});
}
function rollOf(t: Tray, there: boolean | null): Pick<Roll, 'filled' | 'type' | 'line' | 'code' | 'hex' | 'left' | 'full'> {
  const type = text(t.tray_type, 24), filled = there ?? type !== '', colour = /^([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(text(t.tray_color, 8));
  if (!filled) return { filled, type: '', line: '', code: '', hex: null, left: null };
  const left = num(t.remain, 0, 100), full = num(t.tray_weight, 100, 10_000), line = text(t.tray_sub_brands, 40);
  // Without a chip nothing is known of what is left, and the printer says 0.
  return { filled, type, line, code: text(t.tray_info_idx, 16), hex: type && colour && colour[2] !== '00' ? `#${colour[1]!.toLowerCase()}` : null, left: line && left ? left : null, ...(line && full && { full }) };
}
