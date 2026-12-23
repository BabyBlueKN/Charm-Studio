/**
 * The last step on the phone: a file, and the way to the computer. Bambu Studio does not run on a phone,
 * so the file is made first and then passed on with the phone's own share menu, or kept in its Files app.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FileBox } from 'lucide-react';
import { FILE_EXTENSION, fileNameFor, serializeProject, type Project } from '@charm-studio/document';
import { collectFiles, downloadBytes, safeFileName, type MadeFile } from '@charm-studio/io';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { NOT_SLICED, NOT_TESTED, nextSteps, type Step } from '../state/wording';
import { exportBambu, savesHandles, savesShapesOnly, setExportQuality, usePrinting } from '../printing/printing';
import { EXPORT_QUALITIES } from '../printing/exportQuality';
import { glueStep } from '../ui/SimpleExport';
import { wasSaved } from './cookie';
import { Fold } from './Fold';

type Kind = 'print' | 'stl' | 'design';
/** Files that are ready to go, and the design they were made from. */
export interface Ready { kind: Kind; files: MadeFile[]; project: Project; steps: Step[] }

const listed = (words: readonly string[]) => (words.length < 2 ? words[0] ?? '' : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

async function make(kind: Kind): Promise<Ready | null> {
  let saved: string[] | null = null;
  const files = await collectFiles(async () => {
    if (kind === 'print') saved = await exportBambu();
    else if (kind === 'stl') await A.exportStl(false);
    // Not named JSON: a phone may put that at the end of the file's name.
    else downloadBytes(new TextEncoder().encode(serializeProject(docStore.project)), safeFileName(fileNameFor(docStore.project), FILE_EXTENSION));
  });
  // Those messages say that it is saved. Here that comes next.
  useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.kind !== 'success' && t.kind !== 'info') }));
  if (!files.length || (kind === 'print' && !saved)) return null;
  const project = docStore.project, names = files.map((f) => f.name);
  const steps = kind === 'print'
    ? nextSteps(listed(names), { ...(project.printing.apart && !savesHandles(project) ? { apart: names } : {}), shapesOnly: savesShapesOnly(project), handlesOnly: savesHandles(project), ...glueStep(project) })
    : kind === 'stl'
      ? [{ title: 'Open the file', body: `Open ${listed(names)} in your print program. It holds the shapes only: choose the printer and the filament there.` }]
      : [{ title: 'Open the design', body: `In Charm Studio on the computer, choose My designs, then “Open a file”, and pick ${listed(names)}.` }];
  return { kind, files, project, steps };
}

export interface Saving { file: Ready | null; busy: boolean; run: (kind: Kind) => void }
/** The file of the design as it is now: after any change it has to be made again. */
export function useSaving(): Saving {
  const [made, setMade] = useState<Ready | null>(null), [busy, setBusy] = useState(false), project = useApp((s) => s.project);
  const run = (kind: Kind) => {
    setBusy(true);
    void make(kind).then((r) => { if (r) { setMade(r); wasSaved(); } }, () => toast('The file could not be made. Try again.', 'error', 7000)).finally(() => setBusy(false));
  };
  return { file: made?.project === project ? made : null, busy, run };
}

/** The last step: what the file will be. Its button is at the bottom of the screen. */
export function SaveFor({ ready, saving: { busy, run } }: { ready: boolean; saving: Saving }) {
  const project = useApp((s) => s.project), quality = usePrinting((s) => s.exportQuality);
  const shapesOnly = savesShapesOnly(project, quality), printer = project.printing.printer, nozzles = printer && [...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ');
  const parts = project.rootIds.map((id) => project.nodes[id]!).filter((n) => n.visible && n.role === 'solid');
  const choice = EXPORT_QUALITIES.find((q) => q.id === quality)!, warn = shapesOnly ? NOT_TESTED : NOT_SLICED;
  return <>
    <ul className="phone-parts" aria-label="In the file">{parts.map((n) => <li key={n.id}><Check aria-hidden />{n.name}</li>)}</ul>
    {!savesHandles(project) && printer && <label className="phone-row">Print quality<select value={quality} data-testid="phone-quality" onChange={(e) => setExportQuality(e.target.value as typeof quality)}>{EXPORT_QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></label>}
    <p>{shapesOnly ? 'Shapes only, with no print settings.' : `${choice.name} print settings${printer ? ` for a ${printer.modelName}, ${nozzles} mm nozzle` : ''}.`}</p>
    <Fold tone="look" testId="phone-unchecked" title={warn.title}><p>{shapesOnly ? `${NOT_TESTED.hold} ${NOT_TESTED.saveAnyway}` : NOT_SLICED.body}</p><p>The cookie only shows the result: it is not in the file.</p></Fold>
    <Fold tone="more" title="Other files">
      <button type="button" disabled={!ready || busy} onClick={() => run('design')}>The design itself<small>To go on with it on your computer</small></button>
      <button type="button" disabled={!ready || busy} onClick={() => run('stl')}>STL file<small>The shapes, for other print programs</small></button>
    </Fold>
  </>;
}

const filesOf = (r: Ready) => r.files.map((f) => new File([f.bytes as BlobPart], f.name, { type: f.type }));

/** The phone can pass these files on. Only over https, and not every phone takes every kind of file. */
function canSend(files: File[]): boolean {
  try {
    return !!navigator.canShare?.({ files });
  } catch {
    return false;
  }
}

/** The address of the owner's own private network (docs/DEPLOYMENT.md), where the phone and the computer know each other. */
const PRIVATE = /\.ts\.net$/;

/** The file is there: send it to the computer, or keep it on the phone. */
export function FileReady({ ready, bar }: { ready: Ready; /** Where its buttons go, at the bottom of the screen. */ bar: HTMLElement | null }) {
  const [kept, setKept] = useState<Ready | null>(null);
  const [files] = useState(() => filesOf(ready)), [sends] = useState(() => canSend(files));
  const one = files.length === 1;
  const send = async () => {
    try {
      await navigator.share({ files });
    } catch (e) {
      // Closing the menu is a choice, not a fault.
      if (!(e instanceof Error && e.name === 'AbortError')) toast(`The phone could not send ${one ? 'it' : 'them'}. Use “Keep on this phone”.`, 'warning', 7000);
    }
  };
  const keep = async () => {
    for (const [i, f] of ready.files.entries()) {
      // Browsers can drop a download that starts in the same moment as another.
      if (i) await new Promise((r) => setTimeout(r, 400));
      downloadBytes(f.bytes, f.name, f.type);
    }
    setKept(ready);
  };
  return <>
    <ul className="phone-files">{files.map((f) => <li key={f.name}><FileBox aria-hidden /><span>{f.name}</span></li>)}</ul>
    {bar && createPortal(<>
      <button type="button" className={sends ? undefined : 'phone-primary'} onClick={() => void keep()}>Keep on this phone</button>
      {sends && <button type="button" className="phone-primary" onClick={() => void send()}>Send to my computer</button>}
    </>, bar)}
    <p role="status">{kept === ready ? `Look in Downloads. On an iPhone that is in the Files app.${sends ? '' : ` Send ${one ? 'it' : 'them'} to your computer from there.`}` : ''}</p>
    {sends && <p>{PRIVATE.test(location.hostname) ? 'The phone asks how to send it. Choose Tailscale, then your computer: it arrives in the Downloads folder there. Mail works too.' : 'The phone asks how to send it, for example by mail.'}</p>}
    <h3>Then, on your computer</h3>
    {ready.kind === 'print' && <p>Bambu Studio does not run on a phone.</p>}
    <ol>{ready.steps.map((s) => <li key={s.title}><strong>{s.title}</strong><p>{s.body}</p></li>)}</ol>
  </>;
}
