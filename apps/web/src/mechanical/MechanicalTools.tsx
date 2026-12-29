/** The category "Mechanical" of the 3D Editor (W-86): what can be put into a part. */
import { HOLE_LABELS, HOLE_TYPES, type HoleType } from '@charm-studio/document';
import { HoleIcon } from './HoleIcon';
import { startHole, useHoles } from './holes';

export const HOLE_WORDS: Record<HoleType, string> = {
  insert: 'a hole for a metal thread that is melted in with a soldering iron. For screws that go in and out often',
  through: 'a hole the screw goes through freely',
  countersunk: 'a hole for a flat screw head that ends level with the surface',
  counterbored: 'a hole with room for a round screw head to go in',
  nut: 'a hole with a pocket that holds a nut, from the surface or slid in from the side',
  tapped: 'a narrow hole; the screw cuts its own thread into the plastic',
};

export function MechanicalTools({ done }: { done: () => void }) {
  const placing = useHoles((s) => s.placing);
  return (
    <>
      {HOLE_TYPES.map((t) => (
        <button key={t} type="button" className={`rb-btn${placing === t ? ' on' : ''}`} aria-pressed={placing === t} data-testid={`rb-hole-${t}`} title={`${HOLE_LABELS[t]}: ${HOLE_WORDS[t]}. Press this, then click the place`} onClick={() => { startHole(t); done(); }}>
          <HoleIcon type={t} /><span>{HOLE_LABELS[t]}</span>
        </button>
      ))}
    </>
  );
}
