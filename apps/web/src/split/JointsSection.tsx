/** What holds the parts together once they are cut (CX-57): one connector for all joints, or another for one of them. */
import { Fragment, useState } from 'react';
import { flatBackWords } from './clean';
import { useFilamentRoom } from './filamentRoom';
import { ChevronDown, Download, Eye, Puzzle, RotateCw, Ruler } from 'lucide-react';
import { byPlace } from './alike';
import { splitterDefaults } from '@charm-studio/defaults';
import { cutLine, drillLine, noFilamentWords, printedOf } from './filamentPins';
import { NEW_PEG_SHAPES, type PegShape } from '@charm-studio/mesh';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { JointDrawing } from './JointDrawing';
import { ConnectorPictures, JoinSliders, SmallerNote } from './Connectors';
import { isOf } from './joinView';
import { openFitTest } from './fitTest';
import { chooseMagnet, gluedNow, hasSeat, magnetsEverywhere, useMagnets } from './magnetActions';
import { GluedNow, MagnetJoint, MagnetRoom, MagnetsForAll } from './MagnetPanel';
import { magnetLine, type JointMagnets } from './magnets';
import { chooseJoints, choiceFor, jointKey, kindOf, partNamed, pickPegJoint, saveTestPiece, setAllJoints, setPegJoint, slantBack, setPegs, steadyNow, taperAllJoints, tiltNow, useModel, type Joined, type ModelState } from './model';
import { tapered } from './clean';
import { EyeSection, eyeLine } from './EyeSection';
import { otherEye } from './otherEye';
import { chosenHere, flatBetween, isEye, isHand, isMagnet, layoutOf, LOOSE_LAYOUT, slantedCuts, type JoinKind } from './recipe';
import { whyHeld } from './heldWords';
import { Tap } from '../ui/Tap';

type Joint = Joined['joints'][number];
const D = splitterDefaults.pegs, D_FLAT = splitterDefaults.flatEnough;
const NONE_HERE = { 'no-room': 'there is too little room for one, so glue it', around: 'one lies around the other', held: 'other parts hold them already', lock: 'with one here the parts could not be put together', seated: 'it slides in already', off: 'you chose none', small: 'it is small, so it is glued on', locked: 'one of the two is locked', sharp: 'leaning in this much, its side comes to a point too soon. Choose less Slant or a larger Size', caught: 'a side that slides in would catch on the other part when it is pulled out. Loose pegs or glue work here', plain: 'flat' } as const;
/** Why this connector, by what it does to the printing of the two parts. */
const PRINTS = { flat: 'flat, no support under it', up: 'points up, needs no support', side: 'at the side, needs little support', loose: 'parts lie flat', lifts: 'needs support' } as const;
/** Some shapes come from splits made before; they are kept, and not offered any more. */
const SHAPES: Record<PegShape, string> = { square: 'square peg', half: 'half round peg', round: 'round peg', hex: 'six-sided peg', d: 'D-shaped peg' };
const SHAPE_NAMES: Record<PegShape, string> = { square: 'Square', half: 'Half round', round: 'Round', hex: 'Six-sided', d: 'D-shaped' };

const hasFilament = (j: Joint): boolean => j.loose.some((p) => p.filament), hasDrill = (j: Joint): boolean => j.loose.some((p) => p.drill);
const mmOf = (v: number): string => v.toFixed(1).replace(/\.0$/, '');
/** The connector a joint has now; what was chosen when it has none for want of room. */
function kindNow(s: Pick<ModelState, 'pegs'>, j: Joint): JoinKind | 'magnet' {
  const chosen = s.pegs.joints?.[jointKey(...j.between)];
  if (isMagnet(chosen)) return 'magnet';
  return j.built?.kind ?? (hasFilament(j) ? 'filament' : hasDrill(j) ? 'dowel' : j.pegs ? 'peg' : kindOf(chosen) ?? (j.why === 'seated' || j.why === 'plain' || j.why === 'sharp' ? 'taper' : 'none'));
}
/** The one that all joints have, or null. Those that need none of their own do not count. */
function kindOfAll(s: ModelState, joints: readonly Joint[], /** Magnets were chosen for all, and nothing since. */ magnets: boolean): JoinKind | 'magnet' | null {
  if (!s.pegs.on) return s.now.parts.every((p) => p.flats) ? 'taper' : 'none';
  if (magnets && joints.some((j) => isMagnet(s.pegs.joints?.[jointKey(...j.between)]))) return 'magnet';
  // Where a peg is too thick for the joint the app takes a piece of filament by itself; where that was chosen for all, some have no room for it.
  const all = s.pegs.all ?? 'peg', own = (j: Joint): boolean => !chosenHere(s.pegs.joints?.[jointKey(...j.between)]), as = (j: Joint): JoinKind | 'magnet' => (own(j) && ((all === 'peg' && hasFilament(j)) || ((all === 'filament' || all === 'dowel') && !j.pegs)) ? all : kindNow(s, j));
  const kinds = new Set(joints.filter((j) => j.why !== 'held' && j.why !== 'seated' && j.why !== 'small').map(as));
  return kinds.size > 1 ? null : kinds.size ? [...kinds][0]! : s.pegs.joints ? null : (s.pegs.all ?? 'peg');
}
/** Why it is held like this, by its real size, for behind the "?". */
function whyWords(j: Joint, len: (v: number, d?: number) => string, parts: ModelState['now']['parts']): string | null {
  return whyHeld(j, len, j.why !== 'seated' ? null : j.eye?.made && j.eye.ballMm ? 'ball' : flatWords(j, parts) ? 'flat' : 'taper');
}
/** A deep flat back that needs support: the part, and whether its cut can be made again with a slanted one. A back never leans by itself (owner, 2026-12-27). Not where an eye was made of it. */
function mayLean(s: Pick<ModelState, 'now' | 'rest'>, j: Joint): { key: string; can: boolean } | null {
  const p = j.why === 'seated' && !j.eye ? s.now.parts.find((q) => j.between.includes(q.key) && q.clean?.connectors.some((c) => c.flat === 'deep' && !c.leanDeg)) : undefined;
  return p && (p.clean!.supportMm3 ?? 0) > D_FLAT.littleMm3 ? { key: p.key, can: !s.rest.length && !!slantedCuts(s.now.cuts, p.key) } : null;
}
/** The flat back that a small part got with its cut, in words; null for any other seat. */
function flatWords(j: Joint, parts: ModelState['now']['parts']): string | null {
  const clean = j.why === 'seated' ? parts.find((p) => j.between.includes(p.key) && p.clean?.connectors.some((c) => c.flat))?.clean : undefined, back = flatBackWords(clean);
  return back && `${back}, ${(clean!.supportMm3 ?? 0) <= D_FLAT.littleMm3 ? 'prints without support' : 'needs little support'}`;
}
export function lineOf(j: Joint, len: (v: number, d?: number) => string, name: (key: string) => string, parts: ModelState['now']['parts']): string {
  // What was made of an eye comes before the back that its cut gave it.
  const pin = j.loose[0];
  if (pin?.pivot && !pin.turns) return pin.blockedBy ? name(pin.blockedBy) + ' blocks the turn.' : 'The part cannot turn at this joint.';
  if (j.why === 'no-room') return 'The connector did not fit, so glue this joint.';
  const { built, peg, smaller } = j;
  if (smaller && (smaller.widthMm || smaller.depthMm || smaller.coverShare) && (built || peg)) {
    if (built?.kind === 'taper') {
      const sizes = [smaller.coverShare && built.shape && `${Math.round(100 * built.shape.coverShare)}% of the face`, smaller.widthMm && `${len(built.widthMm, 2)} wide`, smaller.depthMm && `${len(built.lengthMm, 2)} high`].filter(Boolean);
      if (sizes.length) return `The taper was reduced to ${sizes.join(' and ')} to fit.`;
    }
    // What holds and how many stays in the line; a piece of filament has its length there already.
    const deep = smaller.depthMm && !hasFilament(j) ? `, ${built ? `${len(built.lengthMm, 1)} long` : `${len(peg!.depthMm, 1)} deep`}` : '';
    return `${baseLine(j, len, name)}, made smaller to fit${deep}`;
  }
  if (j.smaller?.at) return `${baseLine(j, len, name)}, moved to fit`;
  const said = baseLine(j, len, name), flat = j.eye ? null : flatWords(j, parts);
  return flat ?? (j.why === 'small' ? (j.prints ? 'Glued on flat, no support under it' : 'Small, so it is glued on without a peg') : j.prints && (j.built || j.peg) ? `${said}, ${PRINTS[j.prints]}` : said);
}
function baseLine(j: Joint, len: (v: number, d?: number) => string, name: (key: string) => string): string {
  if (j.eye) return eyeLine(j.eye, len);
  if (j.built) return `On ${name(j.built.on)}: ` + (j.built.kind === 'taper' ? `slides in, ${len(j.built.lengthMm, 1)} high` : `${j.built.count === 1 ? 'one' : j.built.count} ${j.built.kind === 'pin' ? 'round pin' : 'square peg'}${j.built.count === 1 ? '' : 's'}, ${len(j.built.widthMm, 1)} wide`);
  const pin = j.loose.find((p) => p.filament);
  if (pin) return `${j.pegs === 1 ? 'One piece' : `${j.pegs} pieces`} of ${pin.widthMm} mm filament, ${len(pin.lengthMm, 1)} long${pin.turns ? ', line up the edges, it can turn' : ''}`;
  if (j.peg && j.loose[0]?.pivot) return `One round pin, ${mmOf(j.peg.widthMm)} mm drill bit, glued into ${name(j.loose[0].into!)} only, so that it can turn`;
  if (j.peg && hasDrill(j)) return `${j.pegs} round ${j.pegs === 1 ? 'pin' : 'pins'}, ${mmOf(j.peg.widthMm)} mm drill bit${j.loose[0]!.turns ? ', line up the edges, it can turn' : ''}`;
  if (j.peg) return `${j.pegs === 1 ? 'One' : j.pegs} loose ${SHAPES[j.peg.shape]}${j.pegs === 1 ? '' : 's'}, ${len(j.peg.widthMm, 1)} wide`;
  if (j.why === 'plain') return 'Slides in, with a flat back. Click to add holes for loose pegs';
  return j.why === 'seated' ? 'Slides in, made with the cut' : `None: ${NONE_HERE[j.why ?? 'no-room']}`;
}

export function JointsSection() {
  const s = useModel(), { now, pegs, joined, pegProblem, busy } = s, last = useMagnets((m) => m.last), said = useMagnets((m) => m.said), size = useMagnets((m) => m.size);
  if (now.parts.length < 2) return null;
  const mine = joined?.now === now ? joined : null, pieces = mine?.joints.flatMap((j) => j.loose) ?? [], count = printedOf(pieces).filter((p) => !p.drill).length;
  // While they are worked out again the joints stay in the list as they were, and what is open stays open.
  const { joints, magnets } = mine ?? (last?.now === now && !pegProblem ? last : { joints: [], magnets: [] }), held = mine?.magnets.filter((m) => m.pairs.length).length ?? 0, built = mine?.joints.filter((j) => j.built).length ?? 0, balls = mine?.joints.filter((j) => j.eye?.made && j.eye.ballMm).length ?? 0;
  const found = [cutLine(pieces), drillLine(pieces), count > 0 && `${count} loose ${count === 1 ? 'peg' : 'pegs'}, saved ${mine!.joints.some((j) => j.loose.some((p) => p.sized)) ? 'too, with spares' : 'as one file'}.`, built > 0 && `Pegs, pins or a side that slides in at ${built} ${built === 1 ? 'joint' : 'joints'}.`, held > 0 && `Magnets in ${held} ${held === 1 ? 'joint' : 'joints'}.`, balls > 0 && `${balls === 1 ? '1 eye is a ball' : `${balls} eyes are balls`}.`].filter(Boolean).join(' ');
  const forAll = kindOfAll(s, joints, !!said && said.now === now && said.pegs.joints === pegs.joints);
  return (
    <Section kind="shape" icon={Puzzle} title="Connectors" id="model-pegs" help={helpLines('For all joints: one connector for every place where two parts meet.', 'For one joint: click it in the list, or its peg in the picture, to change only that one.', 'A peg is square. Round pins go in round holes of both parts, which a drill bit can clean; there are two where there is room, so that the parts cannot turn. They are printed as halves, or cut from filament. “Slides in” is the shape of the cut itself: one part goes into the other at a slant from the seam and then is flat, so they center themselves and need no peg. The cuts are made again for it, and one with no room for it keeps what it has; parts that slide in already stay as they are. With magnets the parts come apart again. None: two flat faces, held by glue alone.')}>
      <span className="field-label">For all joints</span>
      <ConnectorPictures value={forAll} disabled={!!busy} label="Connector for all joints" testId="join-all" onChoose={(k) => { useMagnets.setState({ said: null }); if (k === 'taper') void taperAllJoints(true); else setAllJoints(k, true); }} {...(mine?.joints.length && { onMagnet: () => void magnetsEverywhere(size, { smaller: true, seats: false }) })} />
      {pegs.on && forAll === 'magnet' && <MagnetsForAll mine={mine} />}
      {!pegs.on ? (
        <>
          <p className="hint">{now.parts.every((p) => p.flats) ? 'They slide in from the seam and have a flat back, no pegs.' : now.parts.some((p) => p.flats || tapered(p.clean)) ? 'No pegs: some parts slide in, the others have flat faces and are glued.' : 'Flat faces, glued as they are.'}</p>
          {now.parts.some((p) => p.flats) && <button type="button" className="btn" disabled={!!busy} data-testid="joints-holes" onClick={() => setPegs({ on: true })}><Puzzle aria-hidden /> Add holes for loose pegs</button>}
          {now.parts.some((p) => tapered(p.clean)) && <button type="button" className="btn" disabled={!!busy} data-testid="joints-eyes" onClick={() => setPegs({ on: true })}><Eye aria-hidden /> Choose for each joint, also ball eyes</button>}
        </>
      ) : (
        <>
          <p className="hint" role="status" data-testid="pegs-found"><Tap>{pegProblem ?? (!mine ? 'Looking where connectors fit…' : found || (joints.length > 0 && joints.every((j) => j.why === 'small' || flatWords(j, now.parts)) ? 'Small parts: flat and glued, no connector needed.' : joints.some((j) => j.why === 'plain') ? 'Flat faces, no pegs yet. Click a joint below to choose 1, 2 or 3 holes.' : 'No place has room for a connector.'))} <HelpMark name="How do the parts close?" testId="joint-room-help"><JointDrawing /><span className="help-line">The seam you see closes first. There is a little room behind it, also for glue.</span><span className="help-line">Loose pegs are in the same file as the parts, with one spare of each size.</span></HelpMark></Tap></p>
          <GluedNow mine={mine} />
          {joints.length > 0 && <JointList joints={joints} magnets={magnets} ready={!!mine} />}
          <details className="more-options">
            <summary data-testid="joins-more">Room and test piece</summary>
            <NumberField label="Room around a peg" description="Around a peg or a pin, on each side: the hole is twice this wider." value={pegs.gapMm} min={D.gapRangeMm[0]} max={D.gapRangeMm[1]} step={0.05} disabled={!!busy} testId="pegs-gap" onCommit={(v) => setPegs({ gapMm: v })} />
            <PegShapes now={pegs.shape ?? 'square'} disabled={!!busy} testId="pegs-shape" onChoose={(shape) => setPegs({ shape: shape === 'square' ? undefined : shape })} />
            <button type="button" className="btn" data-testid="pegs-test" onClick={openFitTest}><Ruler aria-hidden /> Test how tight it fits</button>
          </details>
        </>
      )}
    </Section>
  );
}

/** More joints than this do not fit on the screen at once. */
const LONG_LIST = 6;
/** Where the parts meet, each with what holds it. A click on one, or on a peg in the view, opens it to choose another connector. */
function JointList({ joints, magnets, ready }: { joints: readonly Joint[]; magnets: readonly JointMagnets[]; /** False while they are worked out again. */ ready: boolean }) {
  const L = useLengths(), s = useModel(), { pegs, pegPick } = s, name = (key: string): string => { const p = s.now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : ''; };
  // Magnets chosen for two parts that do not meet here any more are said too.
  const lost = magnets.filter((m) => !joints.some((j) => jointKey(...j.between) === jointKey(...m.between)));
  // They come by the size of their faces, which a choice changes: the list stays as it was shown, so that nothing moves away from the mouse.
  const all = [...joints, ...lost.map((m): Joint => ({ between: m.between, pegs: 0, why: 'no-room', at: m.at, loose: [] }))], keys = all.map((j) => jointKey(...j.between)), [order, setOrder] = useState(keys), [unfolded, setUnfolded] = useState<readonly string[]>([]);
  const same = order.length === keys.length && keys.every((k) => order.includes(k)), listed = same ? [...all].sort((a, b) => order.indexOf(jointKey(...a.between)) - order.indexOf(jointKey(...b.between))) : all;
  if (!same) setOrder(keys);
  const magnetOf = (j: Joint): JointMagnets | undefined => magnets.find((m) => jointKey(...m.between) === jointKey(...j.between));
  const lineNow = (j: Joint): string => { const m = magnetOf(j); return m ? magnetLine(m, j.pegs || (j.built?.count ?? 0), j.why) : lineOf(j, L.len, name, s.now.parts); };
  const row = (j: Joint) => {
    const key = jointKey(...j.between), open = key === pegPick, hand = pegs.joints?.[key];
    const magnet = magnetOf(j), changed = (isMagnet(hand) !== !!magnet || isEye(hand) !== !!j.eye || (isEye(hand) && hand.eye !== j.eye?.asked)) && !ready;
    return (
      <li key={key} className={open ? 'on' : ''}>
        <button type="button" className="peg-joint" aria-expanded={open} data-testid="peg-joint" onClick={() => pickPegJoint(open ? null : key)}>
          <span>{name(j.between[0])} and {name(j.between[1])}</span>
          <small>{changed ? 'Working it out…' : lineNow(j)}{chosenHere(hand) ? ' · set for this joint' : ''}</small>
        </button>
        {open && <JointPanel joint={j} jointKey={key} magnet={magnet} ready={ready} name={name} />}
      </li>
    );
  };
  // In a long list, joints of pieces without a name of their own that are held in the same way have one line that opens. Head and Body keeps its line, and so does one chosen by hand.
  const kinds = new Map<string, Joint[]>();
  if (listed.length > LONG_LIST) for (const j of listed) if (j.between.some((p) => byPlace(name(p))) && !chosenHere(pegs.joints?.[jointKey(...j.between)])) { const said = lineNow(j); kinds.set(said, [...(kinds.get(said) ?? []), j]); }
  const lines = (j: Joint) => {
    const said = lineNow(j), alike = kinds.get(said);
    if (!alike || alike.length < 3 || !alike.includes(j)) return row(j);
    if (alike[0] !== j) return null;
    const shown = unfolded.includes(said) || alike.some((o) => jointKey(...o.between) === pegPick);
    return (
      <Fragment key={jointKey(...j.between)}>
        <li className="joints-alike"><button type="button" className="peg-joint" aria-expanded={shown} data-testid="joints-alike" onClick={() => setUnfolded(shown ? unfolded.filter((o) => o !== said) : [...unfolded, said])}><span>{alike.length} joints <ChevronDown aria-hidden /></span><small>{said}</small></button></li>
        {shown && alike.map(row)}
      </Fragment>
    );
  };
  return (
    <div className="peg-joints">
      <span className="field-label">For one joint</span>
      <ul data-testid="peg-joints" aria-busy={!ready}>
        {listed.map(lines)}
      </ul>
    </div>
  );
}

/** The shape of loose pegs: one of two, and one from a split made before only where it is there already. */
function PegShapes({ now, disabled, testId, onChoose }: { now: PegShape; disabled: boolean; testId: string; onChoose: (shape: PegShape) => void }) {
  const list: readonly PegShape[] = NEW_PEG_SHAPES;
  return (
    <div className="field peg-choice"><span className="field-label">Peg shape <HelpMark what="the shape of a peg">Both lie flat to print, need no support and cannot turn in their holes. Square holds a little more. Half round goes in only one way round.</HelpMark></span>
      <div className="segmented" role="group" aria-label="Shape of the loose peg">
        {[...list, ...(list.includes(now) ? [] : [now])].map((k) => <button key={k} type="button" className={k === now ? 'on' : ''} aria-pressed={k === now} disabled={disabled} data-testid={`${testId}-${k}`} onClick={() => { if (k !== now) onChoose(k); }}>{SHAPE_NAMES[k]}</button>)}
      </div>
    </div>
  );
}
/** A peg of its own, or part of one of the two. */
function PegWay({ jointKey: key, loose, disabled }: { jointKey: string; loose: boolean; disabled: boolean }) {
  const pick = (to: boolean): void => { if (to !== loose) setPegJoint(key, { mode: 'on', loose: to, on: undefined, ...(!to && { shape: 'square' as const }) }); };
  return (
    <div className="peg-way">
      <div className="segmented" role="radiogroup" aria-label="How the peg is made">
        <button type="button" role="radio" aria-checked={loose} className={loose ? 'on' : ''} disabled={disabled} data-testid="peg-way-loose" onClick={() => pick(true)}>Loose peg</button>
        <button type="button" role="radio" aria-checked={!loose} className={loose ? '' : 'on'} disabled={disabled} data-testid="peg-way-built" onClick={() => pick(false)}>Built in</button>
      </div>
      <HelpMark name="Loose or built in?">A loose peg is printed by itself, lying down, and glued into a hole in both parts. So both parts can lie flat, and the peg is strong. A built-in peg is part of one of the two. The app only builds one in on the largest part, where it stands straight up and is at least {D.loose.leastMm} mm thick. A thin joint gets round holes for a cut piece of filament.</HelpMark>
    </div>
  );
}
/** How many holes for loose pegs a flat face has: they line the parts up and keep them from turning, and nothing stands on the face (owner, 2026-12-28). */
function PegHoles({ now, disabled, onChoose }: { now: number; disabled: boolean; onChoose: (n: 0 | 1 | 2 | 3) => void }) {
  return (
    <div className="field peg-choice"><span className="field-label">Holes for loose pegs</span>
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
  const s = useModel(), size = useMagnets((m) => m.size), { pegs, busy } = s, chosen = pegs.joints?.[key], layout = layoutOf(pegs, key), hand = isHand(chosen) ? chosen : undefined, blocked = !!busy;
  // While it is worked out again the choice shows at once.
  const magnetic = isMagnet(chosen), kind = magnetic ? null : !ready && chosen ? kindOf(chosen) : kindNow(s, j) as JoinKind, made = ready && !isMagnet(chosen) ? j.made?.ask ?? null : null, flat = flatBetween(s.now.parts, j.between), own = kind === 'taper' && !j.built && (j.why === 'seated' || flat), leans = ready ? mayLean(s, j) : null, filament = hasFilament(j);
  const room = useFilamentRoom(j.between, ready && !filament && !magnet), noFilament = room && noFilamentWords(room, L.len(D.loose.wallMm, 1));
  const choose = (k: JoinKind): void => {
    // An eye, or a joint that is flat behind its taper, goes back to the taper that its cut gave it.
    if (k === 'taper' && (j.why === 'seated' || flat || hasSeat(s, key))) return chooseJoints({ [key]: null });
    chooseJoints({ [key]: choiceFor(k) });
  };
  const all = s.now?.parts ?? [], cutOut = (k: string): boolean => all.some((p) => k.split('|').includes(p.key) && tapered(p.clean)), eye = j.why === 'seated' || isEye(chosen) || cutOut(key);
  const beside = eye ? otherEye((s.joined?.joints ?? []).filter((o) => o.why === 'seated' || cutOut(jointKey(...o.between))), all, key) : null, other = beside && JSON.stringify(pegs.joints?.[beside]) !== JSON.stringify(chosen) ? beside : null;
  // Nothing is measured with magnets, nor where nothing fits; but a taper that is too sharp is put right with its sliders.
  const sliders = kind && kind !== 'none' && kind !== 'filament' && !own && (!ready || (!!made && isOf(made, kind)) || j.why === 'sharp') ? kind : null, fit = made && kind !== 'filament' && kind !== 'dowel' && (made.kind === 'peg' || made.kind === 'pin') ? { kind: made.kind, widthMm: made.widthMm, gapMm: made.gapMm, ...(made.kind === 'peg' && j.peg && { shape: j.peg.shape }) } : null;
  return (
    <div className="peg-panel" data-testid="peg-panel">
      <ConnectorPictures value={magnetic ? 'magnet' : kind} disabled={blocked} label="Connector for these two parts" testId="join-one" onMagnet={() => chooseMagnet(key, size)} off={noFilament ? { filament: noFilament } : undefined} onChoose={choose} />
      {!isMagnet(chosen) && !j.built && kind !== 'dowel' && flat && <PegHoles now={hand?.shared ? j.pegs : kind === 'peg' ? hand?.count ?? (j.pegs || 1) : 0} disabled={blocked} onChoose={(n) => setPegJoint(key, n ? { mode: 'on', count: n } : { mode: 'off', count: undefined })} />}
      {isMagnet(chosen) ? <MagnetJoint jointKey={key} choice={chosen} found={ready ? magnet : undefined} joint={{ pegs: j.pegs || (j.built?.count ?? 0), why: j.why }} glued={ready && magnet?.hold ? gluedNow(s, s.joined?.joints ?? [], s.joined?.magnets ?? []).find((g) => jointKey(...g.between) === key) : undefined} /> : (
        <>
          {!own && kind === 'peg' && !isMagnet(chosen) && layout >= LOOSE_LAYOUT && !flatBetween(s.now.parts, j.between) && <PegWay jointKey={key} loose={!ready && hand?.loose !== undefined ? hand.loose : !j.built} disabled={blocked} />}
          {!own && kind === 'peg' && !j.built && !filament && layout >= LOOSE_LAYOUT && <PegShapes now={hand?.shape ?? j.peg?.shape ?? pegs.shape ?? 'square'} disabled={blocked} testId="peg-shape" onChoose={(shape) => setPegJoint(key, { mode: 'on', shape })} />}
          {own ? <p className="hint" role="status" data-testid="own-seat">{ready && j.eye ? j.eye.text : isEye(chosen) ? 'Working it out…' : `${flatWords(j, s.now.parts) ?? 'It slides in: that was made with the cut, and it needs no other connector'}.`}</p>
            : sliders ? <JoinSliders key={sliders} of={key} kind={sliders} made={made} hand={hand ?? {}} smaller={ready ? j.smaller : undefined} disabled={blocked} testId={`joint-${sliders}`} /> : null}
          {ready && !!j.peg && layout >= 5 && layout < LOOSE_LAYOUT && <p className="hint" role="status" data-testid="peg-loose">This peg is a loose piece to glue in: on both parts it would be on the side that the part is printed on.</p>}
          {leans && (
            <>
              <p className="hint" role="status" data-testid="joint-leans">Its flat back needs a little support. With a slanted back it may need none, and the front gets smoother, but it takes longer to print.</p>
              {leans.can && <button type="button" className="btn" disabled={blocked} data-testid="joint-slant" onClick={() => void slantBack(leans.key)}>Make it with a slanted back</button>}
            </>
          )}
          {ready && !!j.size?.flat && (j.built ? j.built.kind !== 'taper' : j.pegs > 0 && !filament) && <p className="hint" role="status" data-testid="joint-tiny">A {j.built?.kind === 'pin' || kind === 'dowel' ? 'pin' : 'peg'} this small often prints badly. {noFilament ? 'Flat and glued is better.' : 'Filament, or flat and glued, is better.'}</p>}
          {ready && filament && (kindOf(chosen) ?? pegs.all ?? 'peg') !== 'filament' && <p className="hint" role="status" data-testid="joint-thin">A printed peg does not fit here, so it is a piece of filament.</p>}
          {ready && j.loose[0]?.pivot && !j.loose[0].turns && <p className="hint" role="status" data-testid="joint-not-level">{j.loose[0].blockedBy ? name(j.loose[0].blockedBy) + ' blocks the turn.' : 'The part cannot turn at this joint.'}</p>}
          {ready && kind === 'dowel' && j.loose[0]?.turns && !j.loose[0].pivot && <p className="hint" role="status" data-testid="joint-one-pin">There is room for one round pin only, and with one the part can turn. A square peg does not turn. <button type="button" className="link-btn" disabled={blocked} data-testid="joint-square" onClick={() => choose('peg')}>Use a square peg</button></p>}
          {ready && j.roomy && <p className="hint" role="status" data-testid="joint-roomy">A printed peg fits here too, and holds more.</p>}
          {ready && !own && !j.built && !j.peg && j.why === 'small' && <p className="hint" role="status" data-testid="joint-small">A small part lies flat to print and is glued on. A peg would lift it off the plate.{room && room.why === null ? ' For a firmer hold, filament fits.' : ''}</p>}
          {ready && !own && !j.built && !j.peg && j.why !== 'small' && !(noFilament && kind === 'filament') && <p className="hint" role="status" data-testid="joint-none">Nothing here: {NONE_HERE[j.why ?? 'no-room']}.</p>}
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
          <label className="field long-choice"><span>{{ peg: 'The peg is on', pin: 'The pins are on', taper: 'The raised side is on' }[j.built.kind]}</span>
            <select value={j.built.on} disabled={blocked} data-testid="joint-on" onChange={(e) => setPegJoint(key, { mode: j.built!.kind === 'peg' ? 'on' : j.built!.kind, on: e.target.value, ...(j.built!.kind === 'peg' && { loose: undefined }) })}>
              {j.between.map((k) => <option key={k} value={k}>{name(k)}</option>)}
            </select>
          </label>
        )}
        {fit && <button type="button" className="btn" disabled={blocked} data-testid="joint-test" onClick={() => void saveTestPiece({ like: fit })}><Download aria-hidden /> Save a test piece</button>}
        {kind === 'dowel' && made?.kind === 'peg' && <><button type="button" className="btn" disabled={blocked} data-testid="joint-pin-test" onClick={() => void saveTestPiece({ round: { widthMm: made.widthMm, gapMm: made.gapMm, ...(hand?.pivot && { pivot: true }) } })}><Download aria-hidden /> Save a test piece</button> <HelpMark what="this test piece">{hand?.pivot ? 'Two' : 'Three'} holes of this drill size and as many pins, each in two halves. Holes and halves are numbered: the same numbers go together, and a higher number is tighter.</HelpMark></>}
        {fit && <HelpMark what="this test piece">Six holes with gaps around the one chosen here, and two loose pegs as thick as this one.</HelpMark>}
        {magnetic && <MagnetRoom />}
        <button type="button" className="btn" disabled={blocked || !chosen} data-testid="peg-auto" onClick={() => setPegJoint(key, null)}><RotateCw aria-hidden /> Back to automatic</button>
      </details>
    </div>
  );
}
