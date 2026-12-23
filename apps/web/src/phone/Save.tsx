/**
 * The last step on the phone: a file, and the way to the computer. Bambu Studio does not run on a phone,
 * so the file is made first and then passed on with the phone's own share menu, or kept in its Files app.
 */
import { useState } from 'react';
import { Download, FileBox, Share } from 'lucide-react';
import { FILE_EXTENSION, fileNameFor, serializeProject, type Project } from '@charm-studio/document';
import { collectFiles, downloadBytes, safeFileName, type MadeFile } from '@charm-studio/io';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { NOT_SLICED, NOT_TESTED, nextSteps, type Step } from '../state/wording';
import { exportBambu, savesHandles, savesShapesOnly, usePrinting } from '../printing/printing';
import { EXPORT_QUALITIES } from '../printing/exportQuality';
import { MainButton } from '../ui/MainButton';
import { glueStep } from '../ui/SimpleExport';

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

/** At the end of the 3D step: what the file will be, and the button that makes it. */
export function SaveFor({ ready, making, done, onReady }: { ready: boolean; /** The parts are being made. */ making: boolean; /** The file is there already. */ done: boolean; onReady: (r: Ready) => void }) {
  const [busy, setBusy] = useState(false);
  const project = useApp((s) => s.project), quality = usePrinting((s) => s.exportQuality);
  const shapesOnly = savesShapesOnly(project, quality), printer = project.printing.printer, nozzles = printer && [...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ');
  const run = (kind: Kind) => {
    setBusy(true);
    void make(kind).then((r) => { if (r) onReady(r); }, () => toast('The file could not be made. Try again.', 'error', 7000)).finally(() => setBusy(false));
  };
  return <>
    {!done && <MainButton ready={ready && !busy} waiting={making && !busy} onPress={() => run('print')} testId="phone-save">{busy ? 'Making your file…' : 'Save for printing'}</MainButton>}
    <p>The cookie only shows the result: it is not in the file. {shapesOnly ? 'The file holds the shapes only, with no print settings.' : `The file has ${EXPORT_QUALITIES.find((q) => q.id === quality)!.name} print settings${printer ? ` for a ${printer.modelName} with a ${nozzles} mm nozzle` : ''}.`}</p>
    <p><strong>{shapesOnly ? NOT_TESTED.title : NOT_SLICED.title}.</strong> {shapesOnly ? `${NOT_TESTED.hold} ${NOT_TESTED.saveAnyway}` : NOT_SLICED.body}</p>
    <details>
      <summary>Other files</summary>
      <button type="button" disabled={!ready || busy} onClick={() => run('design')}>The design itself<small>To go on with it on your computer</small></button>
      <button type="button" disabled={!ready || busy} onClick={() => run('stl')}>STL file<small>The shapes, for other print programs</small></button>
    </details>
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
export function FileReady({ ready }: { ready: Ready }) {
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
    {sends && <button type="button" className="phone-primary" onClick={() => void send()}><Share aria-hidden />Send to my computer</button>}
    <button type="button" className={sends ? undefined : 'phone-primary'} onClick={() => void keep()}><Download aria-hidden />Keep on this phone</button>
    <p role="status">{kept === ready ? `Look in Downloads. On an iPhone that is in the Files app.${sends ? '' : ` Send ${one ? 'it' : 'them'} to your computer from there.`}` : ''}</p>
    {sends && <p>{PRIVATE.test(location.hostname) ? 'The phone asks how to send it. Choose Tailscale, then your computer: it arrives in the Downloads folder there. Mail works too.' : 'The phone asks how to send it, for example by mail.'}</p>}
    <h3>Then, on your computer</h3>
    {ready.kind === 'print' && <p>Bambu Studio does not run on a phone.</p>}
    <ol>{ready.steps.map((s) => <li key={s.title}><strong>{s.title}</strong><p>{s.body}</p></li>)}</ol>
  </>;
}
