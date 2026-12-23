/** What holds the parts together once they are cut (CX-57): one connector for all joints, or another for one of them. */
import { Download, Magnet as MagnetIcon, Puzzle, RotateCw } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PegShape } from '@charm-studio/mesh';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { ConnectorPictures, TaperSliders } from './Connectors';
import { chooseMagnet, gluedNow, hasSeat, useMagnets } from './magnetActions';
import { GluedNow, MagnetJoint, MagnetsForAll } from './MagnetPanel';
import { magnetLine, type JointMagnets } from './magnets';
import { chooseJoints, choiceFor, jointKey, kindOf, partNamed, pickPegJoint, saveTestPiece, setAllJoints, setPegJoint, setPegs, taperStart, useModel, type Joined, type ModelState } from './model';
import { isMagnet, type JoinKind } from './recipe';

type Joint = Joined['joints'][number];
const D = splitterDefaults.pegs, two = (v: number): number => Math.round(v * 100) / 100;
const NONE_HERE = { 'no-room': 'there is too little room, or no flat face', around: 'one lies around the other', held: 'other parts hold them already', lock: 'with one here the parts could not be put together', seated: 'it has a taper of its own', off: 'you chose none' } as const;
/** Shapes a peg had in splits from before; they are kept, and not offered any more. */
const SHAPES: Record<PegShape, string> = { square: 'square peg', round: 'round peg', hex: 'six-sided peg', d: 'D-shaped peg' };

/** The connector a joint has now; what was chosen when it has none for want of room. Null: magnets. */
function kindNow(s: Pick<ModelState, 'pegs'>, j: Joint): JoinKind | null {
  const chosen = s.pegs.joints?.[jointKey(...j.between)];
  if (isMagnet(chosen)) return null;
  return j.built?.kind ?? (j.pegs ? 'peg' : kindOf(chosen) ?? (j.why === 'seated' ? 'taper' : 'none'));
}
/** The one that all joints have, or null. Those that need none of their own do not count. */
function kindOfAll(s: ModelState, joints: readonly Joint[]): JoinKind | null {
  if (!s.pegs.on) return 'none';
  const kinds = new Set(joints.filter((j) => j.why !== 'held' && j.why !== 'seated').map((j) => kindNow(s, j)));
  return kinds.size > 1 ? null : kinds.size ? [...kinds][0]! : s.pegs.joints ? null : (s.pegs.all ?? 'peg');
}
function lineOf(j: Joint, len: (v: number, d?: number) => string, name: (key: string) => string): string {
  if (j.built) return `On ${name(j.built.on)}: ` + (j.built.kind === 'taper' ? `taper, ${len(j.built.lengthMm, 1)} high` : `${j.built.count === 1 ? 'one' : j.built.count} ${j.built.kind === 'pin' ? 'round pin' : 'square peg'}${j.built.count === 1 ? '' : 's'}, ${len(j.built.widthMm, 1)} wide`);
  if (j.peg) return `${j.pegs === 1 ? 'One' : j.pegs} loose ${SHAPES[j.peg.shape]}${j.pegs === 1 ? '' : 's'}, ${len(j.peg.widthMm, 1)} wide`;
  return j.why === 'seated' ? 'Its own taper, made with the cut' : `None: ${NONE_HERE[j.why ?? 'no-room']}`;
}

export function JointsSection() {
  const L = useLengths(), s = useModel(), { now, pegs, joined, pegProblem, busy } = s, last = useMagnets((m) => m.last);
  if (now.parts.length < 2) return null;
  const mine = joined?.now === now ? joined : null, count = mine?.pegs.length ?? 0;
  // While they are worked out again the joints stay in the list as they were, and what is open stays open.
  const { joints, magnets } = mine ?? (last?.now === now && !pegProblem ? last : { joints: [], magnets: [] }), held = mine?.magnets.filter((m) => m.pairs.length).length ?? 0, built = mine?.joints.filter((j) => j.built).length ?? 0;
  const found = [count > 0 && `${count} loose ${count === 1 ? 'peg' : 'pegs'}, saved with the parts as one file.`, built > 0 && `Pegs, pins or a taper in ${built} ${built === 1 ? 'joint' : 'joints'}.`, held > 0 && `Magnets in ${held} ${held === 1 ? 'joint' : 'joints'}.`].filter(Boolean).join(' ');
  return (
    <Section kind="shape" icon={Puzzle} title="Connectors" id="model-pegs">
      <span className="field-label">For all joints</span>
      <ConnectorPictures value={kindOfAll(s, joints)} disabled={!!busy} label="Connector for all joints" testId="join-all" onChoose={setAllJoints} />
      {!pegs.on ? <p className="hint">The parts have flat faces that are glued as they are. Choose a connector to line them up.</p> : (
        <>
          <p className="hint" role="status" data-testid="pegs-found">{pegProblem ?? (!mine ? 'Looking where connectors fit…' : found || 'No place has room for a connector.')}</p>
          <GluedNow mine={mine} />
          {joints.length > 0 && <JointList joints={joints} magnets={magnets} ready={!!mine} />}
          <details className="more-options">
            <summary data-testid="joins-more">More options</summary>
            <NumberField label="Room around a peg or pin, each side" value={pegs.gapMm} min={D.gapRangeMm[0]} max={D.gapRangeMm[1]} step={0.05} disabled={!!busy} testId="pegs-gap" onCommit={(v) => setPegs({ gapMm: v })} />
            <p className="hint">This fit has not been print-tested yet. The test piece has six holes, from {L.len(D.testGapsMm[0], 2)} (one dot) to {L.len(D.testGapsMm.at(-1)!, 2)} (six dots). Type the one that fits best above.</p>
            <button type="button" className="btn" disabled={!!busy} data-testid="pegs-test" onClick={() => void saveTestPiece()}><Download aria-hidden /> Save the test piece</button>
            <MagnetsForAll mine={mine} chosen={magnets.length > 0} />
          </details>
        </>
      )}
    </Section>
  );
}

/** Where the parts meet, each with what holds it. A click on one, or on a peg in the view, opens it to choose another connector. */
function JointList({ joints, magnets, ready }: { joints: readonly Joint[]; magnets: readonly JointMagnets[]; /** False while they are worked out again. */ ready: boolean }) {
  const L = useLengths(), s = useModel(), { pegs, pegPick } = s, name = (key: string): string => { const p = s.now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : ''; };
  // Magnets chosen for two parts that do not meet here any more are said too.
  const lost = magnets.filter((m) => !joints.some((j) => jointKey(...j.between) === jointKey(...m.between)));
  return (
    <div className="peg-joints">
      <span className="field-label">For one joint</span>
      <p className="hint">Click a joint to change it.</p>
      <ul data-testid="peg-joints" aria-busy={!ready}>
        {[...joints, ...lost.map((m): Joint => ({ between: m.between, pegs: 0, why: 'no-room', at: m.at, loose: [] }))].map((j) => {
          const key = jointKey(...j.between), open = key === pegPick, hand = pegs.joints?.[key];
          const magnet = magnets.find((m) => jointKey(...m.between) === key), changed = isMagnet(hand) !== !!magnet && !ready;
          return (
            <li key={key} className={open ? 'on' : ''}>
              <button type="button" className="peg-joint" aria-expanded={open} data-testid="peg-joint" onClick={() => pickPegJoint(open ? null : key)}>
                <span>{name(j.between[0])} and {name(j.between[1])}</span>
                <small>{changed ? 'Working it out…' : magnet ? magnetLine(magnet, j.pegs || (j.built?.count ?? 0), j.why) : lineOf(j, L.len, name)}{hand ? ' · set for this joint' : ''}</small>
              </button>
              {open && <JointPanel joint={j} jointKey={key} magnet={magnet} ready={ready} name={name} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function JointPanel({ joint: j, jointKey: key, magnet, ready, name }: { joint: Joint; jointKey: string; magnet: JointMagnets | undefined; ready: boolean; name: (key: string) => string }) {
  const L = useLengths(), s = useModel(), size = useMagnets((m) => m.size), { pegs, busy } = s, chosen = pegs.joints?.[key], hand = isMagnet(chosen) ? undefined : chosen, blocked = !!busy;
  // While it is worked out again the choice shows at once.
  const kind = !ready && chosen ? kindOf(chosen) : kindNow(s, j), pin = j.built?.kind === 'pin' ? j.built : undefined, peg = j.built?.kind === 'peg' ? { widthMm: j.built.widthMm, depthMm: j.built.lengthMm } : j.peg, own = kind === 'taper' && !j.built && j.why === 'seated';
  const choose = (k: JoinKind): void => {
    // An eye goes back to the taper that its cut gave it.
    if (k === 'taper' && (j.why === 'seated' || hasSeat(s, key))) return chooseJoints({ [key]: null });
    chooseJoints({ [key]: choiceFor(k) });
  };
  const start = taperStart(s), smaller = j.smaller;
  return (
    <div className="peg-panel" data-testid="peg-panel">
      <ConnectorPictures value={kind} disabled={blocked} label="Connector for these two parts" testId="join-one" onChoose={choose} />
      {isMagnet(chosen) ? <MagnetJoint jointKey={key} choice={chosen} found={ready ? magnet : undefined} joint={{ pegs: j.pegs || (j.built?.count ?? 0), why: j.why }} glued={ready && magnet?.hold ? gluedNow(s, s.joined?.joints ?? [], s.joined?.magnets ?? []).find((g) => jointKey(...g.between) === key) : undefined} /> : (
        <>
          {own ? <p className="hint">Its own taper was made with the cut, and it needs no other connector.</p>
            : kind === 'taper' ? <TaperSliders of={key} shape={{ ...start, ...j.built?.shape, ...hand?.taper }} start={start} disabled={blocked} testId="joint-taper" onKeep={(taper) => setPegJoint(key, { mode: 'taper', taper })} /> : null}
          {ready && !!j.peg && (pegs.layout ?? 1) >= 5 && <p className="hint" role="status" data-testid="peg-loose">This peg is a loose piece to glue in: on both parts it would be on the side that the part is printed on.</p>}
          {ready && !own && !j.built && !j.peg && <p className="hint" role="status" data-testid="joint-none">Nothing here: {NONE_HERE[j.why ?? 'no-room']}.</p>}
          {smaller && (j.peg || j.built) && (
            <p className="hint" role="status" data-testid="peg-smaller">
              {smaller.widthMm !== undefined && `${L.len(smaller.widthMm, 1)} wide does not fit here, so it is ${L.len((j.peg ?? j.built)!.widthMm, 1)}: the widest that fits. `}
              {smaller.coverShare !== undefined && `A size of ${Math.round(100 * smaller.coverShare)} % does not fit here, so it is ${Math.round(100 * (j.built?.shape?.coverShare ?? 0))} %. `}
              {smaller.depthMm !== undefined && `It cannot go ${L.len(smaller.depthMm, 1)} deep, so it goes ${L.len(j.peg?.depthMm ?? j.built!.lengthMm, 1)}: the deepest that fits.`}
            </p>
          )}
        </>
      )}
      <details className="more-options">
        <summary data-testid="joint-more">More options</summary>
        {kind === 'peg' && peg && (
          <>
            <NumberField label="Width" value={two(peg.widthMm)} min={1} max={60} step={0.5} slider={D.hand.widthMm} disabled={blocked} testId="peg-width" onCommit={(widthMm) => setPegJoint(key, { widthMm })} />
            <NumberField label="Length" value={two(peg.depthMm)} min={1} max={60} step={0.5} slider={D.hand.depthMm} disabled={blocked} testId="peg-depth" onCommit={(depthMm) => setPegJoint(key, { depthMm })} />
          </>
        )}
        {kind === 'pin' && pin && (
          <>
            <NumberField label="Width" value={two(pin.widthMm)} min={D.hand.pinWidthMm[0]} max={D.hand.pinWidthMm[1]} step={0.5} slider={D.hand.pinWidthMm} disabled={blocked} testId="pin-width" onCommit={(widthMm) => setPegJoint(key, { mode: 'pin', widthMm })} />
            <NumberField label="Length" value={two(pin.lengthMm)} min={D.hand.pinLongMm[0]} max={D.hand.pinLongMm[1]} step={0.5} slider={D.hand.pinLongMm} disabled={blocked} testId="pin-length" onCommit={(depthMm) => setPegJoint(key, { mode: 'pin', depthMm })} />
          </>
        )}
        {j.built && (
          <label className="field long-choice"><span>{{ peg: 'The peg is on', pin: 'The pins are on', taper: 'The taper is on' }[j.built.kind]}</span>
            <select value={j.built.on} disabled={blocked} data-testid="joint-on" onChange={(e) => setPegJoint(key, { mode: j.built!.kind === 'peg' ? 'on' : j.built!.kind, on: e.target.value })}>
              {j.between.map((k) => <option key={k} value={k}>{name(k)}</option>)}
            </select>
          </label>
        )}
        {!isMagnet(chosen) && <button type="button" className="btn" disabled={blocked} data-testid="joint-magnet" onClick={() => chooseMagnet(key, size)}><MagnetIcon aria-hidden /> Use magnets here</button>}
        <button type="button" className="btn" disabled={blocked || !chosen} data-testid="peg-auto" onClick={() => setPegJoint(key, null)}><RotateCw aria-hidden /> Back to automatic</button>
      </details>
    </div>
  );
}
