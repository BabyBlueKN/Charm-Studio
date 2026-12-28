/** Saved prints that wait (W-71): "Printed" takes their grams off the filaments, "Did not finish" a share of them. On Print for what is in view, in the Inventory for all. */
import { useId, useState } from 'react';
import { Check, X } from 'lucide-react';
import { printerById } from '@charm-studio/catalog';
import { aboutGrams } from '../print/costs';
import { gramWords } from '../print/layers';
import { shortSpool } from '../print/words';
import { usePrinting } from '../printing/printing';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { jobGrams } from './jobs';
import { tell, useInventory } from './open';
import { words } from './parts';
import { askAbout, takeBack } from '../state/learnedUse';
import { HowItCameOut } from './HowItCameOut';
import { dropJob, printed, useWaiting, type Waiting } from './waiting';

/** What was just done, with the way back. */
export function Done() {
  const done = useInventory((s) => s.done);
  return <><span role="status" className="stock-done" data-testid="stock-done">{done && <>{done.text} <button type="button" className="link-btn" data-testid="stock-undo" onClick={() => { done.undo(); tell(null); }}>Undo</button></>}</span><HowItCameOut /></>;
}

const Help = () => <HelpMark name="What does Printed do?">{helpLines('The app cannot see what your printer does. So a saved print waits here, and its filament counts as planned.', 'Printed takes its grams off your filaments. The same design saved again takes the place of the first; a figure saved for another printer waits beside it.', 'If you will not print it, remove it: nothing is taken off.')}</HelpMark>;

function One({ job: { item, at }, here }: { job: Waiting; /** On the page of the design itself, with little room: what it is, is known there. */ here?: string }) {
  const [open, setOpen] = useState(false), [part, setPart] = useState(50), id = useId(), all = jobGrams(item), says = (g: number): string => (item.about ? aboutGrams(g) : gramWords(g));
  const off = (share: number): void => {
    const r = printed(item.id, share);
    if (!r) return;
    const print = askAbout({ id: item.id, name: item.name, at, materials: item.uses.filter((u) => u.of.productId).map((u) => u.of.name) });
    const gone = r.missing.map((u) => shortSpool(u.of.name, u.of.colourName));
    tell({ text: [r.grams > 0 && `${gramWords(r.grams)} taken off.`, gone.length > 0 && `Not on your list: ${gone.join(' and ')}.`].filter(Boolean).join(' '), undo: () => { r.undo(); takeBack(print); } });
  };
  const failed = <button type="button" className="link-btn" aria-expanded={open} aria-controls={id} data-testid="wait-failed" onClick={() => setOpen(!open)}>Did not finish</button>;
  return (
    <li className="wait-one" data-testid="wait-one">
      <div className="wait-line">
        <span className="wait-what"><strong title={item.name}>{here ?? item.name}</strong><span><span className="wait-dots" aria-hidden>{item.uses.slice(0, 8).map((u, i) => <i key={i} style={{ background: u.of.hex }} />)}</span>{says(all)} {here && failed}</span></span>
        <button type="button" className="btn" data-testid="wait-printed" aria-label={`Printed: ${item.name}`} onClick={() => off(1)}><Check aria-hidden /> Printed</button>
        {!here && <>{failed}<button type="button" className="icon-btn" title="Do not print it" aria-label={`Do not print ${item.name}`} data-testid="wait-drop" onClick={() => tell({ text: `${item.name} does not wait any more.`, undo: dropJob(item.id) })}><X aria-hidden /></button></>}
      </div>
      {open && (
        <div className="wait-part" id={id}>
          <label>How far did it get? <input type="range" min={5} max={95} step={5} value={part} data-testid="wait-share" onChange={(e) => setPart(Number(e.target.value))} /> <output>{part} %</output></label>
          <button type="button" className="btn" data-testid="wait-part" onClick={() => off(part / 100)}>Take off {says((all * part) / 100)}</button>
        </div>
      )}
    </li>
  );
}

/** Of the design or model in view, over its save button. */
export function WaitingHere({ subject }: { subject: string }) {
  const all = useWaiting((s) => s.jobs), cat = usePrinting((s) => s.catalog), jobs = all.filter((j) => j.key === subject || j.key.startsWith(`${subject} `));
  /** The side of a design, or the printer. */
  const which = (part: string): string => { const [id = '', ...more] = part.split(' '), name = cat && printerById(cat, id)?.name.replace(/^Bambu Lab /, ''); return name ? [name, ...(more.length ? [more.join(' ')] : [])].join(', ') : part; };
  return (
    <div className="waiting here" data-testid="waiting-here">
      <Done />
      {jobs.length > 0 && <ul aria-label="Saved, not printed yet">{jobs.map((j) => <One key={`${j.key} ${j.at}`} job={j} here={`Saved, not printed yet${j.key === subject ? '' : `: ${which(j.key.slice(subject.length + 1))}`}`} />)}</ul>}
    </div>
  );
}
/** All of them, over the list of filaments. More than a few are folded away. */
const FEW = 2;
export function WaitingAll() {
  const jobs = useWaiting((s) => s.jobs), [open, setOpen] = useState(false), shown = open ? jobs : jobs.slice(0, FEW);
  if (!jobs.length) return null;
  return (
    <section className="waiting" aria-label="Saved, not printed yet" data-testid="waiting">
      <p><strong>Saved, not printed yet</strong> <span>{words(jobs.length, 'print')}, {gramWords(jobs.reduce((n, j) => n + jobGrams(j.item), 0))} planned</span> <Help />
        {jobs.length > FEW && <button type="button" className="link-btn" aria-expanded={open} data-testid="waiting-more" onClick={() => setOpen(!open)}>{open ? 'Show fewer' : `Show all ${jobs.length}`}</button>}</p>
      <ul>{shown.map((j) => <One key={`${j.key} ${j.at}`} job={j} />)}</ul>
    </section>
  );
}
