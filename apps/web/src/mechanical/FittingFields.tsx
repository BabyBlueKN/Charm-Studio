/** What can be changed about a screw post, a knob or a hinge (docs/design/MECHANICAL.md). */
import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { FITTING_SOURCES, fittingDefaults as F, gearDefaults as G, INSERT_SIZES, mechanicalDefaults as D, SHAFTS, type HardwareSize, type HingePin, type InsertSize } from '@charm-studio/defaults';
import { bore, chosen, hingeMeasures, insertOf, KNOB_HOLDS, knobFor, knobHold, knobShaftMm, pinHoleMm, pinOf, POST_HOLDS, postFor, postOf, postSizes, type Bore, type FittingPart, type HingePart, type KnobHold, type KnobPart, type MechanicalNode, type PostHold, type PostPart } from '@charm-studio/document';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Choice } from './Choice';
import { addPart, changePart } from './parts';

const KNOB_SIZES = ['M3', 'M4', 'M5', 'M6', 'M8'] as const, SCREWS = ['none', 'M3', 'M4', 'M5'] as const, PINS = ['1.75', 'M3', 'M4', 'M5'] as const;
type Put = (patch: Partial<FittingPart>, key?: string) => void;
interface Fields<P> { p: P; put: Put; locked: boolean }

export function FittingFields({ n, p, locked }: { n: MechanicalNode; p: FittingPart; locked: boolean }) {
  const [own, setOwn] = useState(false), [wrong, setWrong] = useState<string | null>(null);
  const put: Put = (patch, key) => setWrong(changePart(n, { ...p, ...patch } as FittingPart, key));
  const all = { put, locked };
  return (
    <div className="mech" data-testid="fitting-fields">
      {p.type === 'post' ? <Post p={p} {...all} /> : p.type === 'knob' ? <Knob p={p} {...all} /> : <Hinge p={p} {...all} />}
      {wrong && <div className="notice issue issue-error" role="alert" data-testid="fitting-wrong"><p>{wrong}</p></div>}
      {p.type === 'hinge' && <button type="button" className="btn" data-testid="hinge-other" onClick={() => void addPart({ ...p, half: p.half === 'outer' ? 'inner' : 'outer' })}>Add the other half</button>}
      <button type="button" className="btn btn-small hole-own" aria-expanded={own} data-testid="mech-own" onClick={() => setOwn(!own)}>{own ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} Own numbers</button>
      {own && (p.type === 'post' ? <PostOwn p={p} {...all} /> : p.type === 'knob' ? <KnobOwn p={p} {...all} /> : <HingeOwn p={p} {...all} />)}
    </div>
  );
}
const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="mech-row"><span className="field-label">{name}</span>{children}</div>;
/** The length of an insert, where it comes in more than one. */
const InsertLength = ({ hole, onPick, locked }: { hole: Bore; onPick: (h: Bore) => void; locked: boolean }) =>
  hole.type === 'insert' ? <Choice label="Length of the insert" of={insertOf(hole.size).lengths} now={hole.insertMm} words={(l) => `${l} mm long`} disabled={locked} onPick={(insertMm) => onPick(chosen(hole, { insertMm }))} id="fitting-insert" /> : null;
function BoreOwn({ hole, set, locked }: { hole: Bore; set: (h: Bore, key: string) => void; locked: boolean }) {
  return (
    <>
      <NumberField label="Hole width" value={hole.holeMm} min={D.limits.holeMm[0]} max={D.limits.holeMm[1]} step={0.1} disabled={locked} testId="fitting-hole" onCommit={(holeMm) => set({ ...hole, holeMm }, 'hole')} />
      {hole.depthMm !== null && <NumberField label="Hole depth" value={hole.depthMm} min={D.limits.depthMm[0]} max={D.limits.depthMm[1]} step={0.5} disabled={locked} testId="fitting-deep" onCommit={(depthMm) => set({ ...hole, depthMm }, 'deep')} />}
    </>
  );
}

function Post({ p, put, locked }: Fields<PostPart>) {
  const hold = p.hole.type as PostHold, ribs = (many: PostPart['ribs']): PostPart['ribs'] => many;
  // A new hole brings its own wall; height and ribs stay what they were.
  const to = (hole: Bore): void => put(postFor(hole, { highMm: p.highMm, ribs: hole.type === 'through' ? 0 : p.ribs }));
  return (
    <>
      <div className="mech-row">
        <Choice label="Kind" of={Object.keys(POST_HOLDS) as PostHold[]} now={hold} words={(h) => POST_HOLDS[h]} disabled={locked} id="post-hold" onPick={(h) => { if (h !== hold) put(postOf(h, p.hole.size as HardwareSize, { highMm: p.highMm })); }} />
        <HelpMark name="About screw posts">A post holds a screw where a part is too thin for one. Put it on that part, then choose both and press Join. A spacer is a tube that keeps two parts apart. Wall and ribs follow the {FITTING_SOURCES.post}.</HelpMark>
      </div>
      <Choice label="Size of the screw" of={postSizes(hold)} now={p.hole.size as HardwareSize} words={(s) => s} disabled={locked} id="post-size" onPick={(size) => to(hold === 'insert' ? chosen(p.hole, { size }) : bore(hold, size))} />
      <InsertLength hole={p.hole} locked={locked} onPick={to} />
      <NumberField label="Height" value={p.highMm} min={F.limits.highMm[0]} max={F.limits.highMm[1]} step={1} slider={[2, 50]} disabled={locked} testId="post-high" onCommit={(highMm) => put({ highMm, ribHighMm: Math.round(100 * F.post.ribHigh * highMm) / 100 }, 'high')} />
      <Row name="Ribs"><Choice label="Ribs" of={[0, 3, 4] as const} now={p.ribs} words={(r) => (r ? String(r) : 'None')} disabled={locked} id="post-ribs" onPick={(r) => put({ ribs: ribs(r) })} /></Row>
      {hold !== 'through' && !p.ribs && p.highMm > F.post.slim * p.wideMm && <div className="notice issue issue-warning" data-testid="post-slim"><p>A post this high and thin can break off. Ribs make it stronger.</p></div>}
    </>
  );
}
function PostOwn({ p, put, locked }: Fields<PostPart>) {
  return (
    <>
      <NumberField label="Post width" value={p.wideMm} min={F.limits.wideMm[0]} max={F.limits.wideMm[1]} step={0.5} disabled={locked} testId="post-wide" onCommit={(wideMm) => put({ wideMm }, 'wide')} />
      <BoreOwn hole={p.hole} locked={locked} set={(hole, key) => put({ hole }, key)} />
      {p.ribs > 0 && <NumberField label="Rib thickness" value={p.ribMm} min={F.limits.ribMm[0]} max={F.limits.ribMm[1]} step={0.2} disabled={locked} testId="post-rib" onCommit={(ribMm) => put({ ribMm }, 'rib')} />}
      {p.ribs > 0 && <NumberField label="Rib width" description="How far a rib reaches out at the foot" value={p.ribOutMm} min={1} max={100} step={0.5} disabled={locked} testId="post-rib-out" onCommit={(ribOutMm) => put({ ribOutMm }, 'ribOut')} />}
      {p.ribs > 0 && <NumberField label="Rib height" value={p.ribHighMm} min={1} max={p.highMm} step={0.5} disabled={locked} testId="post-rib-high" onCommit={(ribHighMm) => put({ ribHighMm }, 'ribHigh')} />}
    </>
  );
}

function Knob({ p, put, locked }: Fields<KnobPart>) {
  const hold = knobHold(p), { type, shape, wideMm, highMm, neckHighMm } = p, body = { type, shape, wideMm, highMm, neckHighMm, neckMm: Math.min(p.neckMm, F.knob.neckMm) }, size = (p.hole?.size ?? 'M4') as HardwareSize;
  const sizes = hold === 'insert' ? KNOB_SIZES.filter((s) => INSERT_SIZES.includes(s as InsertSize)) : KNOB_SIZES;
  const to = (h: KnobHold, s: HardwareSize = size): void => put(knobFor(body, h === 'shaft' ? { shaftMm: 6, flat: true } : { hole: h === 'insert' && p.hole?.type === 'insert' ? chosen(p.hole, { size: s }) : bore(h, h === 'insert' && !INSERT_SIZES.includes(s as InsertSize) ? 'M6' : s) }));
  const shaft = (shaftMm: number, flat: boolean): void => put(knobFor(body, { shaftMm, flat }));
  return (
    <>
      <Row name="Shape"><Choice label="Shape" of={['star', 'round'] as const} now={p.shape} words={(s) => (s === 'star' ? 'Star' : 'Round, with grip')} disabled={locked} id="knob-shape" onPick={(s) => put({ shape: s })} /></Row>
      <NumberField label="Width" value={p.wideMm} min={12} max={F.limits.wideMm[1]} step={1} slider={[15, 80]} disabled={locked} testId="knob-wide" onCommit={(v) => put({ wideMm: v }, 'wide')} />
      <NumberField label="Height" description="Without the neck" value={p.highMm} min={3} max={100} step={1} slider={[5, 30]} disabled={locked} testId="knob-high" onCommit={(v) => put({ highMm: v }, 'high')} />
      <Row name="Held by">
        <Choice label="Held by" of={Object.keys(KNOB_HOLDS) as KnobHold[]} now={hold} words={(h) => KNOB_HOLDS[h]} disabled={locked} id="knob-hold" onPick={(h) => { if (h !== hold) to(h); }} />
        <HelpMark name="About the knob">The knob prints on its face, so the hole looks up and needs no support. An insert or a nut takes a screw. A shaft goes in as it is; the hole for it is {G.print.holeRoomMm} mm wider, a first value that is not proven in a print yet.</HelpMark>
      </Row>
      {hold === 'shaft' ? (
        <>
          <Row name="Shaft"><Choice label="Shaft, mm" of={SHAFTS} now={knobShaftMm(p) as (typeof SHAFTS)[number]} words={String} disabled={locked} id="knob-shaft" onPick={(s) => shaft(s, p.shaft!.flatMm > 0)} /></Row>
          <label className="check"><input type="checkbox" checked={p.shaft!.flatMm > 0} disabled={locked} data-testid="knob-flat" onChange={(e) => shaft(knobShaftMm(p), e.target.checked)} /> The shaft has a flat side</label>
        </>
      ) : <Choice label="Size of the screw" of={sizes} now={size as (typeof KNOB_SIZES)[number]} words={(s) => s} disabled={locked} id="knob-size" onPick={(s) => to(hold, s)} />}
      {p.hole && <InsertLength hole={p.hole} locked={locked} onPick={(hole) => put(knobFor(body, { hole }))} />}
    </>
  );
}
function KnobOwn({ p, put, locked }: Fields<KnobPart>) {
  return (
    <>
      <NumberField label="Neck height" value={p.neckHighMm} min={0} max={100} step={1} disabled={locked} testId="knob-neck-high" onCommit={(neckHighMm) => put({ neckHighMm }, 'neckHigh')} />
      {p.neckHighMm > 0 && <NumberField label="Neck width" value={p.neckMm} min={1} max={F.limits.neckMm[1]} step={1} disabled={locked} testId="knob-neck" onCommit={(neckMm) => put({ neckMm }, 'neck')} />}
      {p.hole && <BoreOwn hole={p.hole} locked={locked} set={(hole, key) => put({ hole }, key)} />}
      {p.shaft && <NumberField label="Hole width" value={p.shaft.holeMm} min={G.limits.holeMm[0]} max={G.limits.holeMm[1]} step={0.1} disabled={locked} testId="knob-hole" onCommit={(holeMm) => put({ shaft: { ...p.shaft!, holeMm } }, 'hole')} />}
      {p.shaft && p.shaft.flatMm > 0 && <NumberField label="At the flat side" description="From the flat side to the round one across" value={p.shaft.flatMm} min={1} max={p.shaft.holeMm} step={0.1} disabled={locked} testId="knob-flat-wide" onCommit={(flatMm) => put({ shaft: { ...p.shaft!, flatMm } }, 'flat')} />}
      {p.shaft && <NumberField label="Hole depth" value={p.shaft.deepMm} min={2} max={100} step={1} disabled={locked} testId="knob-deep" onCommit={(deepMm) => put({ shaft: { ...p.shaft!, deepMm } }, 'deep')} />}
    </>
  );
}

function Hinge({ p, put, locked }: Fields<HingePart>) {
  const pin = pinOf(p), long = (longMm: number): Partial<HingePart> => ({ longMm, knuckles: Math.max(3, Math.min(p.knuckles, 2 * Math.floor((longMm / 4 - 1) / 2) + 1)) });
  return (
    <>
      <NumberField label="Length" value={p.longMm} min={12} max={F.limits.longMm[1]} step={1} slider={[15, 120]} disabled={locked} testId="hinge-long" onCommit={(v) => put(long(v), 'long')} />
      <NumberField label="Leaf width" description="From the middle of the pin" value={p.leafMm} min={F.limits.leafMm[0]} max={F.limits.leafMm[1]} step={1} slider={[10, 60]} disabled={locked} testId="hinge-leaf" onCommit={(leafMm) => put({ leafMm }, 'leaf')} />
      <Row name="Turns on">
        <Choice label="Turns on" of={PINS} now={pin} words={(q) => (q === '1.75' ? 'Filament' : q)} disabled={locked} id="hinge-pin" onPick={(q: HingePin) => put({ pinMm: pinHoleMm(q) })} />
        <HelpMark name="About the hinge">Print both halves lying as they are, put them together, and push a screw or a piece of 1.75 mm filament through. Between the knuckles there is {F.print.kneeMm} mm of room, a first value that is not proven in a print yet. The hinge opens until it lies flat.</HelpMark>
      </Row>
      <Row name="Screws"><Choice label="Screws in the leaf" of={SCREWS} now={(p.hole?.size ?? 'none') as (typeof SCREWS)[number]} words={(s) => (s === 'none' ? 'None' : s)} disabled={locked} id="hinge-screw" onPick={(s) => put({ hole: s === 'none' ? null : bore('countersunk', s) })} /></Row>
      {p.half === 'inner' && <p className="hint">This half goes between the knuckles of the other.</p>}
    </>
  );
}
function HingeOwn({ p, put, locked }: Fields<HingePart>) {
  return (
    <>
      <p className="hint">Both halves need the same numbers.</p>
      <NumberField label="Knuckles" unit="" integer description="Of both halves together, an odd number" value={p.knuckles} min={3} max={F.limits.knuckles[1]} step={2} disabled={locked} testId="hinge-knuckles" onCommit={(knuckles) => put({ knuckles }, 'knuckles')} />
      <NumberField label="Leaf thickness" value={p.thickMm} min={F.limits.thickMm[0]} max={Math.floor(10 * hingeMeasures(p).r) / 10} step={0.5} disabled={locked} testId="hinge-thick" onCommit={(thickMm) => put({ thickMm }, 'thick')} />
      <NumberField label="Hole for the pin" value={p.pinMm} min={F.limits.pinMm[0]} max={F.limits.pinMm[1]} step={0.1} disabled={locked} testId="hinge-pin-wide" onCommit={(pinMm) => put({ pinMm }, 'pin')} />
      <NumberField label="Wall round it" value={p.wallMm} min={1} max={20} step={0.5} disabled={locked} testId="hinge-wall" onCommit={(wallMm) => put({ wallMm }, 'wall')} />
    </>
  );
}
