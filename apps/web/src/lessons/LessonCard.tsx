/**
 * The card of the short lesson that is on, and the ring around the control its step is about. The step is done by using
 * the app itself: the card only watches, and never covers the control. A control that is not on the page is said so.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, Crosshair, GraduationCap, RotateCcw, X } from 'lucide-react';
import { useModel } from '../split/model';
import { DOT, lessonOf, stepBack, type Lesson, type Target, type World } from './lessons';
import { advance, backToMine, finished, goBackTo, inPlace, nextLesson, returnToLesson, startLesson, stopLesson, useLessons, type Run } from './run';
import { findTarget, high, readWorld, sameWorld, wide, type Box, type Found } from './world';
import { Tap } from '../ui/Tap';
import './lessons.css';

const LOOK_MS = 150;
/** What is typed or dragged counts when it has been left alone this long. */
const STILL_MS = 800;
/** A control may be away for a moment while the app works: after this it is missing. */
const GONE_MS = 1500;
const GAP = 16, ROOM = 12;

type Where = 'here' | 'away' | 'missing';
type Look = { where: Where; box: Box | null; target: Target | null };

export function LessonCard() {
  const run = useLessons((s) => s.run);
  return run ? <Card key={run.lesson} run={run} lesson={lessonOf(run.lesson)!} /> : null;
}

function Card({ run, lesson }: { run: Run; lesson: Lesson }) {
  const host = useRef<HTMLElement>(null), [look, setLook] = useState<Look>({ where: 'here', box: null, target: null });
  const over = finished(run), step = lesson.steps[run.step], busy = !run.place, onScreen = !busy && !over;

  // Who starts a lesson with the keyboard goes on from the card.
  useEffect(() => { host.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    if (!onScreen) return setLook({ where: 'here', box: null, target: null });
    let last: World | null = null, since = 0, gone = 0, scrolled: HTMLElement | null = null;
    const tick = (): void => {
      // A dialog over everything, such as Settings: the lesson waits.
      if (document.querySelector('[aria-modal="true"]')) return;
      if (!inPlace(run.place)) return setLook((l) => (l.where === 'away' ? l : { where: 'away', box: null, target: null }));
      const t = Date.now(), now = readWorld();
      if (!last || !sameWorld(last, now)) [last, since] = [now, t];
      advance(now, t - since >= STILL_MS);
      if (useLessons.getState().run !== run) return; // on to the next step, which looks for itself
      const found = findTarget(step!.target);
      if (found) gone = 0;
      else {
        gone ||= t;
        const working = !!useModel.getState().busy && lesson.space === 'splitter', long = t - gone >= GONE_MS && !working;
        const back = long ? stepBack(lesson, run.step, now, run.was!, (x) => !!findTarget([x])) : null;
        if (back !== null) return goBackTo(back);
        return setLook((l) => (!long && l.where === 'here' && !l.box ? l : { where: long ? 'missing' : 'here', box: null, target: null }));
      }
      // Brought into sight once; after that the page is scrolled by the person only.
      if (found.el && scrolled !== found.el && (!found.box || halfHidden(found.el, found.box))) {
        scrolled = found.el;
        found.el.scrollIntoView({ block: 'center' });
        found.box = findTarget([found.target])?.box ?? null;
      }
      setLook((l) => (l.where === 'here' && l.target === found.target && sameBox(l.box, found.box) ? l : { where: 'here', box: found.box, target: found.target }));
    };
    tick();
    const timer = setInterval(tick, LOOK_MS);
    return () => clearInterval(timer);
  }, [run, onScreen, step, lesson]);

  const place = useRoom(host, look.box, `${run.step} ${busy} ${look.where}`);
  const next = over ? nextLesson(run) : undefined;
  const show = (): void => {
    const f: Found | null = findTarget(step!.target);
    // The dots in the view have no place for the keyboard: their numbers in the panel do.
    const el = f?.target === DOT ? document.querySelector<HTMLElement>('[data-testid="dots-dot-0"]') : f?.el ?? null;
    el?.scrollIntoView({ block: 'center' });
    reach(el)?.focus({ preventScroll: true });
  };
  return (
    <>
      {look.box && <div className="lesson-ring" aria-hidden="true" data-testid="lesson-ring" data-target={look.target} style={{ left: look.box.left - 5, top: look.box.top - 5, width: wide(look.box) + 10, height: high(look.box) + 10 }} />}
      <section className={`lesson-card${over ? ' over' : ''}`} ref={host} tabIndex={-1} aria-label={`Lesson: ${lesson.title}`} data-testid="lesson-card" data-lesson={lesson.id} data-step={run.step} data-where={look.where} style={place}
        onKeyDown={(e) => e.stopPropagation() /* keys pressed here are not for the design behind it */}>
        <header>
          {over ? <span className="lesson-tick"><Check size={16} strokeWidth={3} aria-hidden /></span> : <GraduationCap size={18} aria-hidden />}
          <h2>{lesson.title}</h2>
          <button type="button" className="icon-btn" aria-label={over ? 'Close the lesson' : 'Stop the lesson'} title={over ? 'Close' : 'Stop. You can go on later'} data-testid="lesson-stop" onClick={stopLesson}><X size={18} /></button>
        </header>
        <div role="status" className="lesson-say" data-testid="lesson-say">
          {busy ? <p>Getting the lesson ready…</p>
            : over ? <><p><strong>Done.</strong></p><p>{lesson.end}</p></>
            : look.where === 'away' ? <p>This lesson is in another tab. Your own work stays as it is.</p>
            : <>
              <p className="lesson-count">Step {run.step + 1} of {lesson.steps.length}</p>
              <p><Tap><strong>{step!.text}</strong></Tap></p>
              {look.where === 'missing' ? <p>That is not on the screen now. Start the lesson again to go on.</p> : step!.hint && <p className="lesson-hint"><Tap>{step!.hint}</Tap></p>}
            </>}
        </div>
        {!busy && (
          <footer key={over ? 'over' : look.where} /* new buttons, not the old one fading into another */>
            {over ? <>
              {next && <button type="button" className="btn btn-primary" data-testid="lesson-next" onClick={() => void startLesson(next.id)}>Next: {next.title}</button>}
              {run.before && <button type="button" className="btn" data-testid="lesson-back" onClick={() => void backToMine()}>Back to “{run.before.name}”</button>}
              {!next && !run.before && <button type="button" className="btn btn-primary" onClick={stopLesson}>Close</button>}
            </>
              : look.where === 'away' ? <button type="button" className="btn btn-primary" data-testid="lesson-return" onClick={() => void returnToLesson()}>Back to the lesson</button>
              : look.where === 'missing' ? <button type="button" className="btn btn-primary" data-testid="lesson-again" onClick={() => void startLesson(lesson.id, true)}><RotateCcw aria-hidden /> Start again</button>
              : <button type="button" className="btn" data-testid="lesson-show" onClick={show}><Crosshair aria-hidden /> Show me where</button>}
          </footer>
        )}
      </section>
    </>
  );
}

/** A button or field of which a part is scrolled away. A large control, such as a list, never fits whole. */
const halfHidden = (el: HTMLElement, box: Box): boolean => { const full = el.offsetHeight; return full < 120 && high(box) < full - 2; };

/** What takes the keyboard in a control: itself, or the first field or button in it. */
function reach(el: HTMLElement | null): HTMLElement | null {
  const can = 'button:enabled, input:enabled, textarea:enabled, select:enabled, [tabindex]:not([tabindex="-1"])';
  return !el || el.matches(can) ? el : el.querySelector<HTMLElement>(can);
}

const sameBox = (a: Box | null, b: Box | null): boolean => a === b || (!!a && !!b && (['left', 'top', 'right', 'bottom'] as const).every((k) => Math.abs(a[k] - b[k]) < 1));
const over = (a: Box, b: Box): number => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** A corner for the card where it does not lie over the control, nor over the main buttons of the page if that can be helped. */
function useRoom(host: React.RefObject<HTMLElement | null>, box: Box | null, /** Changes with what the card says, so with its size. */ says: string): React.CSSProperties {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null), [turn, setTurn] = useState(0);
  useEffect(() => {
    const again = (): void => setTurn((t) => t + 1);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    setAt((at) => {
      const w = el.offsetWidth, h = el.offsetHeight, bars = document.querySelector('.flowbar, .doc-tabs')?.getBoundingClientRect().bottom ?? 0, foot = Math.min(innerHeight, document.querySelector('.statusbar')?.getBoundingClientRect().top ?? innerHeight);
      const low = Math.max(0, foot - h - GAP), top = bars + GAP, right = Math.max(0, innerWidth - w - GAP), left = Math.min(GAP, right), mid = Math.max(0, (innerWidth - w) / 2);
      const target = box && { left: box.left - ROOM, top: box.top - ROOM, right: box.right + ROOM, bottom: box.bottom + ROOM };
      const others = [...document.querySelectorAll<HTMLElement>('.btn-primary, .model-side')].filter((b) => !el.contains(b) && !b.closest('[inert]')).map((b) => b.getBoundingClientRect());
      const cost = (p: { left: number; top: number }): number => {
        const me = { ...p, right: p.left + w, bottom: p.top + h };
        return (target ? 1000 * over(me, target) : 0) + others.reduce((n, o) => n + over(me, o), 0);
      };
      const inside = at && at.left + w <= innerWidth && at.top + h <= foot && at.top >= bars;
      // It stays where it is while it is in nobody's way.
      if (inside && cost(at) === 0) return at;
      const spots = [{ left, top: low }, { left: right, top: low }, { left: mid, top: low }, { left, top }, { left: right, top }, { left: mid, top }];
      const best = spots.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      return at && best.left === at.left && best.top === at.top ? at : best;
    });
  }, [host, box, says, turn]);
  return at ?? { left: GAP, bottom: GAP };
}
