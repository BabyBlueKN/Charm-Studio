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

export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  const key = id ?? title;
  const [open, setOpen] = useState(() => !load().has(key));
  const toggle = () => {
    const s = load();
    if (open) s.add(key);
    else s.delete(key);
    save(s);
    setOpen(!open);
  };
  return (
    <fieldset className={`section${open ? '' : ' collapsed'}`}>
      <legend>
        <button type="button" className="section-toggle" aria-expanded={open} onClick={toggle}>
          <ChevronDown size={14} className="section-chevron" aria-hidden />
          {title}
        </button>
      </legend>
      {open && children}
    </fieldset>
  );
}
