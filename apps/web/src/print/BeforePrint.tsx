/**
 * What to see to before a print, and what matters about each filament (W-65, slice 5): the plate, the nozzle, dry filament, how well it holds across the
 * layers. Every figure comes from the list of filaments or from the profiles of Bambu Studio; none is a value of this program.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { filamentById, printerById, type BambuCatalog } from '@charm-studio/catalog';
import { filamentFactsDefaults } from '@charm-studio/defaults';
import { filamentFactsInWorker } from '../export/client';
import type { FilamentFacts } from '../export/worker';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { filamentNote, type PrintsOn } from './filamentNote';

const known = new Map<string, FilamentFacts | null>();
/** Of these profiles, as soon as they are read. */
function useFacts(names: readonly string[]): (name: string | undefined) => FilamentFacts | null {
  const [, again] = useState(0), list = names.join('|');
  useEffect(() => {
    const ask = names.filter((n) => !known.has(n));
    if (!ask.length) return;
    let gone = false;
    // Only a remark: without it everything works as before.
    filamentFactsInWorker(ask).then((r) => { for (const n of ask) known.set(n, r[n] ?? null); if (!gone) again((k) => k + 1); }, () => undefined);
    return () => { gone = true; };
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  return (name) => (name && known.get(name)) || null;
}
const listed = (l: readonly string[]): string => (l.length > 1 ? `${l.slice(0, -1).join(', ')} or ${l.at(-1)!}` : l[0]!);

/** One line for each filament of the list above it that has something to say, so that ten colours of one filament do not say it ten times. */
export function FilamentNotes({ catalog, products, on, standing = [] }: { catalog: BambuCatalog | null; products: readonly string[]; on: PrintsOn | null; /** Those with a peg or a pin that is printed standing up. */ standing?: readonly string[] }) {
  const machine = catalog && on ? printerById(catalog, on.modelId)?.presets.find((p) => p.nozzleMm === on.nozzleMm)?.name : undefined, presetOf = (id: string): string | undefined => (catalog && filamentById(catalog, id)?.presets.find((p) => p.printerPresets.includes(machine ?? ''))?.name) || undefined;
  const ids = [...new Set(products)], usual = presetOf(filamentFactsDefaults.usualProduct), facts = useFacts([...ids.map(presetOf), usual].filter((n) => n !== undefined)), across = (n: string | undefined): number | null => facts(n)?.acrossKjM2 ?? null, usually = across(usual);
  if (!catalog || !on) return null;
  return ids.map((id) => {
    const note = filamentNote(catalog, id, on, across), name = filamentById(catalog, id)?.name.replace(/^Bambu /, '');
    if (!note || (note.weak === null && !note.notOn.length && !note.noProfile)) return null;
    const says = [note.noProfile && `no profile for a ${on.nozzleMm} mm nozzle`, note.badPlate ? `not on the ${on.bedType}, choose another plate` : note.notOn.length > 0 && `not on the ${listed(note.notOn)}`, note.weak !== null && (standing.includes(id) ? 'weak across the layers, its pegs that stand up can snap' : 'weak across the layers')].filter(Boolean).join('; ');
    return (
      <p key={id} className={`print-filament-note${note.badPlate || note.noProfile ? ' bad' : ''}`} data-testid="print-filament-note">
        <span>{name}: {says}</span>
        <HelpMark name={`${name}: why does that matter?`}>{helpLines(
          note.weak !== null && `Its layers hold together less well, so thin parts that stand up break more easily. Bambu Studio's profile says ${note.weak} kJ/m² across the layers${usually ? `; PLA Basic has ${usually}` : ''}.`,
          note.weak !== null && standing.includes(id) && 'A thicker peg, “Slides in” or a stronger filament for that part holds better.',
          note.notOn.length > 0 && `Bambu Studio has no bed temperature for it on the ${listed(note.notOn)}: it may not hold there, or not come off again.`,
          note.noProfile && 'Bambu Studio has no settings of this filament for this printer and nozzle. Choose another filament or nozzle.',
        )}</HelpMark>
      </p>
    );
  });
}

/** Four things to look at before a print. */
export function BeforePrint({ catalog, on, products }: { catalog: BambuCatalog | null; on: PrintsOn | null; /** What it prints with. */ products: readonly string[] }) {
  if (!catalog || !on) return null;
  const dry = new Map<string, Set<string>>();
  for (const id of new Set(products)) {
    const f = filamentById(catalog, id);
    if (f?.drying.tempC && f.drying.hours) { const k = `${f.drying.tempC}\u00a0°C, ${f.drying.hours}\u00a0h`; dry.set(k, (dry.get(k) ?? new Set()).add(f.name.replace(/^Bambu /, ''))); }
  }
  const rows: [string, string[], string][] = [
    ['Plate on the printer', [on.bedType], 'The temperatures in the file are for this plate. On another one the print may come off, or not come off at all.'],
    ['Plate is clean', ['Dish soap, warm water'], 'Grease from fingers is the most common reason why a print comes off the plate. Wash it, let it dry and touch only its edges.'],
    ['Nozzle in the printer', [`${on.nozzleMm}\u00a0mm`], 'The file is made for this nozzle. With another one the lines are too thick or too thin.'],
    ['Filament is dry', dry.size ? [...dry].map(([k, names]) => (dry.size > 1 ? `${[...names].join(', ')}: ${k}` : k)) : ['As its box says'], 'Damp filament makes strings and weak, rough prints. The temperature and hours are those Bambu Studio lists for drying it in the AMS.'],
  ];
  return (
    <ReadOnce title="Before you print" testId="print-first">
      {rows.map(([what, is, help]) => <div key={what} className="print-row"><span><span>{what}</span><HelpMark name={`${what}: why?`}>{help}</HelpMark></span><strong>{is.map((t) => <span key={t}>{t}</span>)}</strong></div>)}
    </ReadOnce>
  );
}

const READ = 'charm-studio.print.before-read', READ_MS = 4000;
const wasRead = (): boolean => { try { return localStorage.getItem(READ) === '1'; } catch { return false; } };
const setRead = (): void => { try { localStorage.setItem(READ, '1'); } catch { /* It is open again next time. */ } };
/** Open until it was read: closed by hand, or in sight for a while; then closed from the next visit on. */
function ReadOnce({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  const [open, setOpen] = useState(() => !wasRead()), box = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (!open || typeof IntersectionObserver === 'undefined') return;
    let soon: ReturnType<typeof setTimeout> | undefined;
    const seen = new IntersectionObserver(([e]) => { clearTimeout(soon); if (e?.isIntersecting) soon = setTimeout(setRead, READ_MS); }, { threshold: 0.95 });
    seen.observe(box.current!);
    return () => { clearTimeout(soon); seen.disconnect(); };
  }, [open]);
  return (
    <section className="print-group" aria-label={title} data-testid={testId}>
      <details className="print-more" ref={box} open={open} onToggle={(e) => { const to = e.currentTarget.open; if (!to) setRead(); setOpen(to); }}>
        <summary><span>{title}</span></summary>
        {children}
      </details>
    </section>
  );
}
