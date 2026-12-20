import { useOwned } from '../printing/ownedFilaments';
import { useEffect, useRef, useState } from 'react';
import { docStore, toast } from '../state/app';
import { openShapes } from '../state/actions';
import type { Preview, Reply } from '../state/shape.worker';

export function OpenShapes() {
  const dialog = useRef<HTMLDialogElement>(null);
  const worker = useRef<Worker | null>(null);
  const [preview, show] = useState<Preview>();
  const [unit, choose] = useState(1);
  const stop = () => {
    worker.current?.terminate();
    worker.current = null;
    dialog.current?.close();
    show(undefined);
  };
  useEffect(() => {
    function start(files: File[]) {
      const models = files.filter(f => /\.(stl|obj|glb|3mf)$/i.test(f.name));
      const file = models[0];
      if (!file || models.length > 1) return toast('Choose one model. For OBJ, select its MTL file with it.', 'warning');
      const companions = files.filter(f => /\.(mtl|png|jpe?g|webp)$/i.test(f.name));
      stop();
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
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (!files.some(f => /\.(stl|obj|glb|3mf)$/i.test(f.name))) return;
      e.preventDefault();
      e.stopPropagation();
      start(files);
    };
    window.addEventListener('open-shapes', pick);
    window.addEventListener('dragover', over, true);
    window.addEventListener('drop', drop, true);
    return () => {
      window.removeEventListener('open-shapes', pick);
      window.removeEventListener('dragover', over, true);
      window.removeEventListener('drop', drop, true);
      worker.current?.terminate();
    };
  }, []);
  function open(fix: boolean) {
    show(undefined);
    worker.current?.postMessage({ unit, fix });
  }
  return <dialog ref={dialog} onCancel={stop} aria-labelledby="shape-title" className="shape-open">
    <h2 id="shape-title">Open 3D shapes</h2>
    {!preview ? <p role="status">Reading shapes…</p> : <>
      <p>{preview.count} {preview.count === 1 ? 'part' : 'parts'} · Longest side {Number((preview.width*unit).toPrecision(6))} mm</p>
      {!preview.fixed && <>
        <p>This file has no units. We guessed {preview.unit === 1 ? 'millimetres' : preview.unit === 10 ? 'centimetres' : preview.unit === 1000 ? 'metres' : 'inches'}.</p>
        <div role="group" aria-label="File units">{[[1,'mm'],[25.4,'in'],[10,'cm'],[1000,'m']].map(([scale,label]) =>
          <button key={label} className={'btn' + (scale === unit ? ' btn-primary' : '')} aria-pressed={scale === unit} onClick={() => choose(Number(scale))}>{label}</button>)}</div>
      </>}
      {preview.pending && <p>We’ll check the mesh while you work.</p>}
      {!!preview.repairs && <p>We repaired {preview.repairs} {preview.repairs === 1 ? 'part' : 'parts'}. You can keep the original instead.</p>}
      {!!preview.broken && <p>We couldn’t repair {preview.broken} {preview.broken === 1 ? 'part' : 'parts'}. The shape may not print well.</p>}
      {preview.ignored && <p>Some colours and print settings may be left out. For OBJ, select the MTL file and any pictures with the model.</p>}
    </>}
    <footer><button className="btn" onClick={stop}>{preview?.followup ? 'Keep original' : 'Cancel'}</button>
      {!!preview?.repairs && !preview.followup && <button className="btn" onClick={() => open(false)}>Keep original</button>}
      {preview && <button className="btn btn-primary" data-testid="open-shapes" onClick={() => open(!!preview.repairs)}>{preview.followup ? 'Open repaired copy' : preview.repairs ? 'Open repaired' : 'Open'}</button>}
    </footer>
  </dialog>;
}
