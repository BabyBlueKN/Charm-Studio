/** The properties of a hole for hardware (docs/design/MECHANICAL.md), and the holes of a chosen model to open one without the mouse. */
import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Copy, Crosshair, Trash2 } from 'lucide-react';
import { boltDefaults, fittingDefaults as F, HARDWARE_SOURCES, mechanicalDefaults as D, type HardwareSize } from '@charm-studio/defaults';
import { chosen, HOLE_LABELS, HOLE_SIZES, insertOf, seated, solidRound, wallWanted, type HardwareHole, type HoleType } from '@charm-studio/document';
import { useApp } from '../state/app';
import { useAppTab } from '../state/uiMode';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Choice } from './Choice';
import { HoleIcon } from './HoleIcon';
import { change, choose, deleteHole, finish, holesOn, movePlace, openHole, placeNow, startHole, useHoles } from './holes';
import { instead } from './shape';
import './mechanical.css';

const HELP: Record<HoleType, string> = {
  insert: 'A metal insert has a thread inside. You press it into the hole with a warm soldering iron, and the plastic melts round it. The hole is a little deeper than the insert, so that the melted plastic has a place to go. Makers differ a little: with other inserts, type the numbers from their sheet under Own numbers.',
  through: 'The screw goes through this hole freely and is held by something behind it. Close leaves little room and lines two parts up well. Normal goes in more easily.',
  countersunk: 'For a screw with a flat head, which ends level with the surface.',
  counterbored: 'For a screw with a round head and a hexagon in it. The head goes in to its full height.',
  nut: 'The pocket holds the nut so that it cannot turn. It goes in from the face you clicked, or slides in from the side.',
  tapped: 'The hole is narrower than the screw, which cuts its own thread. For screws that go in once and stay. Around it there should be plastic at least as thick as half the screw.',
  bearing: `The number stands on the bearing. The seat is ${F.print.seatRoomMm.close} mm wider than it when it is pressed in, and ${F.print.seatRoomMm.normal} mm when it goes in by hand. These are first values, not proven in a print yet. The ledge under it touches only the outer ring, so that the inside turns freely.`,
  threaded: 'A printed thread that a bolt goes into, a printed one or one of metal. It holds less than a metal insert. Best when the hole stands upright on the plate.',
};

export function HolePanel() {
  const L = useLengths(), draft = useHoles((s) => s.draft)!, nodeId = useHoles((s) => s.nodeId)!, busy = useHoles((s) => s.busy || s.pending), error = useHoles((s) => s.error), walls = useHoles((s) => s.walls), ringMm = useHoles((s) => s.ringMm), solid = solidRound(draft);
  const name = useApp((s) => s.project.nodes[nodeId]?.name ?? 'the part'), [own, setOwn] = useState(draft.own);
  // The place is measured from the middle of the part, whose size comes with its results.
  useApp((s) => s.results);
  const place = placeNow(), h = draft, set = (patch: Partial<HardwareHole>, key: string) => change({ ...patch, own: true }, { key }), other = walls && instead(h, walls);
  const nut = h.type === 'nut', bearing = h.type === 'bearing', top = nut || bearing || h.type === 'counterbored' || h.type === 'countersunk', ends = h.type === 'insert' || h.type === 'tapped';
  return (
    <section className="panel inspector simple" aria-label="Properties" data-testid="hole-panel" aria-busy={busy}>
      <button type="button" className="btn btn-small simple-back" data-testid="hole-done" onClick={finish}><ChevronLeft aria-hidden /> {name}</button>
      <h2 className="simple-title">{HOLE_LABELS[h.type]} <HelpMark name={`What is this hole for? ${HOLE_LABELS[h.type]}`}>{HELP[h.type]}{solid && ` The plastic round it prints solid, ${L.len(Math.round(10 * solid.wideMm) / 10)} wide, whatever filling the part has.`} Sizes: {HARDWARE_SOURCES[h.type]}.{h.type === 'insert' && ` The hole for this length is after ${insertOf(h.size, h.insertMm).maker}; not test printed yet.`} Drag the hole to move it, and click it later to change it.</HelpMark></h2>
      <Choice label={bearing ? 'Number of the bearing' : 'Size of the screw'} of={HOLE_SIZES[h.type]} now={h.size} words={(s) => s} onPick={(size) => choose({ size })} id="hole-size" />
      {h.type === 'insert' && <Choice label="Length of the insert" of={insertOf(h.size).lengths} now={h.insertMm} words={(l) => `${l} mm long`} onPick={(insertMm) => choose({ insertMm })} id="hole-length" />}
      {!ends && h.type !== 'threaded' && <Choice label={bearing ? 'How it goes in' : 'Room for the screw'} of={['close', 'normal'] as const} now={h.fit} words={(f) => (bearing ? (f === 'close' ? 'Pressed in' : 'By hand') : f === 'close' ? 'Close' : 'Normal')} onPick={(fit) => choose({ fit })} id="hole-fit" />}
      {nut && <Choice label="Shape of the nut" of={D.nuts[h.size as HardwareSize].square ? (['hex', 'square'] as const) : (['hex'] as const)} now={h.nut} words={(k) => (k === 'hex' ? 'Six sides' : 'Square')} onPick={(k) => choose({ nut: k })} id="hole-nut" />}
      {nut && <Choice label="Where the nut goes in" of={['face', 'side'] as const} now={h.nutFrom} words={(k) => (k === 'face' ? 'From this face' : 'From the side')} onPick={(nutFrom) => choose({ nutFrom })} id="hole-nut-from" />}
      {nut && h.nutFrom === 'side' && <NumberField label="Way out" unit="deg" description="To which side the nut slides out" value={h.turnDeg} min={-360} max={360} step={90} testId="hole-turn" onCommit={(turnDeg) => change({ turnDeg }, { key: 'turn' })} />}
      {!ends && (
        <>
          <label className="check"><input type="checkbox" checked={h.depthMm === null} data-testid="hole-through" onChange={(e) => change({ depthMm: e.target.checked ? null : Math.round(10 * (h.topDeepMm + h.atMm + 10)) / 10 }, { key: 'through' })} /> Goes all the way through</label>
          {h.depthMm !== null && <NumberField label="Depth" value={h.depthMm} min={D.limits.depthMm[0]} max={D.limits.depthMm[1]} step={0.5} testId="hole-depth" onCommit={(depthMm) => change({ depthMm }, { key: 'depth' })} />}
        </>
      )}
      <p className="sr-only" role="status">{busy ? 'Making the hole…' : 'The hole is ready'}</p>
      {error && <div className="notice issue issue-error" role="alert" data-testid="hole-error"><p>{error}</p></div>}
      {!error && walls && (
        <div className={`notice issue ${Math.min(walls.besideMm ?? 9, walls.underMm ?? 9) <= 0 ? 'issue-error' : 'issue-warning'}`} role="alert" data-testid="hole-walls">
          <p>
            {walls.besideMm !== null && (walls.besideMm <= 0 ? 'The hole comes out at the side of the part. ' : `Only ${L.len(Math.round(10 * walls.besideMm) / 10)} of plastic is left beside the hole. ${h.type === 'insert' ? `An ${h.size} insert needs ${L.len(wallWanted(h))}` : `${L.len(wallWanted(h))} is safer`}. `)}
            {walls.underMm !== null && (walls.underMm > 0 ? `Only ${L.len(Math.round(10 * walls.underMm) / 10)} is left under the ${h.depthMm === null ? seated(h.type) : 'hole'}. ${L.len(D.print.floorMm)} is safer. ` : h.depthMm === null ? `The part is too thin here: nothing is left under the ${seated(h.type)} to hold it. ` : 'The hole comes out on the other side. ')}
            {other ? '' : 'Move it, or make the part thicker there.'}
          </p>
          {other && <button type="button" className="btn btn-small" data-testid="hole-smaller" onClick={() => choose(other.patch)}>{other.words}</button>}
        </div>
      )}
      {!error && !walls && solid && ringMm !== null && <p className="hint" data-testid="hole-ring">Beside the hole there is {L.len(Math.round(10 * ringMm) / 10)} of plastic. It holds best with {L.len(Math.round(5 * (solid.wideMm - solid.holeMm)) / 10)}.</p>}
      {place && <p className="hint">From the middle of the part:</p>}
      {place && (
        <div className="hole-place" role="group" aria-label="Place, from the middle of the part">
          <NumberField label="Right" value={Math.round(1000 * place.right) / 1000} step={1} testId="hole-right" onCommit={(right) => movePlace({ right })} />
          <NumberField label="Up" value={Math.round(1000 * place.up) / 1000} step={1} testId="hole-up" onCommit={(up) => movePlace({ up })} />
          <button type="button" className="icon-btn" title="To the middle" aria-label="To the middle" data-testid="hole-middle" onClick={() => movePlace({ right: 0, up: 0 })}><Crosshair size={16} aria-hidden /></button>
        </div>
      )}
      <button type="button" className="btn btn-small hole-own" aria-expanded={own} data-testid="hole-own" onClick={() => setOwn(!own)}>{own ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />} Own numbers</button>
      {own && (
        <>
          <NumberField label={h.type === 'threaded' ? 'Bolt width' : 'Hole width'} value={h.holeMm} min={D.limits.holeMm[0]} max={D.limits.holeMm[1]} step={0.1} testId="hole-width" onCommit={(holeMm) => set({ holeMm }, 'width')} />
          {ends && <NumberField label="Hole depth" value={h.depthMm} min={D.limits.depthMm[0]} max={D.limits.depthMm[1]} step={0.1} testId="hole-deep" onCommit={(depthMm) => set({ depthMm }, 'deep')} />}
          {ends && <NumberField label="Slope" description="A hole that gets narrower inside, for inserts that are narrower at one end. The whole angle: 8 for most of those." unit="deg" value={h.taperDeg} min={D.limits.taperDeg[0]} max={D.limits.taperDeg[1]} step={1} testId="hole-taper" onCommit={(taperDeg) => set({ taperDeg }, 'taper')} />}
          {h.type === 'threaded' && <NumberField label="Pitch" description="How far the bolt goes in with one turn" value={h.pitchMm!} min={boltDefaults.limits.pitchMm[0]} max={boltDefaults.limits.pitchMm[1]} step={0.05} testId="hole-pitch" onCommit={(pitchMm) => set({ pitchMm }, 'pitch')} />}
          {h.type === 'threaded' && <NumberField label="Room" description="How far the thread stands back on each side. More when the bolt is hard to turn in." value={h.roomMm!} min={0} max={boltDefaults.limits.roomMm[1]} step={0.05} testId="hole-room" onCommit={(roomMm) => set({ roomMm }, 'room')} />}
          {top && <NumberField label={nut ? 'Nut width' : bearing ? 'Seat width' : 'Head width'} description={nut ? 'From flat side to flat side' : undefined} value={h.topMm} min={D.limits.topMm[0]} max={D.limits.topMm[1]} step={0.1} testId="hole-top" onCommit={(topMm) => set({ topMm }, 'top')} />}
          {top && h.type !== 'countersunk' && <NumberField label={nut ? 'Nut height' : bearing ? 'Seat depth' : 'Head height'} value={h.topDeepMm} min={0.1} max={D.limits.depthMm[1]} step={0.1} testId="hole-top-deep" onCommit={(topDeepMm) => set({ topDeepMm }, 'topDeep')} />}
          {nut && h.nutFrom === 'side' && <NumberField label="Under the face" description="How much plastic is between this face and the nut" value={h.atMm} min={0.4} max={D.limits.depthMm[1]} step={0.5} testId="hole-at" onCommit={(atMm) => set({ atMm }, 'at')} />}
          {h.own && <button type="button" className="btn btn-small" data-testid="hole-usual" onClick={() => change({ ...chosen(h, {}), own: false }, { key: 'usual' })}>The usual numbers for {h.size}</button>}
        </>
      )}
      <div className="hole-ends">
        <button type="button" className="btn" data-testid="hole-another" onClick={() => startHole(h.type)}><Copy aria-hidden /> Another one</button>
        <button type="button" className="btn" data-testid="hole-delete" onClick={deleteHole}><Trash2 aria-hidden /> Delete</button>
      </div>
    </section>
  );
}

const nameOf = (h: HardwareHole): string => `${HOLE_LABELS[h.type]} ${h.size}`;
/** Below the properties of an opened model with holes: each opens its own panel, as a click on it in the view does. Our own parts have them in Extra shaping. */
export function HolesOnPart() {
  const id = useApp((s) => (s.selection.length === 1 ? s.selection[0]! : null)), node = useApp((s) => (id ? s.project.nodes[id] : undefined)), project = useApp((s) => s.project), editor = useAppTab() === 'editor';
  if (!id || node?.kind !== 'mesh' || !editor) return null;
  const list = holesOn(project, id);
  if (!list.length) return null;
  return (
    <section className="panel inspector simple" aria-label="Holes for screws in this part" data-testid="holes-on-part">
      <h2 className="simple-title">Holes for screws</h2>
      <div className="hole-list">
        {list.map((h) => <button key={h.id} type="button" className="btn" disabled={node.locked} aria-label={`Change ${nameOf(h)}`} onClick={() => openHole(id, h.id)}><HoleIcon type={h.type} size={18} /> <span>{nameOf(h)}</span></button>)}
      </div>
    </section>
  );
}
