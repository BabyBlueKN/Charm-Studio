/** What holds the parts together once they are cut (CX-57): one connector for all joints, or another for one of them. */
import { useState } from 'react';
import { flatBackWords } from './clean';
import { Download, Eye, Magnet as MagnetIcon, Puzzle, RotateCw, Ruler } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import type { PegShape } from '@charm-studio/mesh';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { JointDrawing } from './JointDrawing';
import { ConnectorPictures, JoinSliders, SmallerNote } from './Connectors';
import { openFitTest } from './fitTest';
import { chooseMagnet, gluedNow, hasSeat, useMagnets } from './magnetActions';
import { GluedNow, MagnetJoint, MagnetsForAll } from './MagnetPanel';
import { magnetLine, type JointMagnets } from './magnets';
import { chooseJoints, choiceFor, jointKey, kindOf, partNamed, pickPegJoint, saveTestPiece, setAllJoints, setPegJoint, slantBack, setPegs, steadyNow, taperAllJoints, tiltNow, useModel, type Joined, type ModelState } from './model';
import { tapered } from './clean';
import { EyeSection, eyeLine } from './EyeSection';
import { otherEye } from './otherEye';
import { flatBetween, isEye, isHand, isMagnet, slantedCuts, type JoinKind } from './recipe';
import { whyHeld } from './heldWords';

type Joint = Joined['joints'][number];
const D = splitterDefaults.pegs, D_FLAT = splitterDefaults.flatEnough;
const NONE_HERE = { 'no-room': 'there is too little room, or no flat face', around: 'one lies around the other', held: 'other parts hold them already', lock: 'with one here the parts could not be put together', seated: 'it has a taper of its own', off: 'you chose none', small: 'it is small, so it is glued on', locked: 'one of the two is locked', plain: 'flat' } as const;
/** Why this connector, by what it does to the printing of the two parts. */
const PRINTS = { flat: 'flat, no support under it', up: 'points up, needs no support', side: 'at the side, needs little support', loose: 'so both parts lie flat', lifts: 'needs support' } as const;
/** Shapes a peg had in splits from before; they are kept, and not offered any more. */
const SHAPES: Record<PegShape, string> = { square: 'square peg', round: 'round peg', hex: 'six-sided peg', d: 'D-shaped peg' };

/** The connector a joint has now; what was chosen when it has none for want of room. Null: magnets. */
function kindNow(s: Pick<ModelState, 'pegs'>, j: Joint): JoinKind | null {
  const chosen = s.pegs.joints?.[jointKey(...j.between)];
  if (isMagnet(chosen)) return null;
  return j.built?.kind ?? (j.pegs ? 'peg' : kindOf(chosen) ?? (j.why === 'seated' || j.why === 'plain' ? 'taper' : 'none'));
}
/** The one that all joints have, or null. Those that need none of their own do not count. */
function kindOfAll(s: ModelState, joints: readonly Joint[]): JoinKind | null {
  if (!s.pegs.on) return s.now.parts.every((p) => p.flats) ? 'taper' : 'none';
  const kinds = new Set(joints.filter((j) => j.why !== 'held' && j.why !== 'seated' && j.why !== 'small').map((j) => kindNow(s, j)));
  return kinds.size > 1 ? null : kinds.size ? [...kinds][0]! : s.pegs.joints ? null : (s.pegs.all ?? 'peg');
}
/** Why it is held like this, by its real size, for behind the "?". */
function whyWords(j: Joint, len: (v: number, d?: number) => string, parts: ModelState['now']['parts']): string | null {
  return whyHeld(j, len, j.why !== 'seated' ? null : flatWords(j, parts) ? 'flat' : 'taper');
}
/** A deep flat back that needs support: the part, and whether its cut can be made again with a slanted one. A back never leans by itself (owner, 2026-12-27). */
function mayLean(s: Pick<ModelState, 'now' | 'rest'>, j: Joint): { key: string; can: boolean } | null {
  const p = j.why === 'seated' ? s.now.parts.find((q) => j.between.includes(q.key) && q.clean?.connectors.some((c) => c.flat === 'deep' && !c.leanDeg)) : undefined;
  return p && (p.clean!.supportMm3 ?? 0) > D_FLAT.littleMm3 ? { key: p.key, can: !s.rest.length && !!slantedCuts(s.now.cuts, p.key) } : null;
}
/** The flat back that a small part got with its cut, in words; null for any other seat. */
function flatWords(j: Joint, parts: ModelState['now']['parts']): string | null {
  const clean = j.why === 'seated' ? parts.find((p) => j.between.includes(p.key) && p.clean?.connectors.some((c) => c.flat))?.clean : undefined, back = flatBackWords(clean);
  return back && `${back}, ${(clean!.supportMm3 ?? 0) <= D_FLAT.littleMm3 ? 'prints without support' : 'needs little support'}`;
}
function lineOf(j: Joint, len: (v: number, d?: number) => string, name: (key: string) => string, parts: ModelState['now']['parts']): string {
  const said = baseLine(j, len, name), flat = flatWords(j, parts);
  return flat ?? (j.why === 'small' ? (j.prints ? 'Glued on flat, no support under it' : 'Small, so it is glued on without a peg') : j.prints && (j.built || j.peg) ? `${said}, ${PRINTS[j.prints]}` : said);
}
function baseLine(j: Joint, len: (v: number, d?: number) => string, name: (key: string) => string): string {
  if (j.eye) return eyeLine(j.eye, len);
  if (j.built) return `On ${name(j.built.on)}: ` + (j.built.kind === 'taper' ? `taper, ${len(j.built.lengthMm, 1)} high` : `${j.built.count === 1 ? 'one' : j.built.count} ${j.built.kind === 'pin' ? 'round pin' : 'square peg'}${j.built.count === 1 ? '' : 's'}, ${len(j.built.widthMm, 1)} wide`);
  if (j.peg) return `${j.pegs === 1 ? 'One' : j.pegs} loose ${SHAPES[j.peg.shape]}${j.pegs === 1 ? '' : 's'}, ${len(j.peg.widthMm, 1)} wide`;
  if (j.why === 'plain') return 'Taper from the seam, then flat. Click to add holes for loose pegs';
  return j.why === 'seated' ? 'Its own taper, made with the cut' : `None: ${NONE_HERE[j.why ?? 'no-room']}`;
}

export function JointsSection() {
  const s = useModel(), { now, pegs, joined, pegProblem, busy } = s, last = useMagnets((m) => m.last);
  if (now.parts.length < 2) return null;
  const mine = joined?.now === now ? joined : null, count = mine?.pegs.length ?? 0;
  // While they are worked out again the joints stay in the list as they were, and what is open stays open.
  const { joints, magnets } = mine ?? (last?.now === now && !pegProblem ? last : { joints: [], magnets: [] }), held = mine?.magnets.filter((m) => m.pairs.length).length ?? 0, built = mine?.joints.filter((j) => j.built).length ?? 0, balls = mine?.joints.filter((j) => j.eye?.made && j.eye.ballMm).length ?? 0;
  const found = [count > 0 && `${count} loose ${count === 1 ? 'peg' : 'pegs'}, saved with the parts as one file.`, built > 0 && `Pegs, pins or a taper in ${built} ${built === 1 ? 'joint' : 'joints'}.`, held > 0 && `Magnets in ${held} ${held === 1 ? 'joint' : 'joints'}.`, balls > 0 && `${balls === 1 ? '1 eye is a ball' : `${balls} eyes are balls`}.`].filter(Boolean).join(' ');
  return (
    <Section kind="shape" icon={Puzzle} title="Connectors" id="model-pegs" help={helpLines('For all joints: one connector for every place where two parts meet.', 'For one joint: click it in the list, or its peg in the picture, to change only that one.', 'A peg is square, a round pin comes in twos where there is room, so that the parts cannot turn. A taper is the shape of the cut itself: it goes in at a slant from the seam and then is flat, so the parts center themselves and need no peg. The cuts are made again for it, and one with no room for it keeps what it has. None: two flat faces, held by glue alone.')}>
      <span className="field-label">For all joints</span>
      <ConnectorPictures value={kindOfAll(s, joints)} disabled={!!busy} label="Connector for all joints" testId="join-all" onChoose={(k) => (k === 'taper' ? void taperAllJoints() : setAllJoints(k))} />
      {!pegs.on ? (
        <>
          <p className="hint">{now.parts.every((p) => p.flats) ? 'Tapers from the seam to a flat face, no pegs.' : 'Flat faces, glued as they are.'}</p>
          {now.parts.some((p) => p.flats) && <button type="button" className="btn" disabled={!!busy} data-testid="joints-holes" onClick={() => setPegs({ on: true })}><Puzzle aria-hidden /> Add holes for loose pegs</button>}
          {now.parts.some((p) => tapered(p.clean)) && <button type="button" className="btn" disabled={!!busy} data-testid="joints-eyes" onClick={() => setPegs({ on: true })}><Eye aria-hidden /> Choose for each joint, also ball eyes</button>}
        </>
      ) : (
        <>
          <p className="hint" role="status" data-testid="pegs-found">{pegProblem ?? (!mine ? 'Looking where connectors fit…' : found || (joints.length > 0 && joints.every((j) => j.why === 'small' || flatWords(j, now.parts)) ? 'Small parts: flat and glued, no connector needed.' : joints.some((j) => j.why === 'plain') ? 'Flat faces, no pegs yet. Click a joint below to choose 1, 2 or 3 holes.' : 'No place has room for a connector.'))} <HelpMark name="How do the parts close?" testId="joint-room-help"><JointDrawing /><span className="help-line">The seam you see closes first. There is a little room behind it, also for glue.</span></HelpMark></p>
          <GluedNow mine={mine} />
          {joints.length > 0 && <JointList joints={joints} magnets={magnets} ready={!!mine} />}
          <details className="more-options">
            <summary data-testid="joins-more">Room, test piece and magnets</summary>
            <NumberField label="Room around a peg" description="Around a peg or a pin, on each side." value={pegs.gapMm} min={D.gapRangeMm[0]} max={D.gapRangeMm[1]} step={0.05} disabled={!!busy} testId="pegs-gap" onCommit={(v) => setPegs({ gapMm: v })} />
            <button type="button" className="btn" data-testid="pegs-test" onClick={openFitTest}><Ruler aria-hidden /> Test how tight it fits</button>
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
  // They come by the size of their faces, which a choice changes: the list stays as it was shown, so that nothing moves away from the mouse.
  const all = [...joints, ...lost.map((m): Joint => ({ between: m.between, pegs: 0, why: 'no-room', at: m.at, loose: [] }))], keys = all.map((j) => jointKey(...j.between)), [order, setOrder] = useState(keys);
  const same = order.length === keys.length && keys.every((k) => order.includes(k)), listed = same ? [...all].sort((a, b) => order.indexOf(jointKey(...a.between)) - order.indexOf(jointKey(...b.between))) : all;
  if (!same) setOrder(keys);
  return (
    <div className="peg-joints">
      <span className="field-label">For one joint</span>
      <ul data-testid="peg-joints" aria-busy={!ready}>
        {listed.map((j) => {
          const key = jointKey(...j.between), open = key === pegPick, hand = pegs.joints?.[key];
          const magnet = magnets.find((m) => jointKey(...m.between) === key), changed = (isMagnet(hand) !== !!magnet || isEye(hand) !== !!j.eye || (isEye(hand) && hand.eye !== j.eye?.asked)) && !ready;
          return (
            <li key={key} className={open ? 'on' : ''}>
              <button type="button" className="peg-joint" aria-expanded={open} data-testid="peg-joint" onClick={() => pickPegJoint(open ? null : key)}>
                <span>{name(j.between[0])} and {name(j.between[1])}</span>
                <small>{changed ? 'Working it out…' : magnet ? magnetLine(magnet, j.pegs || (j.built?.count ?? 0), j.why) : lineOf(j, L.len, name, s.now.parts)}{hand ? ' · set for this joint' : ''}</small>
              </button>
              {open && <JointPanel joint={j} jointKey={key} magnet={magnet} ready={ready} name={name} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** How many holes for loose pegs a flat face has: they line the parts up and keep them from turning, and nothing stands on the face (owner, 2026-12-28). */
function PegHoles({ now, disabled, onChoose }: { now: number; disabled: boolean; onChoose: (n: 0 | 1 | 2 | 3) => void }) {
  return (
    <div className="field"><span className="field-label">Holes for loose pegs</span>
      <div className="segmented" role="group" aria-label="Holes for loose pegs">
        {([0, 1, 2, 3] as const).map((n) => <button key={n} type="button" className={n === now ? 'on' : ''} aria-pressed={n === now} disabled={disabled} data-testid={`peg-holes-${n}`} onClick={() => onChoose(n)}>{n || 'None'}</button>)}
      </div>
    </div>
  );
}
/** Whether that part lies tilted on its own support, which was made for it with its connectors. */
const holdsItUp = (s: ReturnType<typeof useModel.getState>, key: string): boolean => { const t = s.lay.on ? tiltNow(s, key) : null; return t ? !t.slicerToo && !t.looseSpots : s.lay.on && steadyNow(s, key)?.what === 'own'; };
function JointPanel({ joint: j, jointKey: key, magnet, ready, name }: { joint: Joint; jointKey: string; magnet: JointMagnets | undefined; ready: boolean; name: (key: string) => string }) {
  const L = useLengths();
  const s = useModel(), size = useMagnets((m) => m.size), { pegs, busy } = s, chosen = pegs.joints?.[key], hand = isHand(chosen) ? chosen : undefined, blocked = !!busy;
  // While it is worked out again the choice shows at once.
  const kind = !ready && chosen ? kindOf(chosen) : kindNow(s, j), made = ready && !isMagnet(chosen) ? j.made?.ask ?? null : null, flat = flatBetween(s.now.parts, j.between), own = kind === 'taper' && !j.built && (j.why === 'seated' || flat), leans = ready ? mayLean(s, j) : null;
  const choose = (k: JoinKind): void => {
    // An eye, or a joint that is flat behind its taper, goes back to the taper that its cut gave it.
    if (k === 'taper' && (j.why === 'seated' || flat || hasSeat(s, key))) return chooseJoints({ [key]: null });
    chooseJoints({ [key]: choiceFor(k) });
  };
  const all = s.now?.parts ?? [], cutOut = (k: string): boolean => all.some((p) => k.split('|').includes(p.key) && tapered(p.clean)), eye = j.why === 'seated' || isEye(chosen) || cutOut(key);
  const beside = eye ? otherEye((s.joined?.joints ?? []).filter((o) => o.why === 'seated' || cutOut(jointKey(...o.between))), all, key) : null, other = beside && JSON.stringify(pegs.joints?.[beside]) !== JSON.stringify(chosen) ? beside : null;
  // Nothing is measured with magnets, nor where nothing fits.
  const sliders = kind && kind !== 'none' && !own && (!ready || made?.kind === kind) ? kind : null, fit = made && (made.kind === 'peg' || made.kind === 'pin') ? { kind: made.kind, widthMm: made.widthMm, gapMm: made.gapMm, ...(made.kind === 'peg' && j.peg && { shape: j.peg.shape }) } : null;
  return (
    <div className="peg-panel" data-testid="peg-panel">
      <ConnectorPictures value={kind} disabled={blocked} label="Connector for these two parts" testId="join-one" onChoose={choose} />
      {!isMagnet(chosen) && !j.built && flat && <PegHoles now={kind === 'peg' ? hand?.count ?? (j.pegs || 1) : 0} disabled={blocked} onChoose={(n) => setPegJoint(key, n ? { mode: 'on', count: n } : { mode: 'off', count: undefined })} />}
      {isMagnet(chosen) ? <MagnetJoint jointKey={key} choice={chosen} found={ready ? magnet : undefined} joint={{ pegs: j.pegs || (j.built?.count ?? 0), why: j.why }} glued={ready && magnet?.hold ? gluedNow(s, s.joined?.joints ?? [], s.joined?.magnets ?? []).find((g) => jointKey(...g.between) === key) : undefined} /> : (
        <>
          {own ? <p className="hint" role="status" data-testid="own-seat">{ready && j.eye ? j.eye.text : isEye(chosen) ? 'Working it out…' : `${flatWords(j, s.now.parts) ?? 'Its own taper was made with the cut, and it needs no other connector'}.`}</p>
            : sliders ? <JoinSliders key={sliders} of={key} kind={sliders} made={made} hand={hand ?? {}} smaller={ready ? j.smaller : undefined} disabled={blocked} testId={`joint-${sliders}`} /> : null}
          {ready && !!j.peg && (pegs.layout ?? 1) >= 5 && <p className="hint" role="status" data-testid="peg-loose">This peg is a loose piece to glue in: on both parts it would be on the side that the part is printed on.</p>}
          {leans && (
            <>
              <p className="hint" role="status" data-testid="joint-leans">Its flat back needs a little support. With a slanted back it may need none, and the front gets smoother, but it takes longer to print.</p>
              {leans.can && <button type="button" className="btn" disabled={blocked} data-testid="joint-slant" onClick={() => void slantBack(leans.key)}>Make it with a slanted back</button>}
            </>
          )}
          {ready && !!j.size?.flat && (j.built ? j.built.kind !== 'taper' : j.pegs > 0) && <p className="hint" role="status" data-testid="joint-tiny">A {j.built?.kind === 'pin' ? 'pin' : 'peg'} this small often prints badly. Flat and glued is better.</p>}
          {ready && !own && !j.built && !j.peg && j.why === 'small' && <p className="hint" role="status" data-testid="joint-small">A small part lies flat to print and is glued on. A peg would lift it off the plate.</p>}
          {ready && !own && !j.built && !j.peg && j.why !== 'small' && <p className="hint" role="status" data-testid="joint-none">Nothing here: {NONE_HERE[j.why ?? 'no-room']}.</p>}
          {j.smaller && made && <SmallerNote smaller={j.smaller} ask={made} found={j.pegs} />}
          {ready && j.size && <p className="hint" data-testid="joint-size">{name(j.size.key)} <HelpMark what="how it is held" name="Why is it held like this?" testId="joint-why">{whyWords(j, L.len, s.now.parts)}</HelpMark></p>}
          {ready && j.prints === 'lifts' && <p className="hint" role="status" data-testid="joint-lifts">With this one {name(j.built!.on)} cannot lie flat, so it needs support when it is printed.</p>}
          {ready && j.made?.props && !holdsItUp(s, j.made.on) && <p className="hint" role="status" data-testid="joint-props">Leaning like this it needs support when it is printed.</p>}
        </>
      )}
      <details className="more-options">
        <summary data-testid="joint-more">More options</summary>
        {eye && <EyeSection jointKey={key} chosen={chosen} found={ready ? j.eye : undefined} other={other} disabled={blocked} />}
        {j.built && (
          <label className="field long-choice"><span>{{ peg: 'The peg is on', pin: 'The pins are on', taper: 'The taper is on' }[j.built.kind]}</span>
            <select value={j.built.on} disabled={blocked} data-testid="joint-on" onChange={(e) => setPegJoint(key, { mode: j.built!.kind === 'peg' ? 'on' : j.built!.kind, on: e.target.value })}>
              {j.between.map((k) => <option key={k} value={k}>{name(k)}</option>)}
            </select>
          </label>
        )}
        {fit && <button type="button" className="btn" disabled={blocked} data-testid="joint-test" onClick={() => void saveTestPiece({ like: fit })}><Download aria-hidden /> Save a test piece</button>}
        {fit && <HelpMark what="this test piece">Six holes with gaps around the one chosen here, and two loose pegs as thick as this one.</HelpMark>}
        {!isMagnet(chosen) && <button type="button" className="btn" disabled={blocked} data-testid="joint-magnet" onClick={() => chooseMagnet(key, size)}><MagnetIcon aria-hidden /> Use magnets here</button>}
        <button type="button" className="btn" disabled={blocked || !chosen} data-testid="peg-auto" onClick={() => setPegJoint(key, null)}><RotateCw aria-hidden /> Back to automatic</button>
      </details>
    </div>
  );
}
