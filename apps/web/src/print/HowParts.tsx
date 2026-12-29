/**
 * How each part prints (W-83 c), right at the part: for all parts, or for the one that was clicked on the plate, how its layers change with its shape, shown in colors on the part, and
 * what that takes before and after. What it writes: `ownChanges.ts`; what the file gets: `figure.ts`.
 */
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { evenProfile, finestOf, rulesAt, shapeLayers, thickAt } from '@charm-studio/bambu3mf';
import { shapeLayerDefaults, shapeLayerEnds } from '@charm-studio/defaults';
import { HOW_KEYS } from '@charm-studio/printopt';
import type { PartShape } from '@charm-studio/render';
import type { PrintCost } from '../export/shownPart';
import { listed } from '../split/goals';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { css, inPlaces, layerBands, rampCss } from './bands';
import { changeNote, costNote } from './costs';
import { Group, Pick, Segments } from './parts';
import type { PlatePart, PlatesShown, PrintPlate } from './plates';
import { Row, startOf, valueOf, type SettingsHost } from './SettingRows';

export type HowView = 'colors' | 'layers';
/** What the plate shows, for `PrintPage`. */
export interface HowShown { plate: (p: PrintPlate) => PrintPlate; legend: ReactNode; /** The chosen part, by its id on the plates. */ picked: string | null; onPart: (id: string | null) => void }
/** Whether anything here was changed: only then there is a before and an after. */
export const howChanged = ({ all, parts }: SettingsHost['own']): boolean => [all, ...Object.values(parts)].some((v) => HOW_KEYS.some((k) => v[k] !== undefined));

const lists = new WeakMap<PartShape, Map<string, string>>(), painted = new WeakMap<PartShape, { of: string; shape: PartShape }>();
/** Worked out once for each shape and place of the slider: it is dragged to and fro. */
function listOf(p: PlatePart, fine: number, firstMm: number, h: SettingsHost): string {
  const { nozzleMm, layerHeightMm } = h.plan!.machinePreset, key = [fine, firstMm, nozzleMm].join(), had = lists.get(p.shape) ?? new Map<string, string>(), known = had.get(key);
  if (known) return known;
  const { profile } = shapeLayers([p.shape], p.hidden, firstMm, nozzleMm, layerHeightMm, rulesAt(fine, shapeLayerDefaults, shapeLayerEnds));
  lists.set(p.shape, had.set(key, profile));
  return profile;
}
const heightOf = ({ shape: { positions: p } }: PlatePart): { low: number; high: number } => { let low = Infinity, high = -Infinity; for (let i = 2; i < p.length; i += 3) { low = Math.min(low, p[i]!); high = Math.max(high, p[i]!); } return { low, high: high - low }; };

/** `keyOf`: the key of a part, by its id on the plates. */
export function useHow({ h, shown, keyOf }: { h: SettingsHost; shown: PlatesShown | null; keyOf: (id: string) => string | undefined }) {
  const [part, setPart] = useState<string | null>(null), [view, setView] = useState<HowView>('colors'), [drag, setDrag] = useState<number | null>(null);
  const plates = shown?.plates, all = useMemo(() => plates?.flatMap((p) => p.parts) ?? [], [plates]), picked = part === null ? null : all.find((p) => keyOf(p.id) === part)?.id ?? null;
  // What was dragged counts until the plates are laid out with it.
  useEffect(() => setDrag(null), [shown]);
  const even = Number(valueOf(h, 'layer_height') ?? 0), first = Number(valueOf(h, 'initial_layer_print_height') ?? even), ends = h.plan?.machinePreset.layerHeightMm;
  /** The other parts of its object: one color is one object, with one set of layers. */
  const withIt = (id: string): string[] => plates?.flatMap((p) => p.objects ?? []).find((o) => o.includes(id)) ?? [id];
  const own = (id: string) => { const mine = h.own.parts[keyOf(id) ?? ''] ?? {}; return { follows: (mine.follow_layers ?? h.own.all.follow_layers) === '1', fine: Number(drag !== null && (part === null ? mine.follow_fine === undefined : keyOf(id) === part) ? drag : mine.follow_fine ?? h.own.all.follow_fine ?? shapeLayerEnds.usual) }; };
  const layersOf = (p: PlatePart): string | null => {
    if (drag === null || !p.layers) return p.layers ?? null;
    return finestOf(withIt(p.id).flatMap((id) => { const q = all.find((o) => o.id === id); if (!q) return []; const { follows, fine } = own(id); return [follows ? listOf(q, fine, first, h) : evenProfile(first, even, heightOf(q).high)]; }));
  };
  const paint = (p: PlatePart): PlatePart => {
    const layers = layersOf(p), of = `layers ${layers ?? even}`, had = painted.get(p.shape);
    if (had?.of === of) return { ...p, shape: had.shape };
    const list = layers?.split(';').map(Number), { low, high } = heightOf(p), { places, rest } = layerBands((z) => (list ? thickAt(list, z) : even), high, low, ends!), shape = inPlaces(p.shape, places, rest);
    painted.set(p.shape, { of, shape });
    return { ...p, shape, tint: css(rest) };
  };
  const seen = view === 'layers' && even > 0 && ends ? view : 'colors';
  const look: HowShown = {
    picked, onPart: (id) => setPart(id === null ? null : keyOf(id) ?? null),
    plate: (p) => (seen === 'colors' ? p : { ...p, parts: p.parts.map(paint) }),
    legend: seen === 'colors' ? null : <p className="how-legend" data-testid="how-legend"><span>Thin, {ends!.min} mm</span><i style={{ background: rampCss }} aria-hidden /><span>Thick, {ends!.max} mm</span></p>,
  };
  const others = picked === null ? [] : withIt(picked).filter((id) => id !== picked).flatMap((id) => all.find((p) => p.id === id)?.name ?? []);
  return { part, setPart, view: seen as HowView, setView, drag, setDrag, look, others };
}

/** From finer to faster. Its words are the thinnest and the thickest layer it may make. */
function FineRow({ h, part, drag, onDrag }: { h: SettingsHost; part: string | null; drag: number | null; onDrag: (v: number | null) => void }) {
  const id = useId(), k = 'follow_fine' as const, start = startOf(h, k, part), now = Number(valueOf(h, k, part) ?? shapeLayerEnds.usual), at = drag ?? now, moved = useRef(false);
  if (!h.plan) return null;
  const { nozzleMm, layerHeightMm: e } = h.plan.machinePreset, r = rulesAt(at, shapeLayerDefaults, shapeLayerEnds), two = (v: number): string => String(Number(v.toFixed(2))), words = `${two(Math.max(e.min, r.thin * nozzleMm))} to ${two(Math.min(e.max, r.thick * nozzleMm))} mm`;
  const commit = (): void => { if (!moved.current) return; moved.current = false; const to = String(at); if (at === now) return onDrag(null); h.change(part, k, to === start ? null : to); };
  return (
    <Row h={h} k={k} part={part} start={start}>
      <div className="how-fine">
        <label htmlFor={id}>Finer</label>
        <input id={id} type="range" min={0} max={100} step={shapeLayerEnds.step} value={at} disabled={h.disabled} aria-label="Finer or faster" aria-valuetext={`Layers of ${words}`} data-testid="how-fine" onChange={(e) => { moved.current = true; onDrag(Number(e.target.value)); }} onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
        <span aria-hidden>Faster</span><strong data-testid="how-fine-words">{words}</strong>
      </div>
    </Row>
  );
}

const LAYERS = [{ id: '0', name: 'Even' }, { id: '1', name: 'By itself' }] as const, VIEWS = [{ id: 'colors', name: 'Colors' }, { id: 'layers', name: 'Layers' }] as const satisfies readonly { id: HowView; name: string }[];
/** `before`, `after`: without and with all that is chosen here, both worked out here. `even`: names of the parts that keep even layers all the same. `whyEven`: another reason why some plates do. */
export function HowParts({ h, how, parts, before, after, even, whyEven }: { h: SettingsHost; how: ReturnType<typeof useHow>; parts: readonly { id: string; name: string }[]; before: PrintCost | undefined; after: PrintCost | undefined; even: readonly string[]; whyEven: string | null }) {
  const { part: chosen, setPart, view, setView, drag, setDrag, others } = how, part = parts.some((p) => p.id === chosen) ? chosen : null;
  if (!h.base || !h.plan) return null;
  const follow = valueOf(h, 'follow_layers', part) ?? '0', start = startOf(h, 'follow_layers', part), changed = howChanged(h.own), what = part === null ? 'all parts' : 'it';
  return (
    <Group title="How each part prints" testId="how" help={<HelpMark name="What can be changed for each part?" testId="how-help">{helpLines('Click a part on the plate, or choose it here. What you choose for one part goes before what is chosen for all.', 'Layers by themselves: thin on gentle curves and faces that show, where steps are seen most, thicker on steep walls. The slider moves all of that towards finer or towards faster.', 'In Bambu Studio: the tool Variable layer height.', 'Times and grams are estimates made here. How it looks was not tested in print yet.')}</HelpMark>}>
      {parts.length > 1 && <Pick label="For" value={part ?? ''} options={[{ id: '', name: 'All parts' }, ...parts.map((p) => ({ id: p.id, name: HOW_KEYS.some((k) => h.own.parts[p.id]?.[k] !== undefined) ? `${p.name} (its own)` : p.name }))]} disabled={h.disabled} testId="how-part" onChoose={(v) => setPart(v || null)} />}
      <Row h={h} k="follow_layers" part={part} start={start}>
        <div className="print-row"><span>Layers</span><Segments label={`Layers of ${what}`} value={follow} options={LAYERS} disabled={h.disabled} testId="how-layers" onChoose={(v) => { h.change(part, 'follow_layers', v === start ? null : v); if (v === '1') setView('layers'); }} /></div>
      </Row>
      {follow === '1' && <FineRow h={h} part={part} drag={drag} onDrag={(v) => { setDrag(v); if (v !== null) setView('layers'); }} />}
      {others.length > 0 && <p className="print-hint" data-testid="how-others">{listed(others)} {others.length === 1 ? 'has' : 'have'} the same color, so {others.length === 1 ? 'both' : 'all of them'} print as one object with one set of layers. Where they differ, the finer one counts.</p>}
      {(even.length > 0 || whyEven) && <p className="print-hint" role="status" data-testid="how-even">{whyEven ?? `${listed(even)} ${even.length === 1 ? 'keeps' : 'keep'} even layers: parts of several colors that share a tower need the same ones.`}</p>}
      {changed && <p className="how-cost" role="status" data-testid="how-cost" data-known={!!before && !!after}>{before && 'problem' in before || after && 'problem' in after ? 'What it takes could not be worked out.' : before && after ? <><span>Before <strong>{costNote(before)}</strong></span><span>Now <strong>{costNote(after)}</strong></span><span>{changeNote(after, before)}</span></> : 'Working out what it takes…'}</p>}
      <div className="print-row"><span>Show on the parts</span><Segments label="Show on the parts" value={view} options={VIEWS} testId="how-view" onChoose={setView} /></div>
    </Group>
  );
}
