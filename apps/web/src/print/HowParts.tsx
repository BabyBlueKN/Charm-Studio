/**
 * How each part prints (W-83 c), right at the part: for all parts, or for the one that was clicked on the plate, how its layers change with its shape and where its filling is denser, shown in colors on
 * the part, and what that takes before and after; and which is printed first. What it writes: `ownChanges.ts`; what the file gets: `figure.ts`.
 */
import { GripHorizontal } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { evenProfile, finestOf, layersFor, rulesAt, thickAt, thinAbove, turnClashes, type TurnClash, type UnderSaid } from '@charm-studio/bambu3mf';
import { fillPlaceDefaults, fineFromDefaults, fitEdgeDefaults, shapeLayerAuto, shapeLayerDefaults, shapeLayerEnds } from '@charm-studio/defaults';
import { fillRange, fineFrom, HOW_KEYS, withoutKeys, type OwnValues } from '@charm-studio/printopt';
import type { PartShape } from '@charm-studio/render';
import type { PrintCost } from '../export/shownPart';
import { listed } from '../split/goals';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { css, fullAt, layerColors, rampAt, rampCss, sameEverywhere } from './bands';
import { changeNote, costNote, SAME, type layerTimes } from './costs';
import { fineMm, fineStart } from './fineStart';
import type { Over } from './laidNow';
import { Group, Pick, Segments } from './parts';
import type { PlatePart, PlatesShown, PrintPlate } from './plates';
import { NumberRow, Row, startOf, valueOf, type SettingsHost } from './SettingRows';
import { Tap } from '../ui/Tap';

/** What became of the hidden edges on the plate. */
export function fitWords(parts: readonly { name: string; mm: number; leftMm: number }[]): string {
  const least = fitEdgeDefaults.leastMm, back = parts.filter((p) => p.mm - p.leftMm >= least).map((p) => p.name), left = parts.filter((p) => p.leftMm >= least).map((p) => p.name);
  return [back.length ? `Set back a little in the first layer: ${listed(back)}.` : left.length ? '' : 'No hidden edge on the plate is in the way.', left.length ? `As drawn where too little would stand on the plate: ${listed(left)}. Trim the edge there by hand if it jams.` : ''].filter(Boolean).join(' ');
}

/** What weak places get, and why. A part alone needs no name. */
export function careWords(parts: readonly { name: string; thin: number; walls: number; slimFromMm: number | null }[]): string {
  const thin = parts.filter((p) => p.thin), slim = parts.filter((p) => p.slimFromMm !== null), one = parts.length === 1, from = (p: (typeof parts)[number]): string => `${Math.round(p.slimFromMm!)} mm up`;
  return [
    thin.length ? `${Math.max(...thin.map((p) => p.walls))} walls in thin places${one ? '' : ` of ${listed(thin.map((p) => p.name))}`}, as they break first.` : '',
    slim.length ? one ? `Slower from ${from(slim[0]!)}, as it sways there.` : `Slower where a part is slim and sways: ${listed(slim.map((p) => `${p.name} from ${from(p)}`))}.` : '',
  ].filter(Boolean).join(' ') || (one ? 'It has no weak place.' : 'No part has a weak place.');
}

const NO_RAMPS = { colors: 'it has several colors', support: 'our support, fins or foot stand there; switch that off first', large: 'it is too large' } as const;
/** What smooth undersides did, and where not. A part alone needs no name. */
export function underWords(parts: readonly ({ name: string } & UnderSaid)[]): string {
  const one = parts.length === 1, places = parts.reduce((n, p) => n + p.places, 0), left = parts.reduce((n, p) => n + p.left, 0), not = parts.filter((p) => p.not), count = (n: number): string => `${n} ${n === 1 ? 'place' : 'places'}`;
  return [
    places ? `Small ramps at ${count(places)}, the longest ${Math.max(...parts.map((p) => p.longestMm)).toFixed(1)} mm.` : not.length < parts.length ? 'Nothing needs a ramp.' : '',
    left ? `${count(left)} stay as drawn, as nothing is near enough to hold a ramp.`.replace(/^1 place stay /, '1 place stays ') : '',
    not.length ? one ? `No ramps, as ${NO_RAMPS[not[0]!.not!]}.` : `No ramps on ${not.map((p) => `${p.name} (${NO_RAMPS[p.not!]})`).join(', ')}.` : '',
  ].filter(Boolean).join(' ');
}

export type HowView = 'colors' | 'layers' | 'filling';
/** What the plate shows, for `PrintPage`. */
export interface HowShown { plate: (p: PrintPlate) => PrintPlate; legend: ReactNode; /** The chosen part, by its id on the plates. */ picked: string | null; onPart: (id: string | null) => void; /** The turn of each object, over it. */ tags: (p: PrintPlate) => { at: [number, number, number]; text: string; wrong?: boolean }[] }
/** Whether anything here was changed: only then there is a before and an after. */
export const howChanged = ({ all, parts }: SettingsHost['own']): boolean => [all, ...Object.values(parts)].some((v) => HOW_KEYS.some((k) => v[k] !== undefined));

/** Read once for each shape: this is asked for again at every step of a slider, and a figure has many hundred thousand triangles. */
const sizes = new WeakMap<PartShape, { low: number; high: number; middle: [number, number] }>();
function sizeOf({ shape }: PlatePart): { low: number; high: number; middle: [number, number] } {
  const had = sizes.get(shape);
  if (had) return had;
  const p = shape.positions, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const v = p[i]!, a = i % 3; if (v < lo[a]!) lo[a] = v; if (v > hi[a]!) hi[a] = v; }
  const size = { low: lo[2]!, high: hi[2]! - lo[2]!, middle: [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2] as [number, number] };
  sizes.set(shape, size);
  return size;
}
interface PlateOrder { key: string; name: string; /** The objects by their places in the order of the plates. */ now: number[]; list: { id: string; high: number; parts: PlatePart[]; keys: string[] }[]; clashes: TurnClash[]; /** It was chosen, not the usual one. */ chosen: boolean }

/** `keyOf`: the key of a part, by its id on the plates. */
export function useHow({ h, shown, keyOf, orderKey = keyOf, single, apart, choice }: { /** The page keeps which part is chosen, such as in its list. */ choice?: readonly [string | null, (id: string | null) => void]; /** The only part that prints: what is chosen is for it, and a click on it changes nothing about that, unless it has settings of its own. */ single: string | null; /** The parts are shared over two printers and not shown here. */ apart: boolean; h: SettingsHost; shown: PlatesShown | null; orderKey?: (id: string, plate: PrintPlate) => string | undefined; keyOf: (id: string) => string | undefined }) {
  const [mine, setMine] = useState<string | null>(null), [part, setPart] = choice ?? [mine, setMine], [view, setView] = useState<HowView>('colors'), [drag, setDrag] = useState<number | null>(null), [range, setRange] = useState<string | null>(null), [above, setAbove] = useState<number | null>(null), [move, setMove] = useState<{ plate: string; order: number[] } | null>(null), [turning, setTurning] = useState(false);
  /** One part prints and has nothing of its own: what is chosen is for it, and there is nothing to choose between. */
  const alone = single !== null && part !== single && !HOW_KEYS.some((k) => k !== 'fill_range' && h.own.parts[single]?.[k] !== undefined) && !h.own.parts[single]?.sparse_infill_density && !h.own.parts[single]?.layer_height;
  const plates = shown?.plates, all = useMemo(() => plates?.flatMap((p) => p.parts) ?? [], [plates]), picked = part === null ? null : all.find((p) => keyOf(p.id) === part)?.id ?? null;
  // What was dragged counts until the plates are laid out with it.
  useEffect(() => { setDrag(null); setRange(null); setAbove(null); setMove(null); }, [shown]);
  /** The even layers of a part, which may have a height of its own. */
  const evenOf = (id: string): number => Number(valueOf(h, 'layer_height', keyOf(id) ?? null) ?? 0);
  const even = Number(valueOf(h, 'layer_height') ?? 0), first = Number(valueOf(h, 'initial_layer_print_height') ?? even), ends = h.plan?.machinePreset.layerHeightMm;
  const id = picked ?? (all.length === 1 ? all[0]!.id : null), seen: HowView = view === 'filling' || (view === 'layers' && even > 0 && ends) ? view : 'colors';
  /** The other parts of its object: one color is one object, with one set of layers. */
  const withIt = (id: string): string[] => plates?.flatMap((p) => p.objects ?? []).find((o) => o.ids.includes(id))?.ids ?? [id];
  const own = (id: string) => { const mine = h.own.parts[keyOf(id) ?? ''] ?? {}; const mode = mine.follow_layers ?? h.own.all.follow_layers; return { follows: mode === '1' || mode === '2', auto: mode === '2', fine: Number(drag !== null && (part === null ? mine.follow_fine === undefined : keyOf(id) === part) ? drag : mine.follow_fine ?? h.own.all.follow_fine ?? shapeLayerEnds.usual) }; };
  /** While the slider is dragged, from how the parts slope, which the worker has found out: nothing here goes through their triangles. */
  const layersOf = (p: PlatePart): string | null => {
    if ((drag === null && above === null) || !p.layers || !h.plan) return p.layers ?? null;
    const { nozzleMm, layerHeightMm } = h.plan.machinePreset, lists: string[] = [];
    for (const id of withIt(p.id)) {
      const q = all.find((o) => o.id === id), { follows, auto, fine } = own(id);
      if (!q) continue;
      // Not laid out with it yet: what was last known.
      if (follows && !q.slopes) return p.layers;
      const list = follows ? layersFor(q.slopes!, first, nozzleMm, layerHeightMm, auto ? shapeLayerAuto : rulesAt(fine, shapeLayerDefaults, shapeLayerEnds)).profile : evenProfile(first, evenOf(id), sizeOf(q).high), key = keyOf(id), from = above !== null && key === (part ?? single) ? above : fineFrom(h.own.parts[key ?? '']?.fine_from);
      lists.push(from === null ? list : thinAbove(list, from, fineMm(nozzleMm, layerHeightMm.min)));
    }
    return finestOf(lists);
  };
  /** Its places from the last one on, since that one counts, and how full it is elsewhere. */
  const fullOf = (p: PlatePart) => {
    const now = id === p.id ? fillRange(range ?? undefined) : null, low = now ? sizeOf(p).low : 0, own = now ? [{ lo: [-Infinity, -Infinity, low + now.from] as const, hi: [Infinity, Infinity, low + now.to] as const, percent: now.percent }] : [];
    return { places: [...own, ...(p.dense ?? []).filter((d) => !now || !d.own).reverse()], full: p.full ?? Number.parseFloat(valueOf(h, 'sparse_infill_density', keyOf(p.id) ?? null) ?? '15') };
  };
  const paint = (p: PlatePart): PlatePart => {
    if (seen === 'filling') {
      const { places, full } = fullOf(p), rest = fullAt(full);
      return { ...p, places: { boxes: places.map((d) => ({ lo: d.lo, hi: d.hi, colour: fullAt(d.percent) })), rest }, tint: css(rest) };
    }
    const list = layersOf(p)?.split(';').map(Number), { low, high } = sizeOf(p);
    return { ...p, places: layerColors((z) => (list ? thickAt(list, z) : evenOf(p.id)), high, low, ends!) };
  };
  const legend = (all: readonly PlatePart[]): ReactNode => { const list = [...new Set(all.flatMap((p) => { const { places, full } = fullOf(p); return [full, ...places.map((d) => d.percent)]; }))].sort((a, b) => a - b); return <p className="how-legend" data-testid="how-legend"><span>Filling</span>{list.map((v) => <span key={v}><i data-one style={{ background: css(fullAt(v)) }} aria-hidden /> {v} %</span>)}</p>; };
  /** A scale where layers differ; where all are alike, only how thick they are. With a part chosen, that is said of it. */
  const layerLegend = (): ReactNode => {
    const same = (list: readonly PlatePart[]): number | null => sameEverywhere(list.map((p) => layersOf(p)?.split(';').map(Number) ?? [0, evenOf(p.id)]), first), every = same(all), mine = all.find((p) => p.id === picked), its = mine && every === null ? same([mine]) : null, two = (v: number): string => String(Number(v.toFixed(2)));
    if (every !== null) return <p className="how-legend" data-testid="how-legend"><span><i data-one style={{ background: css(rampAt((every - ends!.min) / (ends!.max - ends!.min))) }} aria-hidden /> Same everywhere, {two(every)} mm</span></p>;
    return <p className="how-legend" data-testid="how-legend"><span>Thin, {ends!.min} mm</span><i style={{ background: rampCss }} aria-hidden /><span>Thick, {ends!.max} mm</span>{its !== null && <span>{mine!.name}: same everywhere, {two(its)} mm</span>}</p>;
  };
  const look: HowShown = {
    tags: () => [], picked, onPart: (id) => { if (!alone) setPart(id === null ? null : keyOf(id) ?? null); },
    plate: (p) => (seen === 'colors' ? p : { ...p, parts: p.parts.map(paint) }),
    legend: seen === 'colors' ? null : seen === 'filling' ? legend(all) : layerLegend(),
  };
    /** The plates whose objects are printed one after another, in the order that is dragged now, with what it would run into. */
  const orders = (plates ?? []).flatMap((p): PlateOrder[] => {
    const room = p.size?.room ?? shown?.room;
    if (!room || (p.objects?.length ?? 0) < 2 || p.objects!.some((o) => o.together)) return [];
    const now = move?.plate === p.key ? move.order : p.objects!.map((_, i) => i), list = now.map((i) => p.objects![i]!), of = list.map((o) => o.ids.flatMap((id) => p.parts.find((q) => q.id === id) ?? []));
    return [{ key: p.key, name: p.name, now, clashes: turnClashes(list, room), list: list.map((o, i) => ({ id: o.ids[0]!, high: o.high, parts: of[i]!, keys: o.ids.flatMap((id) => orderKey(id, p) ?? []) })), chosen: p.parts.some((q) => h.own.parts[orderKey(q.id, p) ?? '']?.print_turn !== undefined) }];
  });
  look.tags = (p) => {
    const o = orders.find((q) => q.key === p.key);
    if (!o || (!turning && !o.clashes.length)) return [];
    return o.list.map((one, i) => { const top = one.parts.reduce((a, b) => (sizeOf(b).high > sizeOf(a).high ? b : a)), m = sizeOf(top).middle; return { at: [m[0] + top.at[0], m[1] + top.at[1], sizeOf(top).high + 2] as [number, number, number], text: String(i + 1), ...(o.clashes.some((c) => c.first === i) && { wrong: true }) }; });
  };
  const others = picked === null ? [] : withIt(picked).filter((id) => id !== picked).flatMap((id) => all.find((p) => p.id === id)?.name ?? []);
  const one = all.find((p) => p.id === id);
  /** Whether anything of these parts goes into another, and what became of their edges there. */
  const joints = useMemo(() => all.some((p) => p.hidden?.includes(1)), [all]), fitted = all.filter((p) => p.fit && (id === null || p.id === id)), cared = all.filter((p) => p.care && (id === null || p.id === id)), under = all.filter((p) => p.under && (id === null || p.id === id)), unders = under.length ? under.map((p) => ({ name: p.name, ...p.under! })) : null, cares = cared.length ? cared.map((p) => ({ name: p.name, ...p.care! })) : null, fits = fitted.length ? fitted.map((p) => ({ name: p.name, ...p.fit! })) : null;
  return { joints, fits, cares, unders, part, setPart, alone, apart, view: seen, setView, drag, setDrag, range, setRange, above, setAbove, one, look, others: one?.layers ? others : [], high: one ? sizeOf(one).high : 0, orders, together: !!plates?.some((p) => p.objects?.some((o) => o.together)), move, setMove, turning, setTurning };
}

/** A slider that shows its value while it is dragged, and is chosen when it is let go. */
function Slide({ label, end, value, min, max, step, words, spoken, disabled, testId, onDrag, onDone }: { label: string; end?: string; value: number; min: number; max: number; step: number; words: string; spoken?: string; disabled: boolean; testId: string; onDrag: (v: number) => void; onDone: () => void }) {
  const id = useId(), moved = useRef(false), done = (): void => { if (!moved.current) return; moved.current = false; onDone(); };
  return (
    <div className="how-fine">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-valuetext={spoken ?? words} data-testid={testId} onChange={(e) => { moved.current = true; onDrag(Number(e.target.value)); }} onPointerUp={done} onKeyUp={done} onBlur={done} />
      {end && <span aria-hidden>{end}</span>}<strong data-testid={`${testId}-words`}>{words}</strong>
    </div>
  );
}
/** From finer to faster. Its words are the thinnest and the thickest layer it may make. */
function FineRow({ h, part, drag, onDrag }: { h: SettingsHost; part: string | null; drag: number | null; onDrag: (v: number | null) => void }) {
  const k = 'follow_fine' as const, start = startOf(h, k, part), now = Number(valueOf(h, k, part) ?? shapeLayerEnds.usual), at = drag ?? now;
  if (!h.plan) return null;
  const { nozzleMm, layerHeightMm: e } = h.plan.machinePreset, r = rulesAt(at, shapeLayerDefaults, shapeLayerEnds), two = (v: number): string => String(Number(v.toFixed(2))), words = `${two(Math.max(e.min, r.thin * nozzleMm))} to ${two(Math.min(e.max, r.thick * nozzleMm))} mm`;
  return (
    <Row h={h} k={k} part={part} start={start}>
      <Slide label="Finer" end="Faster" value={at} min={0} max={100} step={shapeLayerEnds.step} words={words} spoken={`Layers of ${words}`} disabled={h.disabled} testId="how-fine" onDrag={onDrag} onDone={() => { if (at === now) return onDrag(null); h.change(part, k, String(at) === start ? null : String(at)); }} />
    </Row>
  );
}
/** From one height to another, as full as one likes. */
function OwnPlace({ h, part, high, drag, onDrag }: { h: SettingsHost; part: string; high: number; drag: string | null; onDrag: (v: string) => void }) {
  const D = fillPlaceDefaults.own, kept = h.own.parts[part]?.fill_range, now = fillRange(drag ?? kept), top = Math.floor(high / D.stepMm) * D.stepMm, on = (v: number): number => Math.round(v / D.stepMm) * D.stepMm, change = (v: string | null): void => h.change(part, 'fill_range', v);
  if (!now) return top < 3 * D.leastMm ? <p className="print-hint">This part is too low for that.</p> : <button type="button" className="btn how-place" disabled={h.disabled} data-testid="how-place-add" onClick={() => change(`${on(top / 3)}-${on((2 * top) / 3)}:${D.percent}%`)}>Choose the heights</button>;
  const to = (v: Partial<typeof now>): void => { const n = { ...now, ...v }, from = v.from === undefined ? n.from : Math.min(n.from, n.to - D.leastMm), end = Math.max(n.to, from + D.leastMm); onDrag(`${from}-${end}:${n.percent}%`); }, done = (): void => { if (drag !== null && drag !== kept) change(drag); }, more = { disabled: h.disabled, onDone: done };
  return (
    <>
      <Slide {...more} label="From" value={now.from} min={0} max={Math.max(D.leastMm, top - D.leastMm)} step={D.stepMm} words={`${now.from} mm`} testId="how-place-from" onDrag={(from) => to({ from })} />
      <Slide {...more} label="To" value={now.to} min={D.leastMm} max={Math.max(top, now.to)} step={D.stepMm} words={`${now.to} mm`} testId="how-place-to" onDrag={(end) => to({ to: end })} />
      <Slide {...more} label="Filling there" value={now.percent} min={0} max={100} step={5} words={`${now.percent} %`} testId="how-place-full" onDrag={(percent) => to({ percent })} />
      <p className="print-hint">Heights start at the bottom of the part. <button type="button" className="link-btn" disabled={h.disabled} data-testid="how-place-remove" onClick={() => change(null)}>Remove</button></p>
    </>
  );
}

/** Thin layers from one height up, such as from the neck of a figure. `piece`: the part as it lies on the plate. */
function FineFrom({ h, part, piece, high, drag, onDrag }: { h: SettingsHost; part: string; piece: PlatePart | undefined; high: number; drag: number | null; onDrag: (v: number) => void }) {
  const D = fineFromDefaults, kept = fineFrom(h.own.parts[part]?.fine_from), now = drag ?? kept, top = Math.floor((high - D.leastMm) / D.stepMm) * D.stepMm, usual = Number(valueOf(h, 'layer_height', part) ?? 0), { nozzleMm, layerHeightMm } = h.plan!.machinePreset, fine = fineMm(nozzleMm, layerHeightMm.min), change = (v: number | null): void => h.change(part, 'fine_from', v === null ? null : String(v));
  if (now === null) return usual <= fine + 1e-6 ? <p className="print-hint">All layers are {fine} mm thin already.</p> : top <= D.leastMm ? <p className="print-hint">This part is too low for that.</p>
    : <button type="button" className="btn how-place" disabled={h.disabled || !piece} data-testid="how-above-add" onClick={() => { const v = Math.min(top, fineStart({ ...piece!.shape, ...(piece!.hidden && { hidden: piece!.hidden }) }, usual, fine, nozzleMm)); onDrag(v); change(v); }}>Choose the height</button>;
  return (
    <>
      <Slide label="From" value={now} min={D.leastMm} max={Math.max(top, now)} step={D.stepMm} words={`${now} mm`} testId="how-above-from" disabled={h.disabled} onDrag={onDrag} onDone={() => { if (drag !== null && drag !== kept) change(drag); }} />
      <p className="print-hint" data-testid="how-above-words">Above it layers of {fine} mm: a chin may lean out further before it needs support. <button type="button" className="link-btn" disabled={h.disabled} data-testid="how-above-remove" onClick={() => change(null)}>Remove</button></p>
    </>
  );
}

const mm = (v: number): string => `${v < 10 ? v.toFixed(1) : Math.round(v)} mm`;
/** What is printed first on each plate: dragged by its handle, or moved with the arrow keys. */
function PrintTurns({ h, how, colorOf, together }: { /** Where nothing is printed after another: why, and how to change that. */ together: { words: string; inTurn?: () => void } | null; h: SettingsHost; how: ReturnType<typeof useHow>; colorOf: (hex: string) => string | null }) {
  const { orders, move, setMove, setTurning } = how, said = how.together ? { words: 'all together, so that they stay on fewer plates', inTurn: undefined } : together, rows = useRef(new Map<string, HTMLLIElement | null>());
  if (!orders.length) return said && (
    <div className="print-row how-together" data-testid="how-together"><span>Print order</span><span>{said.words}{said.inTurn && <> <button type="button" className="link-btn" disabled={h.disabled} data-testid="how-in-turn" onClick={said.inTurn}>One after another</button></>}</span></div>
  );
  const nameOf = ({ parts }: PlateOrder['list'][number]): string => (parts.length === 1 ? parts[0]!.name : `${colorOf(parts[0]?.tint ?? '') ?? 'One color'}, ${parts.length} parts`), tooHigh = orders.flatMap((o) => o.clashes.map((c) => ({ o, c, a: o.list[c.first]!, b: o.list[c.then]! })));
  const without = (plates: readonly PlateOrder[]): Record<string, OwnValues> => {
    const mine = new Set(plates.flatMap((o) => o.list.flatMap((q) => q.keys)));
    return Object.fromEntries(Object.entries(h.wanted.parts).map(([k, v]) => [k, mine.has(k) ? withoutKeys(v, ['print_turn']) : v] as const).filter(([, v]) => Object.keys(v).length));
  };
  const usual = (plates: readonly PlateOrder[]): void => {
    setMove(null);
    h.setAll({ ...h.wanted, parts: without(plates) });
  };
  const conflicts = orders.filter((o) => o.clashes.length && o.chosen);
  /** Kept as a turn for each part. */
  const keep = (o: PlateOrder, order: readonly number[]): void => {
    const list = order.map((i) => o.list[o.now.indexOf(i)]!);
    const parts = without([o]);
    list.forEach((q, i) => { for (const k of q.keys) parts[k] = { ...parts[k], print_turn: String(i + 1) }; });
    h.setAll({ ...h.wanted, parts });
  };
  const moved = (order: readonly number[], from: number, to: number): number[] => { const next = [...order]; next.splice(to, 0, ...next.splice(from, 1)); return next; };
  return (
    <>
      <details className="how-more" data-testid="how-order" onToggle={(e) => setTurning(e.currentTarget.open)}>
        <summary>Print order <small data-testid="how-order-now">{orders.some((o) => o.chosen) ? 'your own' : 'lowest first'}</small></summary>
        {orders.map((o) => (
          <div key={o.key}>
            {orders.length > 1 && <h4>{o.name}</h4>}
            <ol className="how-order" aria-label={`Print order of ${o.name}`} data-testid="how-order-list">
              {o.list.map((one, i) => {
                const at = `${o.key} ${one.id}`, name = nameOf(one), key = (e: KeyboardEvent): void => { const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : -1; if (to < 0 || to >= o.list.length) return; e.preventDefault(); const next = moved(o.now, i, to); setMove({ plate: o.key, order: next }); keep(o, next); };
                return (
                  <li key={at} ref={(el) => { rows.current.set(at, el); }} data-wrong={o.clashes.some((c) => c.first === i) || undefined}>
                    <b>{i + 1}</b><i style={{ background: one.parts[0]?.tint }} aria-hidden /><span>{name}</span><small>{mm(one.high)} high</small>
                    {o.list.every((q) => q.keys.length > 0) && <button type="button" className="how-grip" disabled={h.disabled} aria-label={`${name}, printed as number ${i + 1} of ${o.list.length}. Move it with the arrow keys up and down`} data-testid="how-grip" onKeyDown={key}
                      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setMove({ plate: o.key, order: o.now }); }}
                      onPointerMove={(e) => {
                        if (move?.plate !== o.key || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                        const to = o.list.findIndex((q) => { const r = rows.current.get(`${o.key} ${q.id}`)?.getBoundingClientRect(); return !!r && e.clientY >= r.top && e.clientY < r.bottom; });
                        if (to >= 0 && to !== i) setMove({ plate: o.key, order: moved(o.now, i, to) });
                      }}
                      onPointerUp={() => { if (move?.plate === o.key) keep(o, move.order); }} onPointerCancel={() => setMove(null)}><GripHorizontal aria-hidden /></button>}
                  </li>
                );
              })}
            </ol>
            {o.chosen && !o.clashes.length && o.list.some((q, i) => i > 0 && o.list[i - 1]!.high > q.high + 1e-6) && <button type="button" className="btn how-place" disabled={h.disabled} data-testid="how-order-usual" onClick={() => usual([o])}>Lowest first, tallest last</button>}
          </div>
        ))}
      </details>
      {tooHigh.length > 0 && <div className="how-wrong" role="alert" data-testid="how-wrong">
        {tooHigh.map(({ o, c, a, b }) => <p key={`${o.key} ${c.first}`}>{orders.length > 1 && `${o.name}: `}{nameOf(a)} is {mm(a.high)} high. {c.why === 'rod' ? 'The rod of the print head' : 'The top of the printer'} would hit it while {nameOf(b)} is printed.</p>)}
        {conflicts.length > 0 && <button type="button" className="btn how-place" disabled={h.disabled} data-testid="how-order-usual" onClick={() => usual(conflicts)}>Lowest first, tallest last</button>}
      </div>}
    </>
  );
}

const LAYERS = [{ id: '0', name: 'Even' }, { id: '1', name: 'Variable' }, { id: '2', name: 'Automatic' }] as const, CARES = [{ id: '0', name: 'As the rest' }, { id: '1', name: 'With care' }] as const, UNDERS = [{ id: '0', name: 'As drawn' }, { id: '1', name: 'Small ramps' }] as const, EDGES = [{ id: '0', name: 'As drawn' }, { id: '1', name: 'Set back' }] as const, FILLS = [{ id: 'even', name: 'Even' }, { id: 'on', name: 'Variable' }] as const, LEVELS = [{ id: 'light', name: 'Light' }, { id: 'normal', name: 'Normal' }, { id: 'strong', name: 'Strong' }] as const, VIEWS = [{ id: 'colors', name: 'Colors' }, { id: 'layers', name: 'Layers' }, { id: 'filling', name: 'Filling' }] as const satisfies readonly { id: HowView; name: string }[];
/** Layers that follow the shape at this place of the slider, for one part or for all. */
const withLayers = (own: SettingsHost['wanted'], part: string | null, place: number): SettingsHost['wanted'] => {
  const v = { follow_layers: '1', follow_fine: String(place) };
  return part === null ? { ...own, all: { ...own.all, ...v } } : { ...own, parts: { ...own.parts, [part]: { ...own.parts[part], ...v } } };
};
type Level = keyof typeof fillPlaceDefaults.levels;
interface RowsOf { h: SettingsHost; how: ReturnType<typeof useHow>; parts: readonly { id: string; name: string }[]; /** What variable layers take, before one chooses them. */ layers: ReturnType<typeof layerTimes>; whyEven: string | null; careBetter?: boolean; /** At the name of a part in a list, where there is little room: its layers and its filling only. */ brief?: boolean }
/** The layers and the filling of all parts, or of the one that is chosen. */
export function HowRows({ h, how, parts, layers, whyEven, careBetter = false, brief = false }: RowsOf) {
  const { part: chosen, apart, setView, drag, setDrag, range, setRange, above, setAbove, one, high, others } = how, part = parts.some((p) => p.id === chosen) ? chosen : null;
  if (!h.base || !h.plan) return null;
  const follow = valueOf(h, 'follow_layers', part) ?? '0', start = startOf(h, 'follow_layers', part), fills = valueOf(h, 'fill_places', part) ?? 'even', place = part ?? (parts.length === 1 ? parts[0]!.id : null), what = part === null ? 'all parts' : 'it';
  const fillStart = startOf(h, 'fill_places', part);
  const chooseFill = (v: string): void => {
    const mine = part === null ? h.own.all : h.own.parts[part];
    if (v === fillStart && mine?.sparse_infill_density) h.change(part, 'sparse_infill_density', null);
    else h.change(part, 'fill_places', v === fillStart ? null : v);
    if (v !== 'even') setView('filling');
  };
  return (
    <>
      <Row h={h} k="follow_layers" part={part} start={start}>
        <div className="print-row"><span>Layer height</span><Segments label={`Layer height of ${what}`} value={follow} options={LAYERS} disabled={h.disabled} testId="how-layers" onChoose={(v) => { h.change(part, 'follow_layers', v === start ? null : v); if (v !== '0') setView('layers'); }} /></div>
      </Row>
      {/* In a list the line is there from the start: what is below it, which may be on its way to a plate, does not jump when the time is known. */}
      {brief && !layers && !whyEven && drag === null && follow === '0' && <p className="print-hint">Variable: working out the time…</p>}
      {layers && !whyEven && drag === null && <p className="print-hint" role="status" data-testid="how-layer-time">{layers.words}{layers.place !== null && <> <button type="button" className="link-btn" disabled={h.disabled} data-testid="how-layer-least" onClick={() => { h.setAll(withLayers(h.wanted, part, layers.place!)); setView('layers'); }}>{layers.place >= 100 ? 'Choose “Faster”' : 'Choose that'}</button></>}</p>}
      {follow === '0' && part !== null && <NumberRow h={h} k="layer_height" part={part} label="Its layers" />}
      {follow === '1' && <FineRow h={h} part={part} drag={drag} onDrag={(v) => { setDrag(v); if (v !== null) setView('layers'); }} />}
      {!brief && <EdgeRow h={h} how={how} part={part} />}
      <details className="how-more" data-testid="how-above" onToggle={(e) => { if (e.currentTarget.open && place) setView('layers'); }}>
        <summary>Fine layers from a height up</summary>
        {apart ? <p className="print-hint">First take away the check mark at “Share the parts over two printers”: the height is chosen on the part as it lies on the plate.</p> : place ? <FineFrom key={place} h={h} part={place} piece={one} high={high} drag={above} onDrag={(v) => { setAbove(v); setView('layers'); }} /> : <p className="print-hint"><Tap>Choose one part first: click it on the plate, or choose it above.</Tap></p>}
      </details>
      {brief && (follow !== '0' || fineFrom(h.own.parts[part ?? '']?.fine_from) !== null) && others.length > 0 && <p className="print-hint" data-testid="how-others">One object with {listed(others)}: the finer layers count for {others.length === 1 ? 'both' : 'all'}.</p>}
      {!brief && <CareRow h={h} how={how} part={part} better={careBetter} />}
      {!brief && <UnderRow h={h} how={how} part={part} />}
      <Row h={h} k="fill_places" part={part} start={fillStart}>
        <div className="print-row"><span>Filling</span><Segments label={`Filling of ${what}`} value={fills === 'even' ? 'even' : 'on'} options={FILLS} disabled={h.disabled} testId="how-fill" onChoose={(v) => { if (v === 'even') chooseFill(v); else if (fills === 'even') chooseFill('normal'); }} /></div>
        {fills !== 'even' && <div className="print-row how-level"><span>How much</span><Segments label={`How much filling in ${what}`} value={fills as Level} options={LEVELS} disabled={h.disabled} testId="how-level" onChoose={chooseFill} /></div>}
      </Row>
      {fills !== 'even' && <p className="print-hint" data-testid="how-fill-words">{fillPlaceDefaults.levels[fills as Level].base} % full, and {fillPlaceDefaults.levels[fills as Level].dense} % in pegs, thin necks and under flat tops.</p>}
      <details className="how-more" data-testid="how-more" onToggle={(e) => { if (e.currentTarget.open && place) setView('filling'); }}>
        <summary>Filling between two heights</summary>
        {apart ? <p className="print-hint" data-testid="how-apart">First take away the check mark at “Share the parts over two printers”: the place is chosen on the part as it lies on the plate. It stays when you share them again.</p> : place ? <OwnPlace key={place} h={h} part={place} high={high} drag={range} onDrag={(v) => { setRange(v); setView('filling'); }} /> : <p className="print-hint"><Tap>Choose one part first: click it on the plate, or choose it above.</Tap></p>}
      </details>
    </>
  );
}
/** Hidden edges on the plate, set back a little so that they fit. Nothing where no part goes into another. */
export function EdgeRow({ h, how, part }: { h: SettingsHost; how: ReturnType<typeof useHow>; part: string | null }) {
  const edgeStart = startOf(h, 'free_edge', part), what = part === null ? 'all parts' : 'it';
  return (
    <>
      {how.joints && <Row h={h} k="free_edge" part={part} start={edgeStart}>
        <div className="print-row"><span>Edges that fit</span><Segments label={`Edges of ${what} that fit into another part`} value={valueOf(h, 'free_edge', part) ?? '0'} options={EDGES} disabled={h.disabled} testId="how-edges" onChoose={(v) => h.change(part, 'free_edge', v === edgeStart ? null : v)} /></div>
      </Row>}
      {how.fits && <p className="print-hint" role="status" data-testid="how-edges-words">{fitWords(how.fits)}</p>}
    </>
  );
}
/** Thin and slim places. */
export function CareRow({ h, how, part, better }: { h: SettingsHost; how: ReturnType<typeof useHow>; part: string | null; better: boolean }) {
  const careStart = startOf(h, 'care_places', part), what = part === null ? 'all parts' : 'it';
  return (
    <>
      <Row h={h} k="care_places" part={part} start={careStart}>
        <div className="print-row"><span>Weak places</span><Segments label={`Weak places of ${what}`} value={valueOf(h, 'care_places', part) ?? '0'} options={CARES} disabled={h.disabled} testId="how-care" onChoose={(v) => h.change(part, 'care_places', v === careStart ? null : v)} /></div>
      </Row>
      {better && !how.cares && <p className="print-hint" data-testid="how-care-better">With care came out better in your test print.</p>}
      {how.cares && <p className="print-hint" role="status" data-testid="how-care-words">{careWords(how.cares)}</p>}
    </>
  );
}
/** What hangs out begins a little higher, with small ramps that stay on. */
export function UnderRow({ h, how, part }: { h: SettingsHost; how: ReturnType<typeof useHow>; part: string | null }) {
  const start = startOf(h, 'smooth_under', part), what = part === null ? 'all parts' : 'it';
  return (
    <>
      <Row h={h} k="smooth_under" part={part} start={start}>
        <div className="print-row"><span>Smooth undersides</span><Segments label={`Smooth undersides of ${what}`} value={valueOf(h, 'smooth_under', part) ?? '0'} options={UNDERS} disabled={h.disabled} testId="how-under" onChoose={(v) => h.change(part, 'smooth_under', v === start ? null : v)} /></div>
      </Row>
      {how.unders && <p className="print-hint" role="status" data-testid="how-under-words">{underWords(how.unders)}</p>}
    </>
  );
}
/** One color is one object, with one set of layers. */
function SameColor({ others }: { others: readonly string[] }) {
  return others.length > 0 ? <p className="print-hint" data-testid="how-others">{listed(others)} {others.length === 1 ? 'has' : 'have'} the same color, so {others.length === 1 ? 'both' : 'all of them'} print as one object with one set of layers. Where they differ, the finer one counts.</p> : null;
}
/** What it takes without and with all that is chosen here. */
export function HowCost({ h, before, after }: { h: SettingsHost; before: PrintCost | undefined; after: PrintCost | undefined }) {
  if (!howChanged(h.own)) return null;
  const change = changeNote(after, before);
  return <p className="how-cost" role="status" data-testid="how-cost" data-known={!!before && !!after}>{before && 'problem' in before || after && 'problem' in after ? 'What it takes could not be worked out.' : before && after ? change === SAME ? 'About the same time and filament' : <><span>Before <strong>{costNote(before)}</strong></span><span>Now <strong>{costNote(after)}</strong></span><span>{change}</span></> : 'Working out what it takes…'}</p>;
}
/** What the plate shows on the parts. */
export function ShowOn({ how: { view, setView }, brief = false }: { /** At the name of a part, where there is little room. */ brief?: boolean; how: Pick<ReturnType<typeof useHow>, 'view' | 'setView'> }) {
  return <div className="print-row"><span>{brief ? 'Show' : 'Show on the parts'}</span><Segments label="Show on the parts" value={view} options={VIEWS} testId="how-view" onChoose={setView} /></div>;
}
/** `before`, `after`: without and with all that is chosen here, both worked out here. `even`: names of the parts that keep even layers all the same. `whyEven`: another reason why some plates do. */
export function HowParts({ h, how, careBetter = false, parts, layers, before, after, even, whyEven, colorOf, together, over = [], shared, list = false }: { /** The page has a list of its parts, where one that is chosen has these rows at its name (`HowRows`). */ list?: boolean; /** More walls and slower speeds came out better in the test print of this person. */ careBetter?: boolean; /** Places of denser filling that reach over the top of their part by now. */ over?: readonly Over[]; /** Shared over two files: what becomes of the chosen print order. */ shared?: string | null; together: Parameters<typeof PrintTurns>[0]['together']; /** What a filament of this color is called. */ colorOf: (hex: string) => string | null; h: SettingsHost; how: ReturnType<typeof useHow>; parts: readonly { id: string; name: string }[]; /** What variable layers take, before one chooses them. */ layers: ReturnType<typeof layerTimes>; before: PrintCost | undefined; after: PrintCost | undefined; even: readonly string[]; whyEven: string | null }) {
  const { part: chosen, setPart, alone, apart, others } = how, part = parts.some((p) => p.id === chosen) ? chosen : null, inList = !!list && part !== null;
  if (!h.base || !h.plan) return null;
  return (
    <Group title="How each part prints" testId="how" help={<HelpMark name="What can be changed for each part?" testId="how-help">{helpLines('Click a part on the plate, or choose it here. What you choose for one part goes before what is chosen for all.', 'Variable layer height: thin on gentle curves and faces that show, where steps are seen most, thicker on steep walls. The slider moves all of that towards finer or towards faster. Automatic chooses for each part: as fine as it can be where steps would show, and no finer elsewhere.', 'Edges that fit: a first layer comes out a little wide, and then a part jams in its joint. Set back takes a little away from hidden edges on the plate. Edges that show stay as drawn.', 'Weak places: with care gives thin places two more walls, as they break first, and prints slower from the height on at which a part is slim for what carries it, as it sways there. The rest prints as before.', 'Smooth undersides: what hangs out, such as a chin, begins up to 0.3 mm higher, and small ramps that stay on hold the rest. Seen only from below.', 'Variable filling: denser where a part is weak, in pegs and thin necks and under flat tops. Light, normal or strong says how much. It stays with its part.', 'Print order: where parts are printed one after another, number 1 comes first. Drag them, or use the arrow keys. The lowest prints first and the tallest last unless you change the order.', 'In Bambu Studio: the tool Variable layer height, and shapes named "filling", "walls" and "slower" inside the parts.', 'Times and grams are estimates made here. How it looks, and how much stronger a part gets, was not tested in print yet.')}</HelpMark>}>
      {!alone && !list && <Pick label="For" note="or click a part on the plate" value={part ?? ''} options={[{ id: '', name: 'All parts' }, ...parts.map((p) => ({ id: p.id, name: [...HOW_KEYS, 'layer_height' as const].some((k) => h.own.parts[p.id]?.[k] !== undefined) ? `${p.name} (its own)` : p.name }))]} disabled={h.disabled} testId="how-part" onChoose={(v) => setPart(v || null)} />}
      {inList ? <div className="print-row how-in-list" data-testid="how-in-list"><span>{parts.find((p) => p.id === part)!.name}: at its name in the list</span><button type="button" className="link-btn" onClick={() => setPart(null)}>Choose for all parts</button></div> : <HowRows h={h} how={how} parts={parts} layers={layers} whyEven={whyEven} careBetter={careBetter} />}
      {over.map((o) => {
        const range = fillRange(h.own.parts[o.key]?.fill_range), name = parts.find((p) => p.id === o.key)?.name, D = fillPlaceDefaults.own, top = Math.floor(o.highMm / D.stepMm) * D.stepMm;
        if (!range || !name) return null;
        return <p key={o.key} className="print-hint" role="status" data-testid="how-over">{name} is {mm(o.highMm)} high. Its own filling from {range.from} to {range.to} mm {o.out ? 'begins above that, so it is not in the print' : 'ends at its top'}. {o.out || top - range.from < D.leastMm ? <button type="button" className="link-btn" disabled={h.disabled} onClick={() => h.change(o.key, 'fill_range', null)}>Remove</button> : <button type="button" className="link-btn" disabled={h.disabled} onClick={() => h.change(o.key, 'fill_range', `${range.from}-${top}:${range.percent}%`)}>Set it to {top} mm</button>}</p>;
      })}
      {apart && shared && <p className="print-hint" role="status" data-testid="how-shared-order">{shared}</p>}
      {!apart && <PrintTurns h={h} how={how} colorOf={colorOf} together={together} />}
      {!inList && <SameColor others={others} />}
      {(even.length > 0 || whyEven) && <p className="print-hint" role="status" data-testid="how-even">{whyEven ?? `${listed(even)} ${even.length === 1 ? 'keeps' : 'keep'} the even layers of all parts: parts of several colors that share a tower need the same ones.`}</p>}
      {!inList && <><HowCost h={h} before={before} after={after} />{!apart && <ShowOn how={how} />}</>}
    </Group>
  );
}
