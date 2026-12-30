/** The category "Mechanical" of the 3D Editor (W-86): what can be put into a part, and parts of their own. */
import { HOLE_LABELS, HOLE_TYPES, type HoleType } from '@charm-studio/document';
import { HoleIcon } from './HoleIcon';
import { startHole, stopPlacing, useHoles } from './holes';
import { MechIcon, type MechKind } from './MechIcon';
import { firstPart } from './choices';
import { addPart } from './parts';
import './mechanical.css';

export const HOLE_WORDS: Record<HoleType, string> = {
  insert: 'a hole for a metal thread that is melted in with a soldering iron. For screws that go in and out often',
  through: 'a hole the screw goes through freely',
  countersunk: 'a hole for a flat screw head that ends level with the surface',
  counterbored: 'a hole with room for a round screw head to go in',
  nut: 'a hole with a pocket that holds a nut, from the surface or slid in from the side',
  tapped: 'a narrow hole; the screw cuts its own thread into the plastic',
  threaded: 'a hole with a printed thread for a bolt',
  bearing: 'a round seat for a ball bearing, with room for the shaft behind it',
};

const PARTS: [MechKind, string, string][] = [
  ['bolt', 'Bolt', 'a bolt to print, with five heads to choose from'],
  ['nut', 'Nut', 'a nut to print, with a thread that fits the bolts'],
  ['washer', 'Washer', 'a flat ring to go under a head or a nut'],
  ['rod', 'Threaded rod', 'a rod with a thread from end to end'],
  ['post', 'Screw post', 'a round post with a hole for a screw, or a spacer between two parts'],
  ['knob', 'Knob', 'a knob to turn by hand, for a screw or on a shaft'],
  ['hinge', 'Hinge', 'two halves that turn on a screw or a piece of filament'],
  ['gear', 'Gear', 'a wheel with teeth; a second one that fits comes with one press'],
];

export function MechanicalTools({ done }: { done: () => void }) {
  const placing = useHoles((s) => s.placing);
  return (
    <>
      <p className="mech-head">Into a part</p>
      {HOLE_TYPES.map((t) => (
        <button key={t} type="button" className={`rb-btn${placing === t ? ' on' : ''}`} aria-pressed={placing === t} data-testid={`rb-hole-${t}`} title={`${HOLE_LABELS[t]}: ${HOLE_WORDS[t]}. Press this, then click the place`} onClick={() => { startHole(t); done(); }}>
          <HoleIcon type={t} /><span>{HOLE_LABELS[t]}</span>
        </button>
      ))}
      <p className="mech-head">Parts of their own</p>
      {PARTS.map(([kind, name, what]) => (
        <button key={kind} type="button" className="rb-btn" data-testid={`rb-mech-${kind}`} title={`${name}: ${what}`} onClick={() => { stopPlacing(); void addPart(firstPart(kind)); done(); }}>
          <MechIcon kind={kind} /><span>{name}</span>
        </button>
      ))}
    </>
  );
}
