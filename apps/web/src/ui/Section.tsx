/**
 * A section of the properties panel: a tinted card with an icon and a large title that folds away.
 * Its colour says what it is about and is the same wherever that subject appears. Which sections
 * are folded is remembered in this browser.
 */
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { HelpMark } from './HelpMark';
import { ChevronDown, Image, Move, Palette, Puzzle, RotateCw, Ruler, Shapes, SlidersHorizontal, type LucideIcon } from 'lucide-react';

/** What a section is about. The colours are the --sec-* tokens in workspace.css. */
export type SectionKind = 'picture' | 'size' | 'shape' | 'parts' | 'colour' | 'position' | 'turn' | 'more';
const ICONS: Record<SectionKind, LucideIcon> = { picture: Image, size: Ruler, shape: Shapes, parts: Puzzle, colour: Palette, position: Move, turn: RotateCw, more: SlidersHorizontal };

const KEY = 'charm-studio.collapsedSections';
/** Key used before the rename to Charm Studio; read once so folded sections survive the update. */
const LEGACY_KEY = 'webcad.collapsedSections';
function load(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? localStorage.getItem(LEGACY_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
function save(s: Set<string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...s]));
  } catch {
    /* private mode: folding just isn't remembered */
  }
}

const useLast = create<{ one: string | null; key: string | null; asked: { key: string } | null }>(() => ({ one: null, key: null, asked: null }));
/** For each group with `one`, those on screen that are open. */
const OPEN = new Map<string, Set<string>>();
/** Open the section with this id, where something outside it leads to it. */
export const unfold = (key: string): void => useLast.setState({ asked: { key } });

/**
 * `defaultOpen={false}` starts folded (for settings most people never change); opening it is then
 * remembered as "+key" in the same store. `id` is also the toggle's test id (`section-<id>`).
 * `force`: open as long as something in it is being done. `one`: of the sections with this name one is open at a time.
 * `hint`: its value while it is folded, on the line of the title. `help`: what it is, behind "?".
 */
export function Section({ title, children, id, defaultOpen = true, hint, help, force = false, one, kind = 'more', icon }: { force?: boolean; one?: string; title: string; children: ReactNode; id?: string; defaultOpen?: boolean; hint?: ReactNode; help?: ReactNode; kind?: SectionKind; icon?: LucideIcon }) {
  const key = id ?? title;
  const mark = defaultOpen ? key : `+${key}`;
  const [mine, setOpen] = useState(() => (defaultOpen ? !load().has(mark) : load().has(mark))), open = mine || force;
  const put = (now: boolean) => {
    const s = load();
    // A default-open section is stored when folded; a default-folded one when opened.
    if (now === defaultOpen) s.delete(mark);
    else s.add(mark);
    save(s);
    setOpen(now);
    if (now && one) useLast.setState({ one, key });
  };
  const toggle = () => { if (!force || !mine) put(!mine); };
  const asked = useLast((s) => s.asked), last = useLast((s) => (one && s.one === one ? s.key : null));
  useEffect(() => {
    if (asked?.key !== key) return;
    useLast.setState({ asked: null });
    if (!mine) put(true);
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps -- each request once
  // Another one of its group was opened, or is being used.
  useEffect(() => { if (force && one) useLast.setState({ one, key }); }, [force, one, key]);
  // Closes in the same step as the other opens: never two open at once, not even for a moment.
  useLayoutEffect(() => { if (last && last !== key && mine) put(false); }, [last]); // eslint-disable-line react-hooks/exhaustive-deps -- only as it changes
  // A browser may remember several as open, from before they were a group: the first one stays.
  useLayoutEffect(() => { if (one && mine && !force && OPEN.get(one)?.size) put(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- as it comes on screen
  useLayoutEffect(() => {
    if (!one || !open) return;
    const all = OPEN.get(one) ?? new Set<string>();
    OPEN.set(one, all.add(key));
    return () => void all.delete(key);
  }, [one, open, key]);
  const Icon = icon ?? ICONS[kind];
  return (
    <div className={`section${open ? '' : ' collapsed'}`} role="group" aria-label={title} data-kind={kind}>
      <h3 className="section-head">
        <button type="button" className="section-toggle" aria-expanded={open} onClick={toggle} data-testid={`section-${key}`}>
          <Icon className="section-icon" aria-hidden />
          <span className="section-name">{title}</span>
          {!open && hint && <small className="section-hint">{hint}</small>}
          <ChevronDown className="section-chevron" aria-hidden />
        </button>
        {help && <HelpMark what={title}>{help}</HelpMark>}
      </h3>
      {open && <div className="section-body">{children}</div>}
    </div>
  );
}
