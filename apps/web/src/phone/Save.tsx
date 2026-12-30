/**
 * The last step on the phone: a file, and the way to the computer. Bambu Studio does not run on a phone,
 * so the file is made first and then passed on with the phone's own share menu, or kept in its Files app.
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileBox } from 'lucide-react';
import { FILE_EXTENSION, fileNameFor, serializeProject, type Project } from '@charm-studio/document';
import { collectFiles, downloadBytes, safeFileName, type MadeFile } from '@charm-studio/io';
import * as A from '../state/actions';
import { docStore, toast, useApp } from '../state/app';
import { wordsSettled } from '../state/textEdit';
import { nextSteps, tooLargeWords, type Step } from '../state/wording';
import { saveMade, type Made } from '../printing/madeFiles';
import { exportBambu, savesHandles, savesShapesOnly } from '../printing/printing';
import { glueStep } from '../ui/SimpleExport';
import { HelpMark } from '../ui/HelpMark';
import { AtComputer } from '../ui/Tap';
import { wasSaved } from './cookie';

type Kind = 'print' | 'stl' | 'design';
/** Files that are ready to go, and the design they were made from. */
export interface Ready { kind: Kind; files: MadeFile[]; project: Project; steps: Step[] }

const listed = (words: readonly string[]) => (words.length < 2 ? words[0] ?? '' : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** `made`: the very file whose layers were looked at, when there is one. */
async function make(kind: Kind, made: Made | null): Promise<Ready | null> {
  await wordsSettled();
  let saved: string[] | null = null, project = docStore.project;
  const files = await collectFiles(async () => {
    if (kind === 'print') {
      const got = made ? { files: await saveMade(made), of: made.of ?? project } : await exportBambu();
      // As it was when the file was made: what was changed since is not in it.
      if (got) ({ files: saved, of: project } = got);
    }
    else if (kind === 'stl') await A.exportStl(false);
    // Not named JSON: a phone may put that at the end of the file's name.
    else downloadBytes(new TextEncoder().encode(serializeProject(docStore.project)), safeFileName(fileNameFor(docStore.project), FILE_EXTENSION));
  });
  // Those messages say that it is saved. Here that comes next.
  useApp.setState((s) => ({ toasts: s.toasts.filter((t) => t.kind !== 'success' && t.kind !== 'info') }));
  if (!files.length || (kind === 'print' && !saved)) return null;
  const names = files.map((f) => f.name);
  const steps = kind === 'print'
    ? nextSteps(listed(names), { ...(project.printing.apart && !savesHandles(project) ? { apart: names } : {}), shapesOnly: savesShapesOnly(project), handlesOnly: savesHandles(project), ...glueStep(project) })
    : kind === 'stl'
      ? [{ title: 'Open the file', body: `Open ${listed(names)} in your print program. It holds the shapes only: choose the printer and the filament there.` }]
      : [{ title: 'Open the design', body: `In Charm Studio on the computer, choose My designs, then “Open a file”, and pick ${listed(names)}.` }];
  return { kind, files, project, steps };
}

export interface Saving { file: Ready | null; busy: boolean; /** Back to what can be chosen for the file. */ again: () => void; run: (kind: Kind, made?: Made | null) => void }
/** The file of the design as it is now: after any change it has to be made again. */
export function useSaving(): Saving {
  const [made, setMade] = useState<Ready | null>(null), [busy, setBusy] = useState(false), project = useApp((s) => s.project);
  const run = (kind: Kind, from: Made | null = null) => {
    setBusy(true);
    void make(kind, from).then((r) => { if (r) { setMade(r); wasSaved(); } }, (e) => toast(tooLargeWords(e) ?? 'The file could not be made. Try again.', 'error', 7000)).finally(() => setBusy(false));
  };
  return { file: made?.project === project ? made : null, busy, run, again: () => setMade(null) };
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
      if (!(e instanceof Error && e.name === 'AbortError')) toast(`The phone could not send ${one ? 'it' : 'them'}. Use “Keep on phone”.`, 'warning', 7000);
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
      <button type="button" className={sends ? undefined : 'phone-primary'} onClick={() => void keep()}>Keep on phone</button>
      {sends && <button type="button" className="phone-primary" onClick={() => void send()}>Send to computer</button>}
    </>, bar)}
    <p role="status">{kept === ready ? `Look in Downloads. On an iPhone that is in the Files app.${sends ? '' : ` Send ${one ? 'it' : 'them'} to your computer from there.`}` : ''}</p>
    {sends && kept !== ready && <p className="phone-line">{PRIVATE.test(location.hostname) ? <>Choose Tailscale, then your computer <HelpMark name="How does it get to my computer?">The phone asks how to send it. With Tailscale it arrives in the Downloads folder of your computer. Mail works too.</HelpMark></> : 'The phone asks how to send it, for example by mail.'}</p>}
    <h3>Then, on your computer</h3>
    <ol>{ready.steps.map((s) => <li key={s.title}><strong>{s.title}</strong> <HelpMark name={`${s.title}: how?`}><AtComputer>{s.body}</AtComputer></HelpMark></li>)}</ol>
  </>;
}
