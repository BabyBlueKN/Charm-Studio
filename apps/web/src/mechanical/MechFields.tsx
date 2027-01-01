/** What can be changed about a bolt, a nut or a washer (docs/design/MECHANICAL.md): a size with a name first, its own numbers behind a button. */
import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { BOLT_SIZES, BOLT_SOURCES, boltDefaults as D, THREAD_SIZES } from '@charm-studio/defaults';
import { fitMechanical, HEADS, isFitting, NUT_SHAPES, type BoltHead, type BoltPart, type HardwarePart, type MechanicalNode, type MechanicalPart, type NutPart, type NutShape, type WasherPart } from '@charm-studio/document';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Choice } from './Choice';
import { FittingFields } from './FittingFields';
import { GearFields } from './GearFields';
import { HeadIcon } from './MechIcon';
import { noPartner, partner, pick } from './choices';
import { addPart, changePart, hardwareInput } from './parts';
import './mechanical.css';

const HELP: Record<HardwarePart['type'], string> = {
  bolt: `Its thread stands back a little, so that it turns after printing. With the nut made here both together leave ${D.print.boltRoomMm + D.print.nutRoomMm} mm on each side. That is a first value, not proven in a print yet. Sizes: ${BOLT_SOURCES.bolt}.`,
  nut: `Its thread stands back a little, so that a printed bolt or one of metal goes in. Sizes: ${BOLT_SOURCES.nut}.`,
  washer: `Sizes: ${BOLT_SOURCES.washer}.`,
};
const BOLT_HEADS = (Object.keys(HEADS) as BoltHead[]).filter((h) => h !== 'none');

export function MechFields({ n, locked }: { n: MechanicalNode; locked: boolean }) {
  const L = useLengths();
  if (isFitting(n.part)) return <FittingFields n={n} p={n.part} locked={locked} />;
  if (n.part.type === 'gear') return <GearFields n={n} p={n.part} locked={locked} />;
  const part = hardwareInput(n.part), { note } = fitMechanical(part);
  return <>{note && <p className="hint">{L.text(note)}</p>}<HardwareFields n={n} p={part} locked={locked} /></>;
}
function HardwareFields({ n, p, locked }: { n: MechanicalNode; p: HardwarePart; locked: boolean }) {
  const L = useLengths();
  const [own, setOwn] = useState(false), [wrong, setWrong] = useState<string | null>(null), thread = p.type !== 'washer';
  const put = (part: MechanicalPart, key?: string): void => setWrong(changePart(n, part, key));
  const bolt = (patch: Partial<BoltPart>, key: string): void => put({ ...(p as BoltPart), ...patch }, key), nut = (patch: Partial<NutPart>, key: string): void => put({ ...(p as NutPart), ...patch }, key), washer = (patch: Partial<WasherPart>, key: string): void => put({ ...(p as WasherPart), ...patch }, key);
  const threads = (patch: { wideMm?: number; pitchMm?: number; roomMm?: number }, key: string): void => put({ ...p, ...('roomMm' in patch ? {} : { size: null }), ...patch } as MechanicalPart, key);
  const fine = thread && p.wideMm < Number(D.print.leastSize.slice(1));
  return (
    <div className="mech" data-testid="mech-fields">
      <div className="mech-row">
        <Choice label="Size" of={thread ? THREAD_SIZES : BOLT_SIZES} now={p.size} words={(s) => s} disabled={locked} onPick={(size) => put(pick(p, { size }))} id="mech-size" />
        <HelpMark name="About these sizes">{L.text(HELP[p.type] + ' M8 means the thread is 8 mm wide.')}</HelpMark>
      </div>
      {p.type === 'bolt' && p.head !== 'none' && (
        <div className="mech-heads" role="group" aria-label="Head">
          {BOLT_HEADS.map((h) => <button key={h} type="button" className={p.head === h ? 'on' : ''} aria-pressed={p.head === h} disabled={locked} data-testid={`mech-head-${h}`} onClick={() => put(pick(p, { head: h }))}><HeadIcon head={h} size={26} /><span>{HEADS[h]}</span></button>)}
        </div>
      )}
      {p.type === 'nut' && <Choice label="Shape" of={(Object.keys(NUT_SHAPES) as NutShape[]).filter((s) => s !== 'square' || !p.size || D.nuts[p.size].square)} now={p.shape} words={(s) => NUT_SHAPES[s]} disabled={locked} onPick={(shape) => put(pick(p, { shape }))} id="mech-shape" />}
      {p.type === 'bolt' && <NumberField label="Length" description={p.head === 'flat' ? 'With the head, as in shops' : p.head === 'none' ? undefined : 'Without the head, as in shops'} value={p.lengthMm} min={D.limits.lengthMm[0]} max={D.limits.lengthMm[1]} step={1} slider={[5, p.head === 'none' ? 200 : 100]} disabled={locked} testId="mech-length" onCommit={(lengthMm) => bolt({ lengthMm, threadMm: p.threadMm === null ? null : Math.min(p.threadMm, lengthMm) }, 'length')} />}
      {p.type === 'bolt' && <label className="check"><input type="checkbox" checked={p.lying} disabled={locked} data-testid="mech-lying" onChange={(e) => bolt({ lying: e.target.checked }, 'lying')} /> Prints lying down <HelpMark name="Why lying down?">Lying down, the layers run along the bolt, so it is much harder to break. It gets a flat side to lie on; the thread still holds. Standing up, it is round all over, but it can snap between two layers.</HelpMark></label>}
      {fine && <div className="notice issue issue-warning" data-testid="mech-fine"><p>A thread this fine often comes out badly in plastic. {D.print.leastSize} and larger print better. For small ones use a metal screw and a metal insert.</p></div>}
      {wrong && <div className="notice issue issue-error" role="alert" data-testid="mech-wrong"><p>{L.text(wrong)}</p></div>}
      {p.type !== 'washer' && <button type="button" className="btn" data-testid="mech-partner" onClick={() => { const why = noPartner(p); setWrong(why); if (!why) void addPart(partner(p)); }}>{p.type === 'bolt' ? 'Add a nut that fits' : 'Add a bolt that fits'}</button>}
      <button type="button" className="btn btn-small hole-own" aria-expanded={own} data-testid="mech-own" onClick={() => setOwn(!own)}>{own ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} Own numbers</button>
      {own && (
        <>
          {p.type !== 'washer' && (
            <>
              <NumberField label="Thread width" value={p.wideMm} min={D.limits.wideMm[0]} max={D.limits.wideMm[1]} step={0.5} disabled={locked} testId="mech-wide" onCommit={(wideMm) => threads({ wideMm }, 'wide')} />
              <NumberField label="Pitch" description="How far it goes in with one turn" value={p.pitchMm} min={D.limits.pitchMm[0]} max={D.limits.pitchMm[1]} step={0.05} disabled={locked} testId="mech-pitch" onCommit={(pitchMm) => threads({ pitchMm }, 'pitch')} />
              <NumberField label="Room" description="How far the thread stands back on each side. More when it is hard to turn, less when it is loose." value={p.roomMm} min={0} max={D.limits.roomMm[1]} step={0.05} disabled={locked} testId="mech-room" onCommit={(roomMm) => threads({ roomMm }, 'room')} />
            </>
          )}
          {p.type === 'bolt' && <label className="check"><input type="checkbox" checked={p.threadMm === null} disabled={locked} data-testid="mech-full" onChange={(e) => bolt({ threadMm: e.target.checked ? null : Math.max(p.pitchMm, Math.round(p.lengthMm / 2)) }, 'full')} /> Thread along all of it</label>}
          {p.type === 'bolt' && p.threadMm !== null && <NumberField label="Thread length" value={p.threadMm} min={p.pitchMm} max={p.lengthMm} step={1} disabled={locked} testId="mech-thread" onCommit={(threadMm) => bolt({ threadMm }, 'thread')} />}
          {p.type === 'bolt' && p.head !== 'none' && <NumberField label="Head width" description={p.head === 'hex' ? 'From flat side to flat side' : undefined} value={p.headMm} min={D.limits.acrossMm[0]} max={D.limits.acrossMm[1]} step={0.5} disabled={locked} testId="mech-head-wide" onCommit={(headMm) => bolt({ headMm }, 'head')} />}
          {p.type === 'bolt' && p.head !== 'none' && <NumberField label="Head height" value={p.headHighMm} min={D.limits.highMm[0]} max={D.limits.highMm[1]} step={0.5} disabled={locked} testId="mech-head-high" onCommit={(headHighMm) => bolt({ headHighMm }, 'headHigh')} />}
          {p.type === 'bolt' && p.keyMm > 0 && <NumberField label="Key width" description="For the hexagon key in the head" value={p.keyMm} min={1} max={60} step={0.1} disabled={locked} testId="mech-key" onCommit={(keyMm) => bolt({ keyMm }, 'key')} />}
          {p.type === 'bolt' && p.keyMm > 0 && <NumberField label="Key depth" value={p.keyDeepMm} min={0.5} max={60} step={0.1} disabled={locked} testId="mech-key-deep" onCommit={(keyDeepMm) => bolt({ keyDeepMm }, 'keyDeep')} />}
          {p.type === 'nut' && <NumberField label="Width" description={p.shape === 'thumb' ? undefined : 'From flat side to flat side'} value={p.acrossMm} min={D.limits.acrossMm[0]} max={D.limits.acrossMm[1]} step={0.5} disabled={locked} testId="mech-across" onCommit={(acrossMm) => nut({ acrossMm }, 'across')} />}
          {p.type === 'nut' && <NumberField label="Height" value={p.highMm} min={D.limits.highMm[0]} max={D.limits.highMm[1]} step={0.5} disabled={locked} testId="mech-high" onCommit={(highMm) => nut({ highMm }, 'high')} />}
          {p.type === 'washer' && (
            <>
              <NumberField label="Hole" value={p.innerMm} min={1} max={149} step={0.1} disabled={locked} testId="mech-inner" onCommit={(innerMm) => washer({ innerMm }, 'inner')} />
              <NumberField label="Width" value={p.outerMm} min={D.limits.acrossMm[0]} max={D.limits.acrossMm[1]} step={0.5} disabled={locked} testId="mech-outer" onCommit={(outerMm) => washer({ outerMm }, 'outer')} />
              <NumberField label="Height" value={p.highMm} min={D.limits.highMm[0]} max={D.limits.highMm[1]} step={0.1} disabled={locked} testId="mech-high" onCommit={(highMm) => washer({ highMm }, 'high')} />
            </>
          )}
        </>
      )}
    </div>
  );
}
