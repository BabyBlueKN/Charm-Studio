/**
 * The clip of a tool, beside its button: when the button is pointed at or reached with the keys, and by itself the first time the tool is
 * chosen. It knows the buttons by their names (catalogue.ts), so the places that have them need nothing for it. It only shows: nothing in it
 * can be pressed, the next press or key takes it away, and it never lies on the button or the model.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { workspaceDefaults } from '@charm-studio/defaults';
import { useWorkspace } from '../state/workspace';
import { useShownTheme } from '../ui/theme';
import { clipOf, toolAt, TOOLS, type ToolName } from './catalogue';
import { placeClip, type Box } from './place';
import { isSeen, setSeen, unSee } from './seen';
import { ToolClip } from './ToolClip';
import { Tap } from '../ui/Tap';

/** Longer than the panel takes to change beside a tool that was chosen, ms. A frame counts as `FRAME` at most: a computer that is busy making the panel shows nothing meanwhile. */
const STAYS = 400, FRAME = 50;
const { waitMs, widthsPx } = workspaceDefaults.clips;
/** The place of the model on the screen, told by the view that shows it. */
export const modelPlace: { of: (() => Box | null) | null } = { of: null };

interface Shown { name: ToolName; button: HTMLElement; /** It came because the tool was chosen: it stays until it has been played. */ chosen: boolean }

export function ClipPop() {
  const on = useWorkspace((s) => s.clips), theme = useShownTheme(), [shown, setShown] = useState<Shown | null>(null), [at, setAt] = useState<ReturnType<typeof placeClip>>(null), pop = useRef<HTMLDivElement>(null), look = useRef<(() => boolean) | null>(null), counted = useRef<Shown | null>(null);
  useEffect(() => {
    document.documentElement.classList.toggle('with-clips', on);
    if (!on) return;
    let wait: ReturnType<typeof setTimeout> | undefined, over: HTMLElement | null = null;
    const leave = (): void => { clearTimeout(wait); over = null; setShown((s) => (s?.chosen ? s : null)); };
    const point = (target: EventTarget | null): void => {
      const tool = toolAt(target);
      if (tool?.button === over) return;
      leave();
      if (!tool) return;
      over = tool.button;
      wait = setTimeout(() => { if (tool.button.isConnected) setShown({ ...tool, chosen: false }); }, waitMs);
    };
    // A finger does not point: it presses.
    const pointed = (e: PointerEvent): void => { if (e.pointerType !== 'touch') point(e.target); };
    const focused = (e: FocusEvent): void => { if (e.target instanceof Element && e.target.matches(':focus-visible')) point(e.target); else leave(); };
    const pressed = (): void => { clearTimeout(wait); setShown(null); };
    const chosen = (e: MouseEvent): void => {
      const tool = toolAt(e.target);
      if (!tool || isSeen(tool.name)) return;
      // The window of such a tool shows it, in its card.
      if ('own' in TOOLS[tool.name]) return setSeen(tool.name);
      setShown({ ...tool, chosen: true });
    };
    const key = (e: KeyboardEvent): void => { if (e.key !== 'Tab' && e.key !== 'Shift') pressed(); };
    document.addEventListener('pointerover', pointed);
    document.documentElement.addEventListener('pointerleave', leave);
    document.addEventListener('focusin', focused);
    document.addEventListener('pointerdown', pressed, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('click', chosen);
    return () => {
      leave();
      setShown(null);
      document.removeEventListener('pointerover', pointed);
      document.documentElement.removeEventListener('pointerleave', leave);
      document.removeEventListener('focusin', focused);
      document.removeEventListener('pointerdown', pressed, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('click', chosen);
    };
  }, [on]);
  const there = !!shown && on && !!clipOf(shown.name, theme);
  useLayoutEffect(() => {
    if (!there || !shown) return setAt(null);
    /** Whether there is room for it now. */
    const place = (): boolean => {
      const box = pop.current;
      if (!box) return false;
      // The room for each width: the text under the picture is higher when it is narrow.
      const own = box.style.width, sizes = widthsPx.map((w) => { box.style.width = `${w}px`; return { width: w, height: box.offsetHeight }; }), b = shown.button.getBoundingClientRect(), tools = (shown.button.closest('[role="group"], [role="tablist"]') ?? shown.button).getBoundingClientRect(), view = document.querySelector('.model-view')?.getBoundingClientRect();
      // The tools beside the model, when the button is one of the panel or a tile.
      const others = [...document.querySelectorAll('.model-view > .tool-rail-3d')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      box.style.width = own;
      // What can be pressed in the panel. A clip that comes by itself lies on none of it; one that is pointed at goes with the pointer.
      const presses = [...document.querySelectorAll('.model-side :is(button, a[href], input, select, textarea, summary, label, [role="slider"])')].filter((e) => !shown.button.contains(e)).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
      const next = b.width ? placeClip(b, tools, modelPlace.of?.() ?? null, sizes, { width: innerWidth, height: innerHeight }, view, others, presses, shown.chosen) : null;
      setAt((was) => (was && next && was.left === next.left && was.top === next.top && was.size === next.size ? was : next));
      // The panel may go on growing for seconds, such as in Paint until the colors of the model are known: a clip that had to make room for it was not seen.
      if (!next && counted.current === shown) { counted.current = null; unSee(shown.name); }
      return !!next;
    };
    look.current = place;
    place();
    // A tool that was chosen changes the panel beside it a moment later.
    const again = setInterval(place, 250);
    addEventListener('resize', place);
    return () => { look.current = null; clearInterval(again); removeEventListener('resize', place); };
  }, [there, shown]);
  // It counts as seen once it is there and stays: in a window without room for it, it comes the next time there is some.
  const lies = !!at, came = there && shown?.chosen ? shown.name : null;
  useEffect(() => {
    if (!lies || !came) return;
    let before = performance.now(), long = 0;
    const count = (now: number): void => {
      long += Math.min(FRAME, Math.max(0, now - before));
      before = now;
      // The room is asked for once more: the panel may have changed since it was looked at last.
      if (long < STAYS) frame = requestAnimationFrame(count);
      else if (look.current?.() && !isSeen(came)) { counted.current = shown; setSeen(came); }
    };
    let frame = requestAnimationFrame(count);
    return () => cancelAnimationFrame(frame);
  }, [lies, came, shown]);
  if (!there || !shown) return null;
  const { name, about } = TOOLS[shown.name];
  // What it says is what the button says already to a screen reader.
  return (
    <div ref={pop} className="clip-pop" aria-hidden="true" data-testid="clip-pop" style={at ? { left: at.left, top: at.top, width: widthsPx[at.size] } : { visibility: 'hidden' }}>
      <ToolClip of={shown.name} onEnd={() => { if (at && look.current?.()) setSeen(shown.name); if (shown.chosen) setShown(null); }} />
      <p><Tap><strong>{name}</strong> {about}</Tap></p>
    </div>
  );
}
