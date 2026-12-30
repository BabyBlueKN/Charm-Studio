/**
 * The foot of the panel of every step of 3D Imagine: one button to what comes next, always in the same place, so that the way from opening a
 * model to printing it can be read without knowing it (docs/design/ONE_3D_EDITOR.md). It is the main button once the step has done its own work.
 */
import { ArrowRight } from 'lucide-react';
import { useApp } from '../state/app';
import { isModel } from '../state/sharedModel';
import { useEven } from '../split/even';
import { useFree } from '../split/free';
import { finishPaint, useByHand } from '../split/byHand';
import { useInks } from '../split/inkChoice';
import { uncut, useModel } from '../split/model';
import { lookNow, useReady } from '../split/ready';
import { readyToDo } from '../split/readyWords';
import { useRebuilt } from '../split/rebuilt';
import { useSculpt } from '../split/sculpt';
import { useShift } from '../split/shift';
import { SIDE_STEPS, useSide } from '../split/side';
import { useTouch } from '../split/touch';
import { goToTile, type Tile } from './TileRail';

const NAMES: Record<Tile, string> = { edit: 'Edit', ...Object.fromEntries(SIDE_STEPS.map((s) => [s.id, s.name])) as Record<Exclude<Tile, 'edit'>, string> };

function Foot({ to, main, busy, word = NAMES[to], before }: { to: Tile; main: boolean; busy?: boolean; word?: string; /** What has to end first; false when it does not. */ before?: () => Promise<boolean> }) {
  return (
    <div className="next-step">
      <button type="button" className={`btn btn-next${main ? ' btn-primary' : ''}`} disabled={!!busy} data-testid="next-step" onClick={() => void (before?.() ?? Promise.resolve(true)).then((ended) => { if (ended) goToTile(to); })}>
        <span>Next: {word}</span> <ArrowRight aria-hidden />
      </button>
    </div>
  );
}

/** For a 3D model. Away while something in the panel has a main button of its own. */
export function NextStep() {
  const step = useSide((s) => s.step), painting = useInks((i) => i.panel), ready = useReady(), waits = useByHand((h) => h.ending);
  const own = useModel((s) => !!(s.plan || s.quick || s.plane || s.dots || s.dividing || s.drawing || s.choosing || s.mend || s.base || s.spots || s.around)), busy = useModel((s) => !!s.busy || s.phase !== 'open');
  const hand = [useTouch((t) => t.open), useFree((t) => t.open), useShift((t) => t.open), useSculpt((t) => t.open), useEven((t) => t.open), useRebuilt((t) => !!t.review)].some(Boolean);
  const several = useModel((s) => s.now.parts.length > 1), coloured = useModel((s) => !!s.info?.coloured), painted = useModel((s) => !!s.paint.on), cut = useModel((s) => s.now.cuts.length > 0 && s.now.parts.length > 1);
  const rests = useModel((s) => { const look = uncut(s) ? lookNow(s, ready) : null; return !uncut(s) || (!!look && !readyToDo(look, s.now.cuts).length); });
  if (own || hand) return null;
  const at = painting ? 'paint' : step, last: Tile = several ? 'join' : 'save';
  if (at === 'ready') return <Foot to="cut" main={rests} busy={busy} />;
  if (at === 'cut') return <Foot to={coloured ? 'paint' : last} main={cut} busy={busy} />;
  if (at === 'paint') return <Foot to={last} main={painted || !coloured} busy={busy || waits} {...(painting && { before: finishPaint })} />;
  if (at === 'join') return <Foot to="save" main={several} busy={busy} />;
  return <Foot to="save" word="the plates" main busy={busy} />;
}

/** For Edit: a 3D model goes on to Split, a design of exact shapes to Print. */
export function NextFromEdit() {
  const mesh = useApp((s) => isModel(s.project)), empty = useApp((s) => s.project.rootIds.length === 0);
  return empty ? null : <Foot to={mesh ? 'cut' : 'save'} main={false} />;
}
