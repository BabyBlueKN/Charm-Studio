/**
 * The settings of the Print page (W-65): one row each, at the value of the chosen profile until it is changed, with a way back beside it.
 * What a setting is, and the word the slicer has for it, is behind its "?". Which keys of the file each one writes: `ownChanges.ts`.
 */
import { useEffect, useId, useMemo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { create } from 'zustand';
import { figureStrengthDefaults, fillPlaceDefaults, ownPrintDefaults } from '@charm-studio/defaults';
import { fillLevel, ownChoices, ownLimits, settingsNow, type OwnChanges, type OwnKey, type PlanResult, type PrintPlan, type Settings, type SettingsNow } from '@charm-studio/printopt';
import { profileInWorker } from '../export/client';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Pick as Choose, Segments } from './parts';
import type { PlatePart } from './plates';
import './settings.css';

/** What the rows show and change. */
export interface SettingsHost {
  /** The values of the profile; null while they are not known. */
  base: SettingsNow | null;
  plan: PrintPlan | null;
  process: Settings;
  /** Those that this nozzle can print. */
  own: OwnChanges;
  /** With those that wait for another nozzle. */
  wanted: OwnChanges;
  disabled: boolean;
  /** Null takes a change back. `part`: for that part alone. */
  change: (part: string | null, key: OwnKey, value: string | null) => void;
  /** All of them at once. */
  setAll: (own: OwnChanges) => void;
}
/** How many settings differ from the profile, and those of one part. */
/** The turns of all parts are one change: an order. */
export const countOf = (o: OwnChanges): number => { const parts = Object.values(o.parts); return Object.keys(o.all).length + parts.reduce((n, v) => n + Object.keys(v).filter((k) => k !== 'print_turn').length, 0) + (parts.some((v) => v.print_turn) ? 1 : 0); };

/* ------------------------------------------------------------------ the profile's own values */

/** All values of a profile, by its name. The whole list of profiles is large, so it stays in the worker that writes the files. */
const useProfiles = create<Readonly<Record<string, Settings>>>(() => ({}));
const asked = new Set<string>();
/** `fixed`: parts that keep settings of their own; the same object as long as they are the same. */
export function useBase(planned: PlanResult | null, fixed?: ReadonlySet<string>): Known {
  const plan = planned?.ok ? planned.plan : null, name = plan?.process.name, values = useProfiles((s) => (name ? s[name] : undefined));
  useEffect(() => {
    if (!name || values || asked.has(name)) return;
    asked.add(name);
    void profileInWorker(name).then((v) => useProfiles.setState({ [name]: v }), () => void asked.delete(name));
  }, [name, values]);
  return useMemo(() => ({ plan, process: { ...plan?.process.settings, ...values }, base: plan && values ? settingsNow(plan, values, fixed) : null }), [plan, values, fixed]);
}
type Known = Pick<SettingsHost, 'base' | 'plan' | 'process'>;

/* ------------------------------------------------------------------ the words */

const slicer = (word: string): string => `In Bambu Studio: ${word}.`;
const PATTERNS: Readonly<Record<string, string>> = { grid: 'Grid', gyroid: 'Waves (gyroid)', cubic: 'Cubes', triangles: 'Triangles', honeycomb: 'Honeycomb', line: 'Lines', lightning: 'Nearly hollow, easy to crush (lightning)', concentric: 'Rings', 'zig-zag': 'Straight lines' };
const YES = { '0': 'No', '1': 'Yes' };
interface Words { label: string; help: string; slicer: string; unit?: string; names?: Readonly<Record<string, string>> }
export const WORDS: Readonly<Record<OwnKey, Words>> = {
  layer_height: { label: 'Layer height', help: 'Thin layers look smoother and take longer.', slicer: 'Layer height', unit: 'mm' },
  fine_layer_height: { label: 'Fine layers', help: 'The thin layers where the picture and the cutting edge are.', slicer: 'Height range Modifier', unit: 'mm' },
  wall_loops: { label: 'Walls', help: 'How many lines go around each layer. More make a part stronger.', slicer: 'Wall loops', unit: 'count' },
  top_shell_layers: { label: 'Solid on top', help: 'How many layers under a flat top are filled without gaps. With too few the filling shows through.', slicer: 'Top shell layers', unit: 'count' },
  bottom_shell_layers: { label: 'Solid below', help: 'How many layers at the bottom are filled without gaps.', slicer: 'Bottom shell layers', unit: 'count' },
  sparse_infill_density: { label: 'Filling', help: 'How much of the inside is plastic. 15 % is enough for most figures. Less makes them easy to crush, more takes longer.', slicer: 'Sparse infill density', unit: '%' },
  sparse_infill_pattern: { label: 'Pattern', help: 'How the inside is drawn. Waves and cubes hold in every direction. A filling of 100 % takes only straight lines or rings.', slicer: 'Sparse infill pattern', names: PATTERNS },
  brim_type: { label: 'Brim', help: 'One thin layer around the foot of a part that helps it stay on the plate. Pull it off after printing. Each part of a color gets its own brim or none. Only one with "Where needed" or ears beside others with a ring is printed apart from them.', slicer: 'Brim type', names: { auto_brim: 'Where needed', no_brim: 'None', outer_only: 'A ring around it', brim_ears: 'Ears placed by hand' } },
  brim_width: { label: 'Width of the ring', help: 'A wider ring holds better.', slicer: 'Brim width', unit: 'mm' },
  seam_position: { label: 'Seam', help: 'Each layer starts somewhere, and the starts leave a fine line. Here you say where.', slicer: 'Seam position', names: { aligned: 'In one line', back: 'At the back', nearest: 'At the nearest corner', random: 'Scattered' } },
  ironing_type: { label: 'Smooth the top', help: 'The hot nozzle goes over flat tops once more. They get even and shiny, and it takes longer.', slicer: 'Ironing Type', names: { 'no ironing': 'No', topmost: 'Only the very top', top: 'Every flat top' } },
  support_on_build_plate_only: { label: 'Stands on', help: 'Support that stands on the part itself leaves marks there.', slicer: 'On build plate only', names: { '0': 'Plate and parts', '1': 'Plate only' } },
  // No rows: an opened file brings them along.
  support_type: { label: 'Kind of support', help: 'Like a tree or straight up, by itself or only where it was painted.', slicer: 'Type', names: { 'normal(auto)': 'Straight', 'tree(auto)': 'Like a tree', 'normal(manual)': 'Straight, where painted', 'tree(manual)': 'Like a tree, where painted' } },
  support_style: { label: 'Style of support', help: 'How the support is built.', slicer: 'Style', names: { default: 'Standard', grid: 'Grid', snug: 'Close to the part', tree_slim: 'Thin tree', tree_strong: 'Strong tree', tree_hybrid: 'Tree and grid', tree_organic: 'Smooth tree' } },
  support_threshold_angle: { label: 'Slopes below', help: 'Slopes flatter than this get support. 0° lies flat, 90° stands upright.', slicer: 'Threshold angle', unit: 'deg' },
  support_top_z_distance: { label: 'Gap to the part', help: 'A wide gap comes off easily. A narrow one leaves a smoother underside and holds on harder.', slicer: 'Top Z distance', unit: 'mm' },
  support_interface_spacing: { label: 'Lines under the part', help: 'How close the last lines of support lie. Close lines leave a smoother face on the part and are harder to take off. Not yet proven by a print.', slicer: 'Top interface spacing', names: { '0.5': 'Apart', '0.2': 'Close', '0': 'Closed' } },
  support_interface_top_layers: { label: 'Dense layers', help: 'Close layers of support right under the part. More of them leave a smoother underside.', slicer: 'Top interface layers', unit: 'count' },
  enable_prime_tower: { label: 'Prime tower', help: 'A small tower that takes the first plastic after every change of color. Without it colors may smear into each other.', slicer: 'Prime tower', names: YES },
  flush_into_infill: { label: 'Rinse inside the parts', help: 'What is flushed at a change of color goes into the filling where it can, so less is thrown away. It may show through thin walls.', slicer: 'Flush into objects\' infill', names: YES },
  initial_layer_print_height: { label: 'First layer', help: 'How thick it is. A thicker first layer forgives a plate that is not quite level.', slicer: 'Initial layer height', unit: 'mm' },
  initial_layer_speed: { label: 'First layer speed', help: 'Slower helps the first layer to stick. The lines that fill it follow, a little faster.', slicer: 'the page Speed, Initial layer', unit: 'mm/s' },
  even_gloss: { label: 'Even gloss', help: 'The outside walls go at one slow speed, so that they shine the same all over. It shows most on silk and matt filament. Where a wall leans out far, or a layer is very small, the printer still slows down.', slicer: 'the page Speed, Outer wall', names: YES },
  reduce_crossing_wall: { label: 'Go around walls', help: 'When the nozzle moves without printing it goes around the outside walls where it can, not across them. That leaves fewer strings and marks, for a little more time.', slicer: 'the page Quality, Avoid crossing walls', names: YES },
  // No row: its button stands where the tip is named (LookAtThese.tsx).
  thin_post: { label: 'Thin post', help: 'A post beside this part, as tall as its tip.', slicer: 'the list of objects, inside its part', names: YES },
  follow_layers: { label: 'Variable layer height', help: 'Thin layers on gentle slopes that show, where steps are seen most, and thicker ones on steep walls. Parts of several colors keep even layers where a tower or a purge piece stands beside them.', slicer: 'the tool Variable layer height', names: { ...YES, '2': 'Automatic' } },
  free_edge: { label: 'Edges that fit', help: 'The first layer comes out a little wide. Where a hidden edge on the plate goes into a joint, it is set back a little.', slicer: 'the list of objects, a negative part inside its part', names: { '0': 'As drawn', '1': 'Set back' } },
  care_places: { label: 'Weak places', help: 'Thin places get more walls, as they break first. Where a part is slim it prints slower, as it sways there.', slicer: 'shapes named "walls" and "slower" inside the part', names: { '0': 'As the rest', '1': 'With care' } },
  follow_fine: { label: 'Finer or faster', help: 'How fine the layers are that follow the shape.', slicer: 'the tool Variable layer height', names: { '50': 'the middle' } },
  fine_from: { label: 'Fine layers from a height up', help: 'The upper part of a figure gets thin layers, such as the head. A chin may lean out further then before it needs support.', slicer: 'the tool Variable layer height', unit: 'mm', names: { none: 'none' } },
  fill_places: { label: 'Variable filling', help: 'Light, normal or strong, and denser where a part is weak.', slicer: 'shapes named "filling" inside the part', names: { even: 'Even', light: 'Light', normal: 'Normal', strong: 'Strong' } },
  fill_range: { label: 'Filling between two heights', help: 'Denser or lighter between two heights.', slicer: 'a shape named "filling" inside the part', names: { none: 'none' } },
  print_turn: { label: 'Print order', help: 'Which is printed first on a plate.', slicer: 'the list of objects, from the top', names: { none: 'lowest first, tallest last' } },
  own_cradle: { label: 'Our support', help: 'A smooth block below what hangs, with one empty layer between: the part lifts off it. Made by itself where a part needs it and Bambu Studio makes no support.', slicer: 'the list of objects, inside its part', names: { '0': 'None', '1': 'Smooth, lifts off', '2': 'Thin ribs', '3': 'Thin ribs', '5': 'Hollow, with small touches', '6': 'Smooth, on thin walls' } },
  tilt_foot: { label: 'Foot under a tilted figure', help: 'A wide foot below the face the figure stands on when it is upright. Without a tilt it is not made.', slicer: 'the list of objects, inside its part', names: YES },
  fin_hold: { label: 'Fins that hold it', help: 'Thin fins beside a part that is tall on little, joined to it by small tines. Bend them off after printing.', slicer: 'the list of objects, inside its part', names: { '0': 'No', auto: 'When it needs them', '1': 'Yes', '2': 'Yes, on the other side' } },
  joined_foot: { label: 'Joined foot', help: 'A thin sheet round all places where this part stands.', slicer: 'the list of objects, inside its part', names: YES },
  speed: { label: 'Speed', help: 'Slower or faster than the profile, for walls, filling and tops. The first layer, places in the air and the most a filament can flow stay as they are.', slicer: 'the page Speed', names: { [String(ownPrintDefaults.speed.slower)]: 'Slower', '1': 'Normal', [String(ownPrintDefaults.speed.faster)]: 'Faster' } },
};
/** A value as it is said beside the way back. */
export const valueWords = (key: OwnKey, v: string): string => { const { names, unit } = WORDS[key]; return names?.[v] ?? `${Number.parseFloat(v)}${unit === 'deg' ? '°' : unit === '%' ? ' %' : unit && unit !== 'count' ? ` ${unit}` : ''}`; };
const written = (key: OwnKey, v: number): string => `${v}${key === 'sparse_infill_density' ? '%' : ''}`;

/* ------------------------------------------------------------------ rows */

/** What a figure's parts print with by themselves, once the plates are known: a thin one has more walls than the rest. */
export function withThin(base: SettingsNow | null, parts: readonly Pick<PlatePart, 'id' | 'thin'>[], keyOf: (id: string) => string | undefined): SettingsNow | null {
  const all = base?.all.wall_loops;
  if (!base || !all) return base;
  return { ...base, parts: { ...base.parts, ...Object.fromEntries(parts.flatMap(({ id, thin }) => { const key = keyOf(id); return key === undefined || thin === undefined ? [] : [[key, { ...base.parts[key], wall_loops: String(Number(all) + (thin ? figureStrengthDefaults.thin.more : 0)) }]]; })) } };
}
/** The value of the profile, for all parts or as this part has it without a change of its own. Null: the parts differ. */
export const startOf = ({ base, own }: SettingsHost, key: OwnKey, part: string | null = null): string | null => {
  if (part === null) return base?.all[key] ?? null;
  const level = fillLevel(own.all);
  if (key === 'fill_places') return level ?? 'even';
  if (key === 'sparse_infill_density' && level) return written(key, fillPlaceDefaults.levels[level].base);
  // A height of its own keeps its layers even.
  if (key === 'follow_layers' && own.parts[part]?.layer_height) return '0';
  return own.all[key] ?? base?.parts[part]?.[key] ?? base?.all[key] ?? null;
};
const changedOf = ({ own }: SettingsHost, key: OwnKey, part: string | null): string | null => (part === null ? own.all : own.parts[part])?.[key] ?? null;
/** What is printed now. */
export const valueOf = (h: SettingsHost, key: OwnKey, part: string | null = null): string | null => {
  const mine = part === null ? undefined : h.own.parts[part];
  if (key === 'fill_places') return fillLevel(h.own.all, mine) ?? 'even';
  if (key === 'sparse_infill_density') {
    const level = fillLevel(h.own.all, mine);
    if (level) return written(key, fillPlaceDefaults.levels[level].base);
    if (mine?.fill_places === 'even' && !mine.sparse_infill_density) return h.base?.all[key] ?? null;
  }
  return changedOf(h, key, part) ?? startOf(h, key, part);
};

/** For someone at the keyboard: where to go on when the button that was pressed goes away with what it did. The first of these that is there. Nobody is taken out of a box they went to meanwhile: what they type would be lost. */
export const goOn = (...to: string[]): void => { const from = document.activeElement; requestAnimationFrame(() => { const now = document.activeElement; if (now && now !== from && now !== document.body) return; for (const s of to) { const el = document.querySelector<HTMLElement>(s); if (el) { el.focus({ preventScroll: true }); return; } } }); };
/** A press of Enter or the space bar, not of a mouse or finger. */
export const byKey = (e: { detail: number }): boolean => e.detail === 0;
const idOf = (k: OwnKey, part: string | null): string => `${part === null ? 'set' : 'part'}-${k}`;
/** One line, with the way back in the margin before it. */
export function Row({ h, k, part, start, children }: { h: SettingsHost; k: OwnKey; part: string | null; start: string | null; children: ReactNode }) {
  const changed = changedOf(h, k, part) !== null, to = start === null ? 'the profile' : valueWords(k, start), { label } = WORDS[k];
  return (
    <div className={`print-set-row${changed ? ' changed' : ''}`} data-testid={idOf(k, part)} data-changed={changed}>
      {children}
      {changed && <button type="button" className="print-set-back" disabled={h.disabled} aria-label={`${label}: back to ${to}`} title={`Back to ${to}`} data-testid={`${idOf(k, part)}-back`} onClick={(e) => { h.change(part, k, null); if (byKey(e)) goOn(...['input[data-testid$="-value"]', 'select', '[aria-checked="true"]'].map((s) => `[data-testid="${idOf(k, part)}"] ${s}`)); }}><RotateCcw aria-hidden /></button>}
    </div>
  );
}
interface RowOf { h: SettingsHost; k: OwnKey; part?: string | null }
const same = (a: string, b: string | null): boolean => b !== null && (a === b || Math.abs(Number.parseFloat(a) - Number.parseFloat(b)) < 1e-9);
/** A number with its slider. Its ends are those of the printer and the nozzle. */
export function NumberRow({ h, k, part = null, label }: RowOf & { label?: string }) {
  const w = WORDS[k], limits = h.plan && ownLimits(k, h.plan.machinePreset, h.process), start = startOf(h, k, part), now = valueOf(h, k, part), say = label ?? w.label;
  if (!limits) return null;
  if (now === null) {
    const first = Object.values(h.base?.parts ?? {}).flatMap((p) => p[k] ?? [])[0];
    return <Row h={h} k={k} part={part} start={start}><p className="print-set-mixed"><span>{say}</span><span>Different for each part{first && <> <button type="button" className="link-btn" disabled={h.disabled} aria-label={`${say}: one for all parts`} onClick={() => h.change(part, k, first)}>One for all</button></>}</span></p></Row>;
  }
  return (
    <Row h={h} k={k} part={part} start={start}>
      <NumberField label={say} description={`${w.help} ${slicer(w.slicer)}`} value={Number.parseFloat(now)} unit={w.unit ?? 'mm'} alwaysMm min={limits.min} max={limits.max} step={limits.step} integer={w.unit === 'count'} disabled={h.disabled} slider={[limits.min, limits.max]} testId={`${idOf(k, part)}-value`}
        onCommit={(v) => { const to = written(k, v), preset = (k === 'sparse_infill_density' && valueOf(h, 'fill_places', part) !== 'even') || /* Not known yet whether it is a thin one. */ (k === 'wall_loops' && part !== null && !h.base?.parts[part]); h.change(part, k, !preset && same(to, start) ? null : to); }} />
    </Row>
  );
}
const helpOf = (k: OwnKey): ReactNode => helpLines(WORDS[k].help, slicer(WORDS[k].slicer));
/** One of a list. `only`: those that count here. */
export function ChoiceRow({ h, k, part = null, only }: RowOf & { only?: readonly string[] }) {
  const w = WORDS[k], start = startOf(h, k, part), now = valueOf(h, k, part), all = (only ?? ownChoices(k) ?? []) as readonly string[], shown = [...new Set(only ? all : [...(start === null ? [] : [start]), ...(now === null ? [] : [now]), ...all])].sort((a, b) => all.indexOf(a) - all.indexOf(b));
  const value = now === null ? '' : only && !only.includes(now) ? only[0]! : now;
  return (
    <Row h={h} k={k} part={part} start={start}>
      <Choose label={w.label} help={helpOf(k)} value={value} options={[...(value === '' ? [{ id: '', name: 'Different for each part' }] : []), ...shown.map((id) => ({ id, name: w.names?.[id] ?? id }))]} disabled={h.disabled} testId={`${idOf(k, part)}-value`} onChoose={(v) => { if (v) h.change(part, k, v === start ? null : v); }} />
    </Row>
  );
}
/** On or off. `note`: a few words before the switch, such as what it takes. `off`: it cannot be on now, and the note says why. */
export function SwitchRow({ h, k, part = null, note, off = false }: RowOf & { note?: string | null; off?: boolean }) {
  const id = useId(), w = WORDS[k], start = startOf(h, k, part), now = valueOf(h, k, part), on = now === '1', mixed = !!h.base && now === null, say = note ?? (mixed ? 'Different for each part' : null);
  return (
    <Row h={h} k={k} part={part} start={start}>
      <div className="print-row">
        <span><label htmlFor={id}>{w.label}</label><HelpMark what={w.label}>{helpOf(k)}</HelpMark></span>
        {say && <span className="print-set-note" id={`${id}-note`} data-testid={`${idOf(k, part)}-note`}>{say}</span>}
        <input id={id} type="checkbox" ref={(el) => { if (el) el.indeterminate = mixed && !off; }} checked={on && !off} disabled={h.disabled || off} {...(say && { 'aria-describedby': `${id}-note` })} data-testid={`${idOf(k, part)}-value`} onChange={(e) => { const to = e.target.checked ? '1' : '0'; h.change(part, k, to === start ? null : to); }} />
      </div>
    </Row>
  );
}
/** Slower, normal or faster than the profile. */
export function SpeedRow({ h }: { h: SettingsHost }) {
  const w = WORDS.speed, now = valueOf(h, 'speed') ?? '1', { slower, faster } = ownPrintDefaults.speed;
  return (
    <Row h={h} k="speed" part={null} start="1">
      <div className="print-row">
        <span><span>{w.label}</span><HelpMark what={w.label}>{helpOf('speed')}</HelpMark></span>
        <Segments label={w.label} value={now} options={[String(slower), '1', String(faster)].map((id) => ({ id, name: w.names![id]! }))} disabled={h.disabled} testId="set-speed-value" onChoose={(v) => h.change(null, 'speed', v === '1' ? null : v)} />
      </div>
    </Row>
  );
}
