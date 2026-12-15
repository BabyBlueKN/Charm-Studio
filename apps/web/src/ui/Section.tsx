/** A titled inspector section that folds away; which sections are folded is remembered in this browser. */
import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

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
 */
export function Section({ title, children, id, defaultOpen = true, hint }: { title: string; children: ReactNode; id?: string; defaultOpen?: boolean; hint?: string }) {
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
  return (
    <fieldset className={`section${open ? '' : ' collapsed'}`}>
      <legend>
        <button type="button" className="section-toggle" aria-expanded={open} onClick={toggle} data-testid={`section-${key}`}>
          <ChevronDown size={14} className="section-chevron" aria-hidden />
          {title}
          {!open && hint && <span className="section-hint">{hint}</span>}
        </button>
      </legend>
      {open && children}
    </fieldset>
  );
}
