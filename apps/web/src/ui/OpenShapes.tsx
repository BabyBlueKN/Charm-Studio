import { useOwned } from '../printing/ownedFilaments';
import { useEffect, useMemo, useRef, useState } from 'react';
import { docStore, toast } from '../state/app';
import { noteOpened } from '../printing/savedName';
import { openedFrom } from '../state/sharedModel';
import { openExactShapes, openShapes } from '../state/actions';
import { openFiles, pictureFile, takeWaiting } from './openFiles';
import { useJoined } from '../state/joined';
import { COMPANION_FILE, isPicture, SHAPE_FILE } from '../state/fileKinds';
import { isStepFile } from '@charm-studio/io';
import { openStep, type StepFile } from '@charm-studio/kernel/browser';
import type { Choice, Preview, Reply } from '../state/shape.worker';
import { FileSettings, FileSettingsChoice } from './FileSettings';
import { createProject } from '@charm-studio/document';
import { splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { geometryFor, usePrinting } from '../printing/printing';
import { fitsHow } from '../split/plates';
import { listed } from '../split/goals';
import { useLengths, type Lengths } from '../state/units';
import { NumberField } from './NumberField';
import { EDITOR_NAME, isJoined } from '../state/uiMode';

/** The plate a new design starts with. */
const usePlate = () => { const catalog = usePrinting((s) => s.catalog); return useMemo(() => geometryFor(createProject(), catalog), [catalog]); };
type Plate = ReturnType<typeof usePlate>;
/** `keep`: its line stays free while it is not needed. Without that the buttons below move away under the pointer that leaves the height, and the click is lost. */
const TooLarge = ({ size, plate, L, keep, children }: { size: Vec3; plate: Plate; L: Lengths; keep?: boolean; children?: string }) => fitsHow(size, { name: '', ...plate })
  ? keep ? <p className="shape-large" aria-hidden="true">{'\u00a0'}</p> : null
  : <p className="shape-large" role="status" data-testid="shape-too-large">Larger than the plate ({L.size([plate.widthMm, plate.depthMm, plate.heightMm])}).{children}</p>;

export function OpenShapes() {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [preview, show] = useState<Preview>();
  const [unit, choose] = useState(1);
  /** The size that was chosen, for the file that is being opened. */
  const taken = useRef(1), repaired = useRef(false);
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
      noteOpened(file.name);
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
          // Colours that came from files beside it, and what was repaired, are only in the design: the 3D Splitter must not get the file as it was.
          if (!companions.length && !repaired.current) openedFrom(data.project, file, taken.current);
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
      if (!files.some(f => SHAPE_FILE.test(f.name) || /\.(wcad|json)$/i.test(f.name))) return;
      e.preventDefault();
      e.stopPropagation();
      openFiles(files);
    };
    /** A file nothing took: the browser would leave the app to show it. */
    const stray = (e: DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.files.length) return;
      e.preventDefault();
      const file = e.dataTransfer.files[0]!;
      if (isJoined() && isPicture(file)) return pictureFile(file);
      toast(`This file cannot be opened here. ${EDITOR_NAME} opens STL, OBJ, GLB, 3MF and STEP files, and your saved designs.`, 'warning');
    };
    window.addEventListener('open-shapes', pick);
    // A moment later: React puts this in its place twice while the app is being developed.
    const later = setTimeout(() => { const files = takeWaiting(); if (files) start(files); }, 0);
    window.addEventListener('dragover', dragOver, true);
    window.addEventListener('dragleave', leave, true);
    window.addEventListener('drop', drop, true);
    window.addEventListener('drop', stray);
    return () => {
      clearTimeout(later);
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
    taken.current = unit;
    repaired.current = fix;
    worker.current?.postMessage({ unit, fix, settings: use ? { code: [...code] } : null } satisfies Choice);
  }
  const L = useLengths(), plate = usePlate(), joined = useJoined();
  // Something without a height, such as a flat sheet, goes by its longest side.
  const size = (preview?.size.map((v) => v * unit) ?? [0, 0, 0]) as Vec3, long = Math.max(...size), side = size[2] > 0 ? size[2] : long;
  const own = preview && preview.size.map((v) => v * (preview.unitMm ?? 1)) as Vec3;
  const ask = !!preview && !preview.fixed && (preview.unitMm === null || preview.guess || !fitsHow(own!, { name: '', ...plate }));
  return <>{over && <p className="shape-drop" role="status" data-testid="drop-3d">{joined ? 'Drop your file here' : 'Drop your 3D file here'}</p>}<dialog ref={dialog} onCancel={stop} aria-labelledby="shape-title" className={`shape-open${preview?.settings ? ' has-settings' : ''}`}>
    <h2 id="shape-title">Open 3D shapes</h2>
    {exact ? <ExactPreview {...exact.file} plate={plate} /> : !preview ? <p role="status">Reading shapes…</p> : <>
      <p data-testid="shape-size">{preview.count} {preview.count === 1 ? 'part' : 'parts'} · {L.size(size, 2)}</p>
      {ask && <div className="shape-height">
        <NumberField label={size[2] > 0 ? 'Height' : 'Longest side'} value={Number(side.toFixed(3))} min={0.1} max={splitterDefaults.heightRangeMm[1]} step={5} testId="shape-height"
          onCommit={(v) => choose(v / (side / unit))} />
        <span data-testid="shape-in-file">{preview.guess && preview.unitMm !== null ? 'We chose this size. Change it here.' : <>In the file: {preview.unitMm === null ? `${Number((side / unit).toPrecision(6))}, no unit` : L.len(side / unit * preview.unitMm, 2)}</>}</span>
      </div>}
      {preview.unitMm === null && <div className="shape-units">
        <span>Read it as</span>
        <div role="group" aria-label="File units">{[[1,'mm'],[25.4,'in'],[10,'cm'],[1000,'m']].map(([scale,label]) =>
          <button key={label} className={'btn' + (scale === unit ? ' btn-primary' : '')} aria-pressed={scale === unit} onClick={() => choose(Number(scale))}>{label}</button>)}</div>
      </div>}
      <TooLarge size={size} plate={plate} L={L} keep={ask}>{ask ? undefined : ' You can make it smaller after opening, under Dimensions.'}</TooLarge>
      {preview.pending && <p>We’ll check the mesh while you work.</p>}
      {!!preview.repairs && <p>We repaired {preview.repairs} {preview.repairs === 1 ? 'part' : 'parts'}{preview.count > 1 && `: ${listed(preview.mended)}`}. You can keep the original instead.</p>}
      {!!preview.broken && <p>We couldn’t repair {preview.broken} {preview.broken === 1 ? 'part' : 'parts'}. The shape may not print well.</p>}
      {preview.settings && <FileSettings view={preview.settings} use={use} code={code}
        onCode={(id, on) => setCode((was) => { const next = new Set(was); if (on) next.add(id); else next.delete(id); return next; })} />}
      {preview.leftOut?.map((t) => <p key={t} data-testid="shape-left-out">{t}</p>)}
      {preview.ignored && <p>Some colors and print settings may be left out. For OBJ, select the MTL file and any pictures with the model.</p>}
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

function ExactPreview({ parts, unit, sizeMm, faces, loose, faulty, plate }: StepFile & { plate: Plate }) {
  const L = useLengths();
  return <>
    <p>{count(parts.length, 'part', 'parts')} · Longest side {Number(Math.max(...sizeMm).toPrecision(6))} mm</p>
    <p data-testid="step-unit">{unit === null ? 'This file does not say its units, so we took millimeters.' : unit === 'millimetres' ? 'The file is in millimeters.' : `The file is in ${unit.replace('metre', 'meter')}. We show its sizes in millimeters.`}</p>
    <TooLarge size={sizeMm} plate={plate} L={L}>{' You can make it smaller after opening, under Size.'}</TooLarge>
    <p>These are exact shapes: you can round, cut and join them like your own.</p>
    {faces > MANY_FACES && <p>This file has a lot of detail. Showing it can take a minute; you can go on working.</p>}
    {loose > 0 && <p>{count(loose, 'loose surface is', 'loose surfaces are')} left out. Only solid parts can be opened.</p>}
    {faulty > 0 && <p>{count(faulty, 'part has', 'parts have')} small faults. Rounding, cutting or joining may not work there.</p>}
  </>;
}
