import { useOwned } from '../printing/ownedFilaments';
import { useEffect, useRef, useState } from 'react';
import { docStore, toast } from '../state/app';
import { openExactShapes, openProjectFile, openShapes } from '../state/actions';
import { COMPANION_FILE, SHAPE_FILE } from '../state/fileKinds';
import { isStepFile } from '@charm-studio/io';
import { openStep, type StepFile } from '@charm-studio/kernel/browser';
import type { Choice, Preview, Reply } from '../state/shape.worker';
import { FileSettings, FileSettingsChoice } from './FileSettings';

export function OpenShapes() {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [preview, show] = useState<Preview>();
  const [unit, choose] = useState(1);
  /** Use the print settings of the file, and which of its code. Off until the user says so. */
  const [use, setUse] = useState(false);
  const [code, setCode] = useState<ReadonlySet<string>>(new Set());
  /** A STEP file: exact solids, read by the geometry kernel in a worker of their own. */
  const exactJob = useRef<{ stop: () => void } | null>(null);
  const [exact, showExact] = useState<{ name: string; file: StepFile }>();
  /** A file is held over the window. */
  const [over, setOver] = useState(false);
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    exactJob.current?.stop();
    exactJob.current = null;
    dialog.current?.close();
    show(undefined);
    showExact(undefined);
  };
  useEffect(() => {
    function start(files: File[]) {
      const models = files.filter(f => SHAPE_FILE.test(f.name));
      const file = models[0];
      if (!file || models.length > 1) return toast('Choose one model. For OBJ, select its MTL file with it.', 'warning');
      const companions = files.filter(f => COMPANION_FILE.test(f.name));
      stop();
      if (isStepFile(file.name)) {
        const job = openStep(file);
        exactJob.current = job;
        dialog.current?.showModal();
        job.result.then(
          (read) => { if (exactJob.current === job) showExact({ name: file.name, file: read }); },
          (e: unknown) => {
            if (exactJob.current !== job) return;
            stop();
            toast(e instanceof Error ? e.message : String(e), 'error', 8000);
          },
        );
        return;
      }
      let epoch = docStore.loadEpoch;
      const job = new Worker(new URL('../state/shape.worker.ts', import.meta.url), { type: 'module' });
      worker.current = job;
      dialog.current?.showModal();
      job.onerror = () => { stop(); toast('Could not read this shape.', 'error'); };
      let pending = false;
      job.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (worker.current !== job) return;
        if (epoch !== docStore.loadEpoch) return stop();
        if ('preview' in data) {
          choose(data.preview.unit);
          show(data.preview);
          // The repaired copy of a large file is opened the way the original was.
          if (!data.preview.followup) { setUse(false); setCode(new Set()); }
          pending = data.preview.pending;
          if (data.preview.followup) dialog.current?.showModal();
        } else if ('project' in data) {
          dialog.current?.close();
          openShapes(data.project);
          epoch = docStore.loadEpoch;
          if (!pending) stop();
        } else {
          stop();
          if ('error' in data) toast(data.error, 'error', 8000);
          else toast(data.checked, data.checked.includes('faults') ? 'warning' : 'info', 9000);
        }
      };
      job.postMessage({file, companions, list: useOwned.getState().list});
    }
    const pick = (e: Event) => start((e as CustomEvent<File[]>).detail);
    const dragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      // Pictures have a place of their own, on the page that takes them.
      setOver(!Array.from(e.dataTransfer.items).every((i) => i.type.startsWith('image/')));
    };
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const drop = (e: DragEvent) => {
      setOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      const design = files.find((f) => /\.(wcad|json)$/i.test(f.name));
      if (!design && !files.some(f => SHAPE_FILE.test(f.name))) return;
      e.preventDefault();
      e.stopPropagation();
      if (design) void openProjectFile(design);
      else start(files);
    };
    /** A file nothing took: the browser would leave the app to show it. */
    const stray = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.files.length) return;
      e.preventDefault();
      toast('This file cannot be opened here. The 3D Editor opens STL, OBJ, GLB, 3MF and STEP files, and your saved designs.', 'warning');
    };
    window.addEventListener('open-shapes', pick);
    window.addEventListener('dragover', dragOver, true);
    window.addEventListener('dragleave', leave, true);
    window.addEventListener('drop', drop, true);
    window.addEventListener('drop', stray);
    return () => {
      window.removeEventListener('open-shapes', pick);
      window.removeEventListener('dragover', dragOver, true);
      window.removeEventListener('dragleave', leave, true);
      window.removeEventListener('drop', drop, true);
      window.removeEventListener('drop', stray);
      worker.current?.terminate();
      exactJob.current?.stop();
    };
  }, []);
  function open(fix: boolean) {
    show(undefined);
    worker.current?.postMessage({ unit, fix, settings: use ? { code: [...code] } : null } satisfies Choice);
  }
  return <>{over && <p className="shape-drop" role="status" data-testid="drop-3d">Drop your 3D file here</p>}<dialog ref={dialog} onCancel={stop} aria-labelledby="shape-title" className={`shape-open${preview?.settings ? ' has-settings' : ''}`}>
    <h2 id="shape-title">Open 3D shapes</h2>
    {exact ? <ExactPreview {...exact.file} /> : !preview ? <p role="status">Reading shapes…</p> : <>
      <p>{preview.count} {preview.count === 1 ? 'part' : 'parts'} · Longest side {Number((preview.width*unit).toPrecision(6))} mm</p>
      {!preview.fixed && <>
        <p>This file has no units. We guessed {preview.unit === 1 ? 'millimetres' : preview.unit === 10 ? 'centimetres' : preview.unit === 1000 ? 'metres' : 'inches'}.</p>
        <div role="group" aria-label="File units">{[[1,'mm'],[25.4,'in'],[10,'cm'],[1000,'m']].map(([scale,label]) =>
          <button key={label} className={'btn' + (scale === unit ? ' btn-primary' : '')} aria-pressed={scale === unit} onClick={() => choose(Number(scale))}>{label}</button>)}</div>
      </>}
      {preview.pending && <p>We’ll check the mesh while you work.</p>}
      {!!preview.repairs && <p>We repaired {preview.repairs} {preview.repairs === 1 ? 'part' : 'parts'}. You can keep the original instead.</p>}
      {!!preview.broken && <p>We couldn’t repair {preview.broken} {preview.broken === 1 ? 'part' : 'parts'}. The shape may not print well.</p>}
      {preview.settings && <FileSettings view={preview.settings} use={use} code={code}
        onCode={(id, on) => setCode((was) => { const next = new Set(was); if (on) next.add(id); else next.delete(id); return next; })} />}
      {preview.ignored && <p>Some colours and print settings may be left out. For OBJ, select the MTL file and any pictures with the model.</p>}
    </>}
    <footer>{preview?.settings?.usable && <FileSettingsChoice use={use} onUse={setUse} />}<button className="btn" onClick={stop}>{preview?.followup ? 'Keep original' : 'Cancel'}</button>
      {!!preview?.repairs && !preview.followup && <button className="btn" onClick={() => open(false)}>Keep original</button>}
      {exact && <button className="btn btn-primary" data-testid="open-shapes" onClick={() => { stop(); openExactShapes(exact.name, exact.file.parts); }}>Open</button>}
      {preview && <button className="btn btn-primary" data-testid="open-shapes" onClick={() => open(!!preview.repairs)}>{preview.followup ? 'Open repaired copy' : preview.repairs ? 'Open repaired' : 'Open'}</button>}
    </footer>
  </dialog></>;
}

/** From about this many faces on, building and drawing the parts takes long enough to say so. */
const MANY_FACES = 1000;
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function ExactPreview({ parts, unit, sizeMm, faces, loose, faulty }: StepFile) {
  return <>
    <p>{count(parts.length, 'part', 'parts')} · Longest side {Number(Math.max(...sizeMm).toPrecision(6))} mm</p>
    <p data-testid="step-unit">{unit === null ? 'This file does not say its units, so we took millimetres.' : unit === 'millimetres' ? 'The file is in millimetres.' : `The file is in ${unit}. We show its sizes in millimetres.`}</p>
    <p>These are exact shapes: you can round, cut and join them like your own.</p>
    {faces > MANY_FACES && <p>This file has a lot of detail. Showing it can take a minute; you can go on working.</p>}
    {loose > 0 && <p>{count(loose, 'loose surface is', 'loose surfaces are')} left out. Only solid parts can be opened.</p>}
    {faulty > 0 && <p>{count(faulty, 'part has', 'parts have')} small faults. Rounding, cutting or joining may not work there.</p>}
  </>;
}
