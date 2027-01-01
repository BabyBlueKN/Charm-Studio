/** Magnets in the 3D Splitter (CX-47): chosen for one joint, for all at once, and the list of what to buy. */
import { useEffect, useState } from 'react';
import { Download, Magnet as MagnetIcon, ShoppingBag, TriangleAlert } from 'lucide-react';
import { magnetDefaults, splitterDefaults } from '@charm-studio/defaults';
import { MAGNET_MARKING, magnetName, type Magnet } from '@charm-studio/mesh';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { pocketMm, pocketWords } from './filamentPins';
import { chooseMagnet, fitsNow, gluedNow, hasSeat, jointName, magnetsEverywhere, measureFits, roomOf, saidNow, setMagnetRoom, useMagnets, type Fit } from './magnetActions';
import { buyLines, FIT_WORDS, forAll, gluedJoints, gluedWords, hasMagnets, insteadOf, magnetHolds, pullWords, sameMagnet, wallWords, type GluedThrough, type JointMagnets } from './magnets';
import { jointKey as keyOf, partNamed, pickPegJoint, saveTestPiece, setPegJoint, useModel, type Joined } from './model';
import { hollowOf, type MagnetChoice } from './recipe';

const { common, customMm, warning } = magnetDefaults;
const nameOf = (key: string): string => { const s = useModel.getState(), p = s.now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : 'another part'; };

/** The eight common sizes, or a typed one, each with the bit that cleans its pocket. `fits`: how many of each fit in the joint; missing while that is measured, or when it is for all joints. */
function Sizes({ value, fits, disabled, testId, onChoose }: { value: Magnet; fits?: readonly Fit[] | null | undefined; disabled: boolean; testId: string; onChoose: (m: Magnet) => void }) {
  const roomMm = useModel(roomOf), own = !common.some((m) => sameMagnet(m, value)), [typing, setTyping] = useState(false), [across, thick] = [customMm.diameter, customMm.thick];
  return (
    <>
      <div className="magnet-sizes" role="radiogroup" aria-label="Size of the magnets, across × thick, mm">
        {common.map((m) => {
          const fit = fits?.find((f) => sameMagnet(f.magnet, m))?.fit, on = !own && sameMagnet(m, value), size = magnetName(m).replace(' mm', '');
          return (
            <button key={size} type="button" role="radio" aria-checked={on} className={`${on ? 'on' : ''}${fit === 0 ? ' none' : ''}`} disabled={disabled} data-testid={testId} data-size={size.replace(' × ', 'x')} data-fit={fit} onClick={() => onChoose(m)}>
              <span>{size}</span>
              <small>{pocketMm(m.diameterMm, roomMm).replace(' mm', '')} bit</small>
              {fit !== undefined && <small>{FIT_WORDS[fit]}</small>}
            </button>
          );
        })}
      </div>
      {own || typing ? (
        <div className="magnet-own">
          <NumberField label="Magnet across" value={value.diameterMm} min={across[0]} max={across[1]} step={0.5} alwaysMm disabled={disabled} testId={`${testId}-across`} onCommit={(diameterMm) => onChoose({ ...value, diameterMm })} />
          <NumberField label="Magnet thick" value={value.thickMm} min={thick[0]} max={thick[1]} step={0.5} alwaysMm disabled={disabled} testId={`${testId}-thick`} onCommit={(thickMm) => onChoose({ ...value, thickMm })} />
        </div>
      ) : <button type="button" className="btn small" disabled={disabled} data-testid={`${testId}-own`} onClick={() => setTyping(true)}>Another size…</button>}
      <p className="hint" data-testid={`${testId}-bit`}>{pocketWords(value, roomMm)} <HelpMark what="the size of the hole">As deep as it is from the seam you see. Measured beside the hole it can be up to {splitterDefaults.jointRoom.flatMm} mm less, where that hidden face was set back so that the seam closes. The magnet still sits below the seam.</HelpMark></p>
    </>
  );
}
const Safety = () => <p className="magnet-safety" data-testid="magnet-safety"><TriangleAlert aria-hidden /> {warning.short}</p>;

const HOLDS: { hold: NonNullable<MagnetChoice['hold']>; name: string }[] = [{ hold: 'two', name: 'Two in each part' }, { hold: 'peg', name: 'One and a peg' }, { hold: 'pin', name: 'One, round pin' }, { hold: 'one', name: 'One, can turn' }];
/** The magnets of one joint: their size, how many, and what came of it. `found` missing: it is being worked out. `joint`: how many glued pegs it has, and why none. */
export function MagnetJoint({ jointKey: key, choice, found, joint: { pegs, why }, glued }: { jointKey: string; choice: MagnetChoice; found: JointMagnets | undefined; joint: Pick<Joined['joints'][number], 'pegs' | 'why'>; glued: GluedThrough | undefined }) {
  const s = useModel(), m = useMagnets(), fits = fitsNow(s, m, key), blocked = !!s.busy, seat = hasSeat(s, key), ready = !!found;
  // Measured once the joint itself is worked out, so that the two do not slow each other down.
  useEffect(() => { if (ready) void measureFits(key); }, [ready, key, s.pegs.gapMm, s.pegs.magnets?.roomMm]);
  const { largest } = found ?? {}, thin = found && wallWords(found, nameOf, (k) => hollowOf(s.hollow, k).on);
  return (
    <>
      <Safety />
      <span className="field-label">Size, across × thick, mm</span>
      <Sizes value={choice.magnet} fits={fits} disabled={blocked} testId="magnet-size" onChoose={(magnet) => chooseMagnet(key, magnet, choice.hold)} />
      {fits === undefined && ready && <p className="hint" data-testid="magnet-measuring">Measuring which sizes fit here…</p>}
      <label className="field long-choice"><span className="field-label">How many</span>
        <select value={choice.hold ?? ''} disabled={blocked} data-testid="magnet-hold" onChange={(e) => chooseMagnet(key, choice.magnet, (e.target.value || undefined) as MagnetChoice['hold'])}>
          {!seat && <option value="">As many as fit</option>}
          {HOLDS.map((h) => <option key={h.hold} value={h.hold}>{seat && h.hold === 'one' ? 'One in each part' : h.name}</option>)}
        </select>
      </label>
      {!found ? <p className="hint" role="status" data-testid="magnet-found">Working it out…</p> : found.hold ? (
        <>
          <p className="hint" role="status" data-testid="magnet-found">{magnetHolds(found)} {pullWords(found.pull)} Not print-tested yet.</p>
          {thin && <p className="magnet-safety" role="status" data-testid="magnet-thin"><TriangleAlert aria-hidden /> {thin}</p>}
          {largest && <button type="button" className="btn" disabled={blocked} data-testid="magnet-largest" onClick={() => chooseMagnet(key, largest, choice.hold)}><MagnetIcon aria-hidden /> Use two of {magnetName(largest)}</button>}
        </>
      ) : (
        <>
          <p className="magnet-refused" role="status" data-testid="magnet-found">{found.text} {insteadOf(pegs, why).says}</p>
          <div className="magnet-ways">
            {largest && <button type="button" className="btn" disabled={blocked} data-testid="magnet-largest" onClick={() => chooseMagnet(key, largest, choice.hold)}><MagnetIcon aria-hidden /> Use {magnetName(largest)}</button>}
            {pegs > 0 && <button type="button" className="btn" disabled={blocked} data-testid="magnet-none" onClick={() => setPegJoint(key, { mode: 'off' })}>No peg either</button>}
          </div>
        </>
      )}
      {glued && <Glued glued={[glued]} />}
    </>
  );
}

/** Joints with magnets that do not come apart, as other parts are glued between them; with the way to the joint that is in the way. */
function Glued({ glued }: { glued: readonly GluedThrough[] }) {
  return (
    <div role="status" data-testid="magnet-glued">
      <ul className="magnet-glued">
        {glued.map((g) => {
          const last = gluedJoints(g).at(-1)!;
          return (
            <li key={g.between.join()}>
              <TriangleAlert aria-hidden />
              <span>{gluedWords(g, nameOf)} Choose magnets or none there too.
                <button type="button" className="btn small" data-testid="magnet-glued-go" onClick={() => pickPegJoint(last)}>Show {jointName(useModel.getState(), last)}</button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Joints that magnets join and that do not come apart all the same. The joint whose panel is open says it there. */
export function GluedNow({ mine }: { mine: Joined | null }) {
  const s = useModel(), glued = mine && hasMagnets(mine.magnets) ? gluedNow(s, mine.joints, mine.magnets).filter((g) => keyOf(...g.between) !== s.pegPick) : [];
  return glued.length > 0 ? <Glued glued={glued} /> : null;
}
/** The room round every magnet, and the test piece that says which one is right. */
export function MagnetRoom() {
  const s = useModel(), size = useMagnets((m) => m.size), [least, most] = magnetDefaults.roomRangeMm, tests = magnetDefaults.testRoomsMm;
  return (
    <>
      <NumberField label="Room around a magnet" description="On each side, for all magnets." value={roomOf(s)} min={least} max={most} step={0.05} alwaysMm disabled={!!s.busy} testId="magnets-room" onCommit={setMagnetRoom} />
      <p className="hint">Pockets for magnets have not been print-tested yet.</p>
      <div className="simple-line"><button type="button" className="btn" disabled={!!s.busy} data-testid="magnets-test" onClick={() => void saveTestPiece({ magnet: size })}><Download aria-hidden /> Save the magnet test piece</button><HelpMark what="the magnet test piece">It has {tests.length} pockets for a {magnetName(size)} magnet, with {tests[0]} mm of room (one dot) to {tests.at(-1)} mm ({tests.length} dots). Print it and type the one that fits best above.</HelpMark></div>
    </>
  );
}
/** Magnets for all joints at once, as they were chosen above: another size goes into all of them again. */
export function MagnetsForAll({ mine }: { mine: Joined | null }) {
  const s = useModel(), { size, said } = useMagnets(), [smaller, setSmaller] = useState(true), [seats, setSeats] = useState(false), blocked = !!s.busy || !mine, lines = saidNow(s, said);
  const seated = mine ? forAll(mine.joints, s.pegs.joints, false).seated : 0, again = (to: Magnet, how: { smaller: boolean; seats: boolean }): void => void magnetsEverywhere(to, how);
  return (
      <div className="magnet-all" data-testid="magnets-panel">
        <Safety />
        <span className="field-label">Size, across × thick, mm</span>
        <Sizes value={size} disabled={blocked} testId="magnets-size" onChoose={(m) => again(m, { smaller, seats })} />
        <label className="check"><input type="checkbox" checked={smaller} disabled={blocked} data-testid="magnets-smaller" onChange={(e) => { setSmaller(e.target.checked); again(size, { smaller: e.target.checked, seats }); }} /> Smaller where there is too little room</label>
        {(seated > 0 || seats) && <label className="check"><input type="checkbox" checked={seats} disabled={blocked} data-testid="magnets-seats" onChange={(e) => { setSeats(e.target.checked); again(size, { smaller, seats: e.target.checked }); }} /> Also behind eyes and other seated parts</label>}
        <div role="status">{lines && <div data-testid="magnets-said">{lines.map((l) => <p className="hint" key={l}>{l}</p>)}</div>}</div>
        <details className="more-options"><summary data-testid="magnets-more">Room and test piece</summary><MagnetRoom /></details>
      </div>
  );
}

/** What to buy, how to put them in, and the warning. Only when there are magnets. */
export function MagnetsToBuy() {
  const { now, joined } = useModel(), magnets = joined?.now === now ? joined.magnets : [];
  if (!hasMagnets(magnets)) return null;
  return (
    <Section kind="parts" icon={ShoppingBag} title="Magnets to buy" id="model-magnets" help={helpLines('They are not printed and not in the files. You glue them into round pockets in the parts.', 'Move the parts apart to see them: a red dot is the pen mark, and without a dot the mark faces into the part. The assembly sheet shows every joint.')}>
      <ul className="buy-list" data-testid="magnets-buy">{buyLines(magnets).map((l) => <li key={l}>{l}</li>)}</ul>
      <div className="magnet-warning" role="note" data-testid="magnets-warning"><strong><TriangleAlert aria-hidden /> {warning.title}</strong><span>{warning.text}</span></div>
      <details className="note-details"><summary>How to put them in the right way round</summary><ol>{MAGNET_MARKING.map((m) => <li key={m}>{m}</li>)}</ol></details>
    </Section>
  );
}
