/** The connector between two parts (CX-57): None and small pictures of the others, the same wherever one is chosen, and the sliders of the one chosen. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { JoinAsk, Smaller } from '@charm-studio/mesh';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { TestGap } from './TestGap';
import { bitWords } from './filamentPins';
import { hideJoin, isOf, joinStartOf, keepTune, round2, showJoin, snap, withTune } from './joinView';
import { useModel } from './model';
import { TAPER_RANGE, type JoinKind, type Tune, type TunedKind } from './recipe';

export const JOIN_NAMES: Record<JoinKind, string> = { peg: 'Peg', dowel: 'Round pin', pin: 'Built-in pins', taper: 'Slides in', filament: `Filament ${splitterDefaults.pegs.loose.filament.widthMm} mm`, none: 'None' };
const F = splitterDefaults.pegs.loose.filament, R = splitterDefaults.pegs.loose.round;
const ABOUT: Record<JoinKind, string> = {
  peg: 'A square peg that is part of one piece, with a hole in the other.',
  dowel: 'Round pins of their own in round holes of both parts. The holes have the size of a drill bit, so a bit cleans them. Two pins, where there is room, so that the parts cannot turn.',
  pin: 'Round pins that are part of one piece, with holes in the other. Two, where there is room, so that the parts cannot turn.',
  taper: 'A taper: the shape of the cut itself, narrower toward its end, slides into the other part and centers it. Both lie flat, and no peg is needed.',
  filament: `Cut pieces of ${F.widthMm} mm filament in round holes of both parts. Nothing to print.`,
  none: 'Two flat faces, held by glue alone.',
};
const MAGNET_ABOUT = 'Round magnets in flat pockets of both parts. The parts come apart again.';
/** Two parts, one above the other a little apart, cut through, with what goes between them. */
const PICTURES: Record<Shown, { above: string; below: string; peg?: string }> = {
  peg: { above: 'M4 2h40v10H4z', below: 'M4 25h14v8h12v-8h14v13H4z', peg: 'M19 12h10v10H19z' },
  dowel: { above: 'M4 2h40v13h-9V7h-7v8h-8V7h-7v8H4z', below: 'M4 25h9v8h7v-8h8v8h7v-8h9v13H4z', peg: 'M15 9h3v22h-3zM30 9h3v22h-3z' },
  taper: { above: 'M4 2h40v11l-7 7H11l-7-7z', below: 'M4 24l7 7h26l7-7v14H4z' },
  none: { above: 'M4 4h40v13H4z', below: 'M4 23h40v13H4z' },
  magnet: { above: 'M4 2h40v14h-5v-5H28v5h-8v-5H9v5H4z', below: 'M4 24h5v5h11v-5h8v5h11v-5h5v14H4z', peg: 'M10 12h9v4h-9zM29 12h9v4h-9zM10 24h9v4h-9zM29 24h9v4h-9z' },
};
/** Those to choose from. The taper first: it needs no peg, and both parts lie flat (owner, 2026-12-28). A round pin is one of three (`PINS`), chosen under the pictures. Magnets are for joints of parts that are cut already. */
const KINDS = ['taper', 'peg', 'dowel', 'magnet', 'none'] as const;
type Shown = (typeof KINDS)[number];
const PINS = [['dowel', 'Two halves'], ['filament', 'Filament'], ['pin', 'Built in']] as const;
const tileOf = (k: JoinKind | 'magnet' | null): Shown | null => (k === 'filament' || k === 'pin' ? 'dowel' : k);

/** `value`: null when there is not one for all of them. `onMagnet`: what choosing magnets does; without it they are not offered. `off`: those that do not fit, each with the reason, which is shown under them. */
export function ConnectorPictures({ value, disabled, label, testId, off, onChoose, onMagnet }: { value: JoinKind | 'magnet' | null; disabled: boolean; label: string; testId: string; off?: Partial<Record<JoinKind, string>> | undefined; onChoose: (kind: JoinKind) => void; onMagnet?: () => void }) {
  const tile = tileOf(value);
  return (
    <>
      <div className="connector-pictures" role="radiogroup" aria-label={label} data-testid={testId}>
        {KINDS.filter((k) => k !== 'magnet' || onMagnet).map((k) => {
          const p = PICTURES[k], name = k === 'magnet' ? 'Magnet' : JOIN_NAMES[k], why = k === 'magnet' ? undefined : off?.[k];
          return (
            <button key={k} type="button" role="radio" aria-checked={tile === k} className={tile === k ? 'on' : ''} aria-label={name} aria-description={why ?? (k === 'magnet' ? MAGNET_ABOUT : ABOUT[k])} disabled={disabled || !!why} data-testid={`${testId}-${k}`} onClick={() => { if (tile === k) return; if (k === 'magnet') onMagnet?.(); else onChoose(k); }}>
              <svg viewBox="0 0 48 40" width="48" height="40" aria-hidden="true"><path className="above" d={p.above} /><path className="below" d={p.below} />{p.peg && <path className="peg" d={p.peg} />}</svg>
              <span>{name}</span>
            </button>
          );
        })}
      </div>
      {tile === 'dowel' && (
        <div className="field peg-choice pin-kinds"><span className="field-label">What goes in the holes <HelpMark what="the kinds of round pin">
          <span className="help-line">Two halves: half circles that print lying flat, so they are strong and need no support. Laid flat on flat they fill the hole. One half alone goes in as well, but it is looser.</span>
          <span className="help-line">Filament: cut pieces of {F.widthMm} mm filament in holes of {F.holeMm} mm. Nothing to print.</span>
          <span className="help-line">Built in: pins that are part of one piece. Small ones often print badly.</span></HelpMark></span>
          <div className="segmented" role="group" aria-label="What goes in the holes">
            {PINS.map(([k, name]) => <button key={k} type="button" className={value === k ? 'on' : ''} aria-pressed={value === k} aria-description={off?.[k] ?? ABOUT[k]} disabled={disabled || !!off?.[k]} data-testid={`${testId}-${k === 'dowel' ? 'halves' : k}`} onClick={() => { if (value !== k) onChoose(k); }}>{name}</button>)}
          </div>
        </div>
      )}
      {off && Object.entries(off).filter(([k]) => tile === 'dowel' || (k !== 'filament' && k !== 'pin')).map(([k, why]) => <p key={k} className="hint" role="status" data-testid={`${testId}-${k}-off`}>{why}</p>)}
      {value === 'filament' && !off?.filament && <FilamentNote />}
    </>
  );
}
/** What a joint with filament is, in one line. */
function FilamentNote() {
  const L = useLengths();
  return (
    <p className="hint" data-testid="filament-note">Cut and glued in, nothing to print. <HelpMark what="filament as a connector">Short pieces of {F.widthMm} mm filament. Both parts get a round hole of {L.len(F.holeMm, 1)}, in line, so both lie flat to print. The app lists how many and how long. It fits where {L.len(splitterDefaults.pegs.loose.wallMm, 1)} of wall stays around the hole. Two pieces keep a part from turning; with one, line up the edges. It is good for small parts, and on large ones a printed peg holds more. Not print-tested yet.</HelpMark></p>
  );
}

const D = splitterDefaults.pegs, percent = 100;
type Change = { [K in keyof Tune]: Tune[K] | undefined };
/** One slider. `put`: what choosing a number changes; `back`: what gives it back to the app; null when it has it already. */
interface Row { key: string; label: string; about: string; value: number; unit: 'mm' | 'deg' | '%'; step: number; ends: readonly [number, number]; put: (v: number) => Tune; back: Change | null }

function rowsOf(ask: JoinAsk, hand: Tune): Row[] {
  const own = (key: 'widthMm' | 'depthMm' | 'gapMm' | 'turnDeg' | 'betweenMm', row: Omit<Row, 'key' | 'put' | 'back'>): Row => ({ ...row, key, put: (v) => ({ [key]: v }), back: hand[key] === undefined ? null : { [key]: undefined } });
  const gap = (value: number): Row => own('gapMm', { label: 'Gap', about: 'Room around it, on each side.', value, unit: 'mm', step: 0.05, ends: D.gapRangeMm });
  // Only the sizes that drill bits have: up or down goes to the next one.
  if (ask.kind === 'peg' && ask.drill) return [
    { ...own('widthMm', { label: 'Drill size', about: 'How wide the holes are, as the drill bit.', value: ask.widthMm, unit: 'mm', step: 0.5, ends: [R.drillsMm[0]!, R.drillsMm.at(-1)!] }), put: (v) => ({ widthMm: v > ask.widthMm ? R.drillsMm.find((d) => d >= v - 1e-6) ?? R.drillsMm.at(-1)! : R.drillsMm.filter((d) => d <= v + 1e-6).at(-1) ?? R.drillsMm[0]! }) },
    own('depthMm', { label: 'Depth', about: 'How far a pin goes into each part.', value: ask.lengthMm, unit: 'mm', step: 0.5, ends: D.hand.depthMm }),
    own('gapMm', { label: 'Room', about: 'How much thinner the pin is than its hole, on each side. Less is tighter; less than 0 is a pin a little wider than its hole.', value: ask.gapMm, unit: 'mm', step: 0.05, ends: D.loose.round.roomRangeMm }),
  ];
  if (ask.kind === 'peg') return [
    own('widthMm', { label: 'Width', about: 'How thick the peg is.', value: ask.widthMm, unit: 'mm', step: 0.5, ends: D.hand.widthMm }),
    own('depthMm', { label: 'Length', about: 'How far it goes into the other part.', value: ask.lengthMm, unit: 'mm', step: 0.5, ends: D.hand.depthMm }),
    gap(ask.gapMm),
    ...(ask.round || ask.half ? [] : [own('turnDeg', { label: 'Turn', about: 'Turned round its own axis.', value: ask.turnDeg, unit: 'deg', step: 1, ends: D.hand.turnDeg })]),
  ];
  if (ask.kind === 'pin') return [
    own('widthMm', { label: 'Thickness', about: 'How thick each pin is.', value: ask.widthMm, unit: 'mm', step: 0.5, ends: D.hand.pinWidthMm }),
    own('depthMm', { label: 'Length', about: 'How far it goes into the other part.', value: ask.lengthMm, unit: 'mm', step: 0.5, ends: D.hand.pinLongMm }),
    gap(ask.gapMm),
    ...(ask.count === 2 ? [own('betweenMm', { label: 'Apart', about: 'From the middle of one pin to the middle of the other.', value: ask.betweenMm, unit: 'mm', step: 0.5, ends: D.hand.betweenMm })] : []),
  ];
  if (ask.kind !== 'taper') return [];
  return ([
    { key: 'heightMm', label: 'Height', unit: 'mm', step: 0.5, by: 1, about: 'How far it goes into the other part.' },
    { key: 'taperDeg', label: 'Slant', unit: 'deg', step: 1, by: 1, about: 'How much its sides lean in.' },
    { key: 'coverShare', label: 'Size', unit: '%', step: 1, by: percent, about: 'How much of the cut face it covers.' },
    { key: 'gapMm', label: 'Gap', unit: 'mm', step: 0.05, by: 1, about: 'Room around it, on each side.' },
  ] as const).map(({ by, key, ...row }): Row => {
    const { [key]: had, ...rest } = hand.taper ?? {};
    return { ...row, key, value: ask.shape[key] * by, ends: [TAPER_RANGE[key][0] * by, TAPER_RANGE[key][1] * by], put: (v) => ({ taper: { ...hand.taper, [key]: v / by } }), back: had === undefined ? null : { taper: Object.keys(rest).length ? rest : undefined } };
  });
}

/** Without a gap of its own. */
const less = ({ gapMm: _, ...rest }: NonNullable<Tune['taper']> = {}): Tune['taper'] => (Object.keys(rest).length ? rest : undefined);

/**
 * The numbers of a connector, each with a slider and a way back. The cut face, the connector and its hole are shown through the model and
 * follow them; letting go keeps the number. `of`: the joint, or the number in the plan. `made`: as it was made, null while it is not.
 * `hand`: what was chosen. A number that did not fit shows the one that did.
 */
export function JoinSliders({ of, kind, made, hand, smaller, disabled, testId, fold = (rest) => rest }: { of: string | number; kind: TunedKind; made: JoinAsk | null; hand: Tune; smaller?: Smaller | undefined; disabled: boolean; testId: string; /** Where its place and tilt go, instead of below the rest. */ fold?: (rest: ReactNode) => ReactNode }) {
  const [start, setStart] = useState<JoinAsk | null>(null), last = useRef<JoinAsk | null>(null), view = useModel((s) => (s.joinShown?.of === of && s.joinShown.live ? s.joinShown : null)), on = useModel((s) => (s.joinShown?.of === of ? s.joinShown.on : null)), plan = typeof of === 'number', gapMm = useModel((s) => s.pegs.gapMm);
  const fits = !!made && isOf(made, kind);
  if (fits) last.current = made;
  const wants = !last.current || (last.current.kind === 'pin' && last.current.count === 1);
  // What it would get by itself, until it is made.
  useEffect(() => {
    if (!wants) return;
    let gone = false;
    void joinStartOf(of, kind).then((a) => { if (!gone) setStart(a); });
    return () => { gone = true; };
  }, [of, kind, wants, gapMm]);
  const base = last.current ?? start, two = start?.kind === 'pin' && base?.kind === 'pin' && hand.count === 2 && base.count === 1 ? { lineDeg: start.lineDeg, betweenMm: start.betweenMm || 3 * base.widthMm } : null;
  const ask = fits ? made : base && withTune(two ? { ...base, ...two } as JoinAsk : base, hand), known = JSON.stringify(ask);
  useEffect(() => { if (ask && !fits) void showJoin(of, ask, base); }, [of, known, !made]); // eslint-disable-line react-hooks/exhaustive-deps -- by its numbers
  useEffect(() => () => { if (plan) hideJoin(of); }, [of, plan]);
  if (!ask) return null;
  const at = view?.ask.at ?? ask.at, slide = (t: Tune): void => void showJoin(of, withTune(ask, t), ask), keep = (t: Change): void => keepTune(of, kind, t), level = !!on && Math.abs(on.up[2]) < 0.5;
  const [least, most] = D.hand.placeMm, ends = (k: 0 | 1): readonly [number, number] => (on ? [Math.max(least, Math.floor(on.reach[k][0])), Math.min(most, Math.ceil(on.reach[k][1]))] : [least, most]);
  const place = ([0, 1] as const).map((k): Row => ({
    key: k ? 'up' : 'right', label: k ? (level ? 'Front, back' : 'Up, down') : 'Left, right', about: k ? (level ? 'More than 0 is toward the back.' : 'More than 0 is higher.') : 'More than 0 is to the right, seen from the front.',
    // To a tenth, and never "-0".
    value: Math.round(10 * at[k]) / 10 || 0, unit: 'mm', step: 0.5, ends: ends(k), put: (v) => ({ at: k ? [round2(ask.at[0]), v] : [v, round2(ask.at[1])] }), back: Math.abs(ask.at[k]) < 0.05 ? null : { at: k ? [round2(ask.at[0]), 0] : [0, round2(ask.at[1])] },
  }));
  // How it leans out of the cut; which way only once it does.
  const tilt = view?.ask.tiltDeg ?? ask.tiltDeg ?? 0, slant: Row[] = [
    { key: 'tiltDeg', label: 'Tilt', about: '0 is straight out of the cut.', value: tilt, unit: 'deg', step: 1, ends: D.hand.tiltDeg, put: (v) => ({ tiltDeg: snap(v) }), back: hand.tiltDeg === undefined ? null : { tiltDeg: undefined, towardDeg: undefined } },
    ...(tilt ? [{ key: 'towardDeg', label: 'Tilt toward', about: level ? '0 is right, 90 is the back, 180 is left.' : '0 is right, 90 is up, 180 is left.', value: view?.ask.towardDeg ?? ask.towardDeg ?? 0, unit: 'deg' as const, step: 1, ends: D.hand.towardDeg, put: (v: number): Tune => ({ towardDeg: snap(v) }), back: hand.towardDeg === undefined ? null : { towardDeg: undefined } }] : []),
  ];
  // Several pegs in one joint stay where they are.
  const several = ask.kind === 'peg' && !!ask.also, drill = ask.kind === 'peg' && !!ask.drill;
  const count = ask.kind === 'pin' ? ask.count : hand.count ?? (ask.kind === 'peg' && ask.also ? ask.also.length + 1 : fits ? 1 : 2);
  const row = (r: Row) => (
    <div className="taper-row" key={r.key}>
      <NumberField label={r.label} description={r.about} value={round2(r.value)} unit={r.unit} min={r.ends[0]} max={r.ends[1]} step={r.step} slider={r.ends} disabled={disabled} testId={`${testId}-${r.key}`} onSlide={(v) => slide(r.put(v))} onCommit={(v) => keep(r.put(v))} />
      <button type="button" className="icon-btn" title={`${r.label} as it started`} aria-label={`Set ${r.label} back to how it started`} disabled={disabled || !r.back} data-testid={`${testId}-${r.key}-reset`} onClick={() => { if (r.back) keep(r.back); }}><RotateCcw size={16} /></button>
    </div>
  );
  return (
    <div className="taper-sliders" data-testid={testId}>
      {drill && typeof of === 'string' && (
        <div className="simple-line">
          <label className="check"><input type="checkbox" checked={!!hand.pivot} disabled={disabled} data-testid={`${testId}-pivot`} onChange={(e) => keep({ pivot: e.target.checked || undefined, count: undefined, betweenMm: undefined, gapMm: undefined })} /> The part can turn on one pin</label>
          <HelpMark what="a part that turns">For an arm, for example. The pin is glued into the smaller part only. It turns on the spot and does not tip, and it keeps its place only when the pin sits tight: make the room less than 0 for tighter, or try the test piece first. Its hole must not be made wider later, so it fits in thin parts. Not print-tested yet.</HelpMark>
        </div>
      )}
      {(ask.kind === 'pin' || (drill && !hand.pivot)) && (
        <div className="taper-row">
          <div className="pin-count" role="radiogroup" aria-label="How many pins" data-testid={`${testId}-count`}>
            {([1, 2, 3] as const).filter((n) => drill || n < 3).map((n) => <button key={n} type="button" role="radio" aria-checked={count === n} className={`btn${count === n ? ' on' : ''}`} disabled={disabled} data-testid={`${testId}-count-${n}`} onClick={() => { if (count !== n) keep({ count: n, ...(n === 1 && { betweenMm: undefined }), ...(drill && n > 1 && { at: undefined }) }); }}>{drill ? n : n === 1 ? 'One' : 'Two'}</button>)}
          </div>
          <button type="button" className="icon-btn" title="As many as it started with" aria-label="Set how many pins back to how it started" disabled={disabled || hand.count === undefined} data-testid={`${testId}-count-reset`} onClick={() => keep({ count: undefined })}><RotateCcw size={16} /></button>
        </div>
      )}
      {rowsOf(ask, hand).map(row)}
      {ask.kind === 'peg' && drill && <p className="hint" data-testid={`${testId}-bit`}>{bitWords(view?.ask.kind === 'peg' ? view.ask.widthMm : ask.widthMm)}</p>}
      {kind !== 'dowel' && <TestGap of={of} kind={kind} value={ask.kind === 'taper' ? ask.shape.gapMm : ask.kind === 'none' ? 0 : ask.gapMm} usual={gapMm} disabled={disabled} onChoose={(v) => keep(kind === 'taper' ? { taper: v === null ? less(hand.taper) : { ...hand.taper, gapMm: v } } : { gapMm: v ?? undefined })} />}
      {fold(<>
      {!drill && slant.map(row)}
      {!!tilt && <p className="hint">The parts go together along the connector.</p>}
      {!several && (
        <>
          <div className="place-line">
            <span className="field-label">Place <HelpMark what="Place">Where it sits in the cut. Drag it on the model, or use the sliders.</HelpMark></span>
            <button type="button" className="btn" disabled={disabled || place.every((r) => !r.back)} data-testid={`${testId}-middle`} onClick={() => keep({ at: [0, 0] })}>Back to the middle</button>
          </div>
          {place.map(row)}
        </>
      )}
      {(view?.stopped || (!view && smaller?.at)) && <p className="hint" role="status" data-testid={`${testId}-edge`}>It stops here, so that a wall stays around it.</p>}
      </>)}
    </div>
  );
}
/** What was asked for and did not fit, in words. */
export function SmallerNote({ smaller, ask, found = 1 }: { smaller: Smaller; ask: JoinAsk; /** How many there are. */ found?: number }) {
  const L = useLengths();
  if (ask.kind === 'none') return null;
  const wide = ask.kind === 'taper' ? 0 : ask.widthMm, long = ask.kind === 'taper' ? ask.shape.heightMm : ask.lengthMm, lines = [
    smaller.count !== undefined && `${smaller.count === 3 ? 'Three' : 'Two'} do not fit here, so there ${found > 1 ? 'are two' : 'is one'}.`,
    smaller.widthMm !== undefined && `${L.len(smaller.widthMm, 1)} wide does not fit here, so it is ${L.len(wide, 1)}: the widest that fits.`,
    smaller.coverShare !== undefined && ask.kind === 'taper' && `A size of ${Math.round(100 * smaller.coverShare)} % does not fit here, so it is ${Math.round(100 * ask.shape.coverShare)} %.`,
    smaller.depthMm !== undefined && `It cannot go ${L.len(smaller.depthMm, 1)} deep, so it goes ${L.len(long, 1)}: the deepest that fits.`,
    smaller.betweenMm !== undefined && ask.kind === 'pin' && `${L.len(smaller.betweenMm, 1)} apart does not fit here, so they are ${L.len(ask.betweenMm, 1)} apart.`,
    smaller.tiltDeg !== undefined && (ask.tiltDeg ? `It leans ${Math.round(ask.tiltDeg)}° here: with more, a wall would get too thin or the parts would not go together.` : 'It cannot lean this way here: a wall would get too thin, or the parts would not go together.'),
    smaller.turnDeg !== undefined && ask.kind === 'peg' && `It cannot turn to ${Math.round(smaller.turnDeg)}° here, so it is at ${Math.round(ask.turnDeg)}°.`,
  ].filter(Boolean);
  return lines.length ? <p className="hint" role="status" data-testid="peg-smaller">{lines.join(' ')}</p> : null;
}
