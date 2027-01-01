/** What can be changed about a gear (docs/design/MECHANICAL.md), and the second gear that runs with it. */
import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { gearDefaults as G, GEAR_SOURCES, printingDefaults, SHAFTS } from '@charm-studio/defaults';
import { GEAR_FORMS, GEAR_HOLES, GEAR_SLANTS, fineFor, gearFine, gearMatch, gearMeasures, minHubMm, gearOf, gearUndercut, holeFor, hubFor, shaftHasKey, shaftOf, usualShift, type GearForm, type GearHole, type GearPart, type GearSlant, type MechanicalNode, type Project } from '@charm-studio/document';
import { toast, useApp } from '../state/app';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Choice } from './Choice';
import { addApart, addBeside, changePart } from './parts';

/** Tooth sizes to choose from at once; the others are typed under "Own numbers". */
const SIZES = [1, 1.5, 2, 3, 4] as const;
const FORMS = Object.keys(GEAR_FORMS) as GearForm[];
/** The finest nozzle of the printer that was chosen, or the usual one. */
const nozzleOf = (p: Project): number => Math.min(...(p.printing.printer?.nozzles.map((n) => n.diameterMm) ?? [printingDefaults.printer.nozzleMm]));
const times = (v: number): string => String(Math.round(v * 100) / 100);

export function GearFields({ n, p, locked }: { n: MechanicalNode; p: GearPart; locked: boolean }) {
  const [own, setOwn] = useState(false), [wrong, setWrong] = useState<string | null>(null), [second, setSecond] = useState<GearForm>('wheel'), [many, setMany] = useState<number | null>(null), [runs, setRuns] = useState(false), L = useLengths(), nozzleMm = useApp((s) => nozzleOf(s.project));
  const put = (patch: Partial<GearPart>, key?: string): void => {
    const next = { ...p, ...patch };
    // Few teeth stand further out, unless this gear was made for another one; a hole that no longer fits is said in words.
    if (Math.abs(p.shift - usualShift(p)) < 1e-6) next.shift = usualShift(next);
    if (p.hubHighMm > 0 && (patch.hole !== undefined || patch.holeMm !== undefined) && patch.hubMm === undefined) Object.assign(next, hubFor(next, next.hole !== 'none'));
    const changes: string[] = [];
    if (next.form === 'wheel' && next.hubHighMm > 0) {
      const min = Math.ceil(minHubMm(next) * 1000) / 1000;
      const max = Math.floor(2 * gearMeasures(next).tip * 1000) / 1000;
      const width = Math.min(max, Math.max(min, next.hubMm));
      if (width !== next.hubMm) {
        changes.push('width ' + width);
        next.hubMm = width;
      }
      if (next.screwMm && next.hubHighMm < next.screwMm + 2) {
        next.hubHighMm = next.screwMm + 2;
        changes.push('height ' + next.hubHighMm);
      }
    }
    const error = changePart(n, next, key);
    if (!error && changes.length) toast(L.text('Used collar ' + changes.join(' mm and ') + ' mm to fit the gear and screw.'), 'info');
    setWrong(error);
  };
  const wheel = p.form === 'wheel', shaft = shaftOf(p), fits = (f: GearForm): boolean => wheel || f === 'wheel', form = fits(second) ? second : 'wheel';
  const teeth = many ?? (form === 'ring' ? Math.max(36, 2 * p.teeth) : form === 'rack' ? 12 : p.form === 'ring' ? Math.min(20, p.teeth - G.ringMore) : 2 * p.teeth), match = useMemo(() => gearMatch(p, form, teeth), [p, form, teeth]), { other } = match, pair = 'pair' in match ? match.pair : null, why = 'why' in match ? match : null;
  const add = (): void => { if (runs) setWrong(addBeside(n, other)); else void addApart(n, other); };
  return (
    <div className="mech" data-testid="gear-fields">
      <Choice label="Kind" of={FORMS} now={p.form} words={(f) => GEAR_FORMS[f]} disabled={locked} id="gear-form" onPick={(f) => { if (f !== p.form) { setMany(null); setWrong(changePart(n, gearOf(f, { moduleMm: p.moduleMm, wideMm: p.wideMm, slant: p.slant, slantDeg: p.slantDeg, lean: p.lean, roomMm: p.roomMm }))); } }} />
      <NumberField label="Teeth" unit="" integer value={p.teeth} min={wheel ? G.limits.teeth[0] : p.form === 'ring' ? G.limits.ringTeeth[0] : G.limits.rackTeeth[0]} max={200} step={1} slider={p.form === 'ring' ? [24, 80] : p.form === 'rack' ? [3, 40] : [8, 60]} disabled={locked} testId="gear-teeth" onCommit={(v) => put({ teeth: v }, 'teeth')} />
      <div className="mech-row">
        <span className="field-label">Tooth size</span>
        <Choice label="Tooth size" of={SIZES} now={p.moduleMm as (typeof SIZES)[number]} words={String} disabled={locked} id="gear-size" onPick={(moduleMm) => put({ moduleMm, roomMm: Math.min(p.roomMm, 0.1 * moduleMm) })} />
        <HelpMark name="About the tooth size">Gears that run together need the same tooth size. It is also called module. A gear is about as wide as its teeth times this number, in mm. Larger teeth are stronger and print better. The shape comes from: {GEAR_SOURCES}.</HelpMark>
      </div>
      <NumberField label="Thickness" value={p.wideMm} min={G.limits.wideMm[0]} max={G.limits.wideMm[1]} step={1} slider={[2, 30]} disabled={locked} testId="gear-wide" onCommit={(wideMm) => put({ wideMm }, 'wide')} />
      <div className="mech-row">
        <span className="field-label">Teeth run</span>
        <Choice label="Teeth run" of={Object.keys(GEAR_SLANTS) as GearSlant[]} now={p.slant} words={(s) => GEAR_SLANTS[s]} disabled={locked} id="gear-slant" onPick={(slant) => put({ slant, ...(slant !== 'straight' && { slantDeg: G.slantDeg[slant] }) })} />
        <HelpMark name="Which teeth?">Straight teeth are the simplest. Slanted ones run more quietly, but push the gear along its shaft. Arrow teeth run quietly and stay in place. Both gears need the same kind.</HelpMark>
      </div>
      {wheel && (
        <>
          <div className="mech-row">
            <span className="field-label">Hole</span>
            <Choice label="Hole" of={(Object.keys(GEAR_HOLES) as GearHole[]).filter((h) => h !== 'key' || p.hole === 'key' || shaftHasKey(shaft))} now={p.hole} words={(h) => GEAR_HOLES[h]} disabled={locked} id="gear-hole" onPick={(h) => put({ ...holeFor(h, shaft), ...(h === 'none' && hubFor(p, false)) })} />
          </div>
          {p.hole !== 'none' && (
            <div className="mech-row">
              <span className="field-label">Shaft</span>
              <Choice label="Shaft, mm" of={SHAFTS} now={shaft as (typeof SHAFTS)[number]} words={String} disabled={locked} id="gear-shaft" onPick={(s) => put(holeFor(p.hole, s))} />
              <HelpMark name="About the hole">The width of the shaft in mm. The hole is made {G.print.holeRoomMm} mm wider, because printed holes come out narrow. That is a first value, not proven in a print yet. {p.hole === 'flat' ? 'The flat side is that of common small motors with a 5 mm shaft; measure yours.' : 'A groove for a key can be chosen for shafts over 6 mm.'}</HelpMark>
            </div>
          )}
          {p.hole !== 'none' && <label className="check"><input type="checkbox" checked={p.screwMm > 0} disabled={locked} data-testid="gear-hub" onChange={(e) => put(hubFor(p, e.target.checked))} /> Collar with a screw <HelpMark name="What is the collar for?">An M3 screw goes in from the side and holds the shaft. It cuts its own thread.</HelpMark></label>}
        </>
      )}
      {gearFine(p, nozzleMm) && <div className="notice issue issue-warning" data-testid="gear-fine"><p>Teeth this small are hard to print with a {nozzleMm} mm nozzle. {p.moduleMm < fineFor(nozzleMm) ? `Tooth size ${fineFor(nozzleMm)} and larger comes out better.` : 'Their tops are thinner than one line. More teeth come out better.'}</p></div>}
      {gearUndercut(p) && <div className="notice issue issue-warning" data-testid="gear-undercut"><p>The feet of these teeth are thin and may break.</p><button type="button" className="btn btn-small" disabled={locked} onClick={() => put({ shift: usualShift(p) })}>Make them stronger</button></div>}
      {wrong && <div className="notice issue issue-error" role="alert" data-testid="gear-wrong"><p>{L.text(wrong)}</p></div>}

      <p className="mech-head">A gear that fits</p>
      {wheel && <Choice label="Kind of the second gear" of={FORMS} now={form} words={(f) => GEAR_FORMS[f]} id="gear-second" onPick={(f) => { setSecond(f); setMany(null); }} />}
      <NumberField label="Its teeth" unit="" integer value={teeth} min={form === 'wheel' ? G.limits.teeth[0] : form === 'ring' ? G.limits.ringTeeth[0] : G.limits.rackTeeth[0]} max={200} step={1} testId="gear-other-teeth" onCommit={setMany} />
      {why && <p className="hint" data-testid="gear-pair-why">{why.why}{why.fits !== null && <> <button type="button" className="btn btn-small" data-testid="gear-fits" onClick={() => setMany(why.fits)}>Take {why.fits}</button></>}</p>}
      {pair && (
        <p className="hint" data-testid="gear-pair">
          {form === 'rack' || p.form === 'rack' ? <>One turn moves the bar {L.len(Math.PI * (form === 'rack' ? p : other).teeth * p.moduleMm / (p.slant === 'straight' ? 1 : Math.cos(p.slantDeg * Math.PI / 180)), 1)}. From the shaft to the middle of its teeth: </> : <>{teeth === p.teeth ? 'It turns as fast.' : teeth > p.teeth ? `It turns ${times(teeth / p.teeth)} times slower.` : `It turns ${times(p.teeth / teeth)} times faster.`} From shaft to shaft: </>}
          <strong data-testid="gear-apart">{L.len(pair.apartMm, 2)}</strong>
          {pair.note && ' ' + L.text(pair.note)}
          {pair.overlap < G.overlap.good && ' With so few teeth it runs a little roughly.'}
        </p>
      )}
      <Choice label="Where it goes" of={['beside', 'runs'] as const} now={runs ? 'runs' : 'beside'} words={(w) => (w === 'runs' ? 'As they turn' : 'Apart, to print')} id="gear-place" onPick={(w) => setRuns(w === 'runs')} />
      {runs && <p className="hint">Good to look at and to build around. To print them, move them apart, or they come out as one piece.</p>}
      <button type="button" className="btn" disabled={!pair} data-testid="gear-add" onClick={add}>Add this gear</button>

      <button type="button" className="btn btn-small hole-own" aria-expanded={own} data-testid="mech-own" onClick={() => setOwn(!own)}>{own ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} Own numbers</button>
      {own && (
        <>
          <NumberField label="Tooth size" unit="" value={p.moduleMm} min={G.limits.module[0]} max={G.limits.module[1]} step={0.25} disabled={locked} testId="gear-module" onCommit={(moduleMm) => put({ moduleMm }, 'module')} />
          <NumberField label="Room" description="How far each side of each tooth stands back. More when they run stiffly, less when they rattle." value={p.roomMm} min={0} max={G.limits.roomMm[1]} step={0.01} disabled={locked} testId="gear-room" onCommit={(roomMm) => put({ roomMm }, 'room')} />
          {p.slant !== 'straight' && <NumberField label="Lean of the teeth" unit="°" value={p.slantDeg} min={G.limits.slantDeg[0]} max={G.limits.slantDeg[1]} step={1} disabled={locked} testId="gear-lean" onCommit={(slantDeg) => put({ slantDeg }, 'lean')} />}
          {wheel && p.hole !== 'none' && <NumberField label="Hole width" value={p.holeMm} min={G.limits.holeMm[0]} max={G.limits.holeMm[1]} step={0.1} disabled={locked} testId="gear-hole-wide" onCommit={(holeMm) => put({ holeMm }, 'hole')} />}
          {wheel && p.hole === 'flat' && <NumberField label="At the flat side" description="From the flat side to the round one across" value={p.flatMm} min={1} max={p.holeMm} step={0.1} disabled={locked} testId="gear-flat" onCommit={(flatMm) => put({ flatMm }, 'flat')} />}
          {wheel && p.hubHighMm > 0 && <NumberField label="Collar height" value={p.hubHighMm} min={1} max={G.limits.hubHighMm[1]} step={1} disabled={locked} testId="gear-hub-high" onCommit={(hubHighMm) => put({ hubHighMm }, 'hubHigh')} />}
          {wheel && p.hubHighMm > 0 && <NumberField label="Collar width" value={p.hubMm} min={2} max={300} step={1} disabled={locked} testId="gear-hub-wide" onCommit={(hubMm) => put({ hubMm }, 'hub')} />}
          {!wheel && <NumberField label={p.form === 'rack' ? 'Back' : 'Rim'} description={p.form === 'rack' ? 'Behind the teeth' : 'Outside the teeth'} value={p.rimMm} min={G.limits.rimMm[0]} max={G.limits.rimMm[1]} step={1} disabled={locked} testId="gear-rim" onCommit={(rimMm) => put({ rimMm }, 'rim')} />}
        </>
      )}
    </div>
  );
}
