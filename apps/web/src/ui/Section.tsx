/**
 * A section of the properties panel: a tinted card with an icon and a large title that folds away.
 * Its colour says what it is about and is the same wherever that subject appears. Which sections
 * are folded is remembered in this browser.
 */
import { useState, type ReactNode } from 'react';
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

/**
 * `defaultOpen={false}` starts folded (for settings most people never change); opening it is then
 * remembered as "+key" in the same store. `id` is also the toggle's test id (`section-<id>`).
 * `hint`: its value while it is folded, on the line of the title. `help`: what it is, behind "?".
 */
export function Section({ title, children, id, defaultOpen = true, hint, help, kind = 'more', icon }: { title: string; children: ReactNode; id?: string; defaultOpen?: boolean; hint?: ReactNode; help?: ReactNode; kind?: SectionKind; icon?: LucideIcon }) {
  const key = id ?? title;
  const mark = defaultOpen ? key : `+${key}`;
  const [open, setOpen] = useState(() => (defaultOpen ? !load().has(mark) : load().has(mark)));
  const toggle = () => {
    const s = load();
    const now = !open;
    // A default-open section is stored when folded; a default-folded one when opened.
    if (now === defaultOpen) s.delete(mark);
    else s.add(mark);
    save(s);
    setOpen(now);
  };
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
