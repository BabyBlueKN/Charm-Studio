import { useEffect, useState } from 'react';
import { stickerItem, stickerSheet } from '@charm-studio/defaults';
import { downloadBytes } from '@charm-studio/io';
import { applyPreset, type Item, type Job, type Stroke } from './model';
import { recovery } from './storage';
import { path } from './formats';
import type { Request, Result } from './worker';
import { Field, Paper, Presets, Sizing } from './Settings';
import { Photo, SheetView } from './Canvas';
import './studio.css';

const stages = ['Reference','Extract','Edit','Review','Size','Prepare Stickers','Arrange Sheets','Print & Cut'];
const empty = (): Job => ({ version: 1, customer: 'Customer',name: 'Project',next: 1,
  references: [],items: [],sheet: { ...stickerSheet,zones: [] } });

function start(request: Request, receive: (r: Result) => void) {
  const worker = new Worker(new URL('./worker.ts',import.meta.url),{ type: 'module' });
  function done(result: Result) {
    worker.terminate();
    receive(result);
  }
  worker.onmessage = e => done(e.data);
  worker.onerror = e => done({ error: e.message || 'Image worker stopped.' });
  worker.postMessage(request);
  return () => worker.terminate();
}

function read(file: File): Promise<Job['references'][number]> {
  return new Promise((resolve,reject) => {
    if (!['image/png','image/jpeg','image/webp'].includes(file.type)) return reject(new Error('Choose PNG, JPEG or WebP.'));
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve({ name: file.name,url: String(reader.result) });
    reader.readAsDataURL(file);
  });
}

export default function Studio() {
  const [job,setJob] = useState<Job>(empty);
  const [ready,setReady] = useState(false);
  const [canSave,allowSave] = useState(false);
  const [saved,setSaved] = useState('Opening…');
  const [past,setPast] = useState<Job[]>([]);
  const [future,setFuture] = useState<Job[]>([]);
  const [stage,go] = useState(0);
  const [ref,setRef] = useState(0);
  const [id,select] = useState(0);
  const [checked,check] = useState<number[]>([]);
  const [mode,setMode] = useState<Stroke['mode']>('add');
  const [tolerance,setTolerance] = useState<number>(stickerItem.tolerance);
  const [background,setBackground] = useState('Checker');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [view,setView] = useState<Result>({});
  const [page,setPage] = useState(0);
  const item = job.items.find(i => i.id === id) ?? job.items[0];
  const active = item?.id;
  const sheetMode = stage >= 6;
  const reference = job.references[stage === 0 || stage === 1 ? ref : item?.ref ?? ref];
  const current = view.pages?.[page];
  const approved = job.items.filter(i => i.approved).length;

  useEffect(() => {
    let live = true;
    void recovery().then(j => {
      if (!live) return;
      if (j) setJob(j);
      allowSave(true);
      setReady(true);
    }).catch(() => {
      if (live) { setSaved('Recovery unavailable. Save a backup.'); setReady(true); }
    });
    return () => { live = false; };
  },[]);
  useEffect(() => {
    if (!ready || !canSave) return;
    let live = true;
    setSaved('Saving…');
    void recovery(job).then(() => { if (live) setSaved('Saved locally'); })
      .catch(() => { if (live) setSaved('Autosave failed. Download project.json.'); });
    return () => { live = false; };
  },[ready,canSave,job]);
  useEffect(() => {
    setView({});
    if (stage < 2 || !active) return;
    return start({ action: sheetMode ? 'sheets' : stage === 5 ? 'proof' : 'preview',job,id: active },result => {
      if (result.pages) setPage(n => Math.max(0,Math.min(n,result.pages!.length-1)));
      setView(result);
    });
  },[job,active,sheetMode,stage]);

  function change(next: Job,keepLayout = false) {
    setError('');
    setPast([...past.slice(-29),job]);
    setFuture([]);
    setJob(keepLayout || !next.moves?.length ? next : { ...next,moves: [] });
  }
  function edit(patch: Partial<Item>) {
    if (item) change({ ...job,items: job.items.map(i => i === item ? { ...i,...patch,revision: i.revision+1 } : i) });
  }
  function request(action: Request['action'],options: Partial<Request> = {}) {
    setBusy(true);
    setError('');
    start({ job,action,id: active,ref,page,...options },result => {
      setBusy(false);
      if (result.error) setError(result.error);
      if (result.file) downloadBytes(result.file.data,result.file.name);
      if (result.job) {
        change(result.job,action === 'open' || !!options.move);
        if (action === 'add') { select(result.job.next-1); setMode('add'); go(2); }
        if (action === 'open') { select(0); check([]); setRef(0); go(0); }
      }
    });
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    try {
      const refs = await Promise.all(files.map(read));
      change({ ...job,references: [...job.references,...refs] });
      setRef(job.references.length);
      go(1);
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  const mask = stage === 1 || stage === 2;
  const preview = view.preview;
  const pad = item ? Math.max(1,item.preset.border+Math.max(item.preset.offset,item.preset.bleed)+1) : 1;
  const drawing = stage === 1 || (stage === 2 && !!item);
  const nav = (index: number) => { setError(''); go(index); };
  return <div className="st-studio">
    <header><a href="./">Charm Studio</a><strong>Photo &amp; Stickers</strong>
      <span role="status">{busy ? 'Processing…' : ready && saved === 'Opening…' ? 'Local project' : saved}</span>
      <button disabled={busy || !past.length} onClick={() => {
        setFuture([job,...future]); setJob(past[past.length-1]!); setPast(past.slice(0,-1)); setError('');
      }}>Undo</button>
      <button disabled={busy || !future.length} onClick={() => {
        setPast([...past,job]); setJob(future[0]!); setFuture(future.slice(1)); setError('');
      }}>Redo</button>
      <button disabled={!ready || busy} onClick={() => request('save')}>Save project.json</button>
    </header>
    <nav aria-label="Production stages" inert={busy || !ready}>{stages.map((name,i) =>
      <button key={name} aria-current={stage === i ? 'step' : undefined} onClick={() => nav(i)}>{i+1} · {name}</button>)}</nav>
    <div className="st-layout" inert={busy || !ready}>
      <aside>
        <h3>References</h3>
        <label className="st-upload">Add photos<input type="file" multiple accept="image/png,image/jpeg,image/webp"
          onChange={e => { void upload(Array.from(e.target.files ?? [])); e.target.value = ''; }}/></label>
        {job.references.map((r,n) => <button key={n} className="st-row" aria-pressed={ref === n}
          onClick={() => { setRef(n); nav(1); }}><img src={r.url} alt=""/>{r.name}</button>)}
        <h3>Decorations · {job.items.length}</h3>
        {job.items.map(i => <div key={i.id} className="st-list">
          <input type="checkbox" aria-label={'Batch '+i.name} checked={checked.includes(i.id)}
            onChange={e => check(e.target.checked ? [...checked,i.id] : checked.filter(n => n !== i.id))}/>
          <button aria-pressed={active === i.id} onClick={() => {
            select(i.id); setRef(i.ref); nav(stage < 2 || sheetMode ? 2 : stage);
          }}>{i.id} · {i.name} {i.approved ? '✓' : ''}</button>
        </div>)}
        {item && <button onClick={() => {
          change({ ...job,items: job.items.filter(i => i !== item) }); check(checked.filter(n => n !== item.id));
        }}>Remove active</button>}
        <p>{approved} approved · Only approved artwork goes on sheets.</p>
      </aside>
      <main>
        {(error || view.error) && <p role="alert">{error || view.error}</p>}
        {sheetMode ? current ? <>
          <div><button disabled={!page} onClick={() => setPage(page-1)}>Previous</button>
            Sheet {page+1} / {view.pages!.length} · {current.utilisation.toFixed(1)}% cut area
            <button disabled={page+1 === view.pages!.length} onClick={() => setPage(page+1)}>Next</button></div>
          <SheetView sheet={job.sheet} page={current} images={view.images!}
            move={stage === 6 ? (index,x,y) => request('sheets',{
              move: { page,index,id: current.placements[index]!.id,x,y },
            }) : undefined}/>
          <small>{job.sheet.width} × {job.sheet.height} mm · Pink cuts are preview only</small>
        </> : <p>{!approved ? 'Approve a decoration in Review to arrange sheets.' : view.error ? 'Check the layout settings.' : 'Arranging…'}</p>
        : stage <= 2 && reference ? <Photo key={reference.name+ref} url={reference.url} preview={stage === 2 ? preview : undefined}
          draw={drawing ? points => request(stage === 1 ? 'add' : 'correct',{
            stroke: { points,mode: stage === 1 ? 'add' : mode,tolerance },
          }) : undefined}/>
        : preview && item ? <>
          <div className={'st-proof st-'+background}>
            <svg viewBox={`${-pad} ${-pad} ${item.width+2*pad} ${item.height+2*pad}`} aria-label="Transparent decoration">
              {view.proof && <path d={path(view.proof.bleed.length ? view.proof.bleed : view.proof.border)}
                fill={item.preset.color} fillRule="evenodd"/>}
              <image href={preview.url} width={item.width} height={item.height} preserveAspectRatio="none"/>
              {view.proof && <path d={path(view.proof.cut)} fill="none" stroke="#c02477" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>}
            </svg>
          </div>
          {view.proof && <small>Pink shows the cut. Correct the source mask in Edit.</small>}
          <p>{preview.width} × {preview.height} source pixels · {item.width.toFixed(2)} × {item.height.toFixed(2)} mm</p>
          <div>{['Checker','Black','White'].map(b => <button key={b} aria-pressed={background === b} onClick={() => setBackground(b)}>{b}</button>)}</div>
        </> : <div><h2>{!reference ? 'Start with a cake photo' : !item ? 'Select a decoration in Extract' : view.error ? 'Check the artwork settings' : 'Preparing preview…'}</h2>
          <p>{!reference && 'Add a PNG, JPEG or WebP. Originals stay on this device.'}</p></div>}
      </main>
      <aside>
        <h2>{stages[stage]}</h2>
        {stage === 0 && <>
          <label>Customer<input value={job.customer} onChange={e => change({ ...job,customer: e.target.value })}/></label>
          <label>Project<input value={job.name} onChange={e => change({ ...job,name: e.target.value })}/></label>
          <label className="st-upload">Reopen project.json<input type="file" accept=".json" onChange={e => {
            const file = e.target.files?.[0];
            if (file) request('open',{ file });
            e.target.value = '';
          }}/></label>
          <button onClick={() => { change(empty()); setRef(0); check([]); select(0); }}>New project</button>
          <p>One local draft per browser. Save a project before switching jobs. AI instructions arrive in Phase 2.</p>
        </>}
        {mask && <>
          <p>Click a connected colour or draw a closed outline. {stage === 1 ? 'Each selection creates a decoration.' : 'Corrections reset approval and keep the longest side when locked.'}</p>
          <Field label="Colour tolerance" min={0} max={255} value={tolerance} set={setTolerance}/>
          {stage === 2 && item && <>
            <button aria-pressed={mode === 'add'} onClick={() => setMode('add')}>Add</button>
            <button aria-pressed={mode === 'erase'} onClick={() => setMode('erase')}>Erase</button>
            <button onClick={() => { setRef(item.ref); nav(1); }}>Extract another</button>
            <p>AI reconstruction and text replacement · Phase 2</p>
          </>}
        </>}
        {item && stage >= 2 && stage <= 5 && <>
          <label>Name<input value={item.name} onChange={e => edit({ name: e.target.value })}/></label>
          {stage === 3 && <>
            <p>Check edges, holes and colours on each background. Approval applies to these extracted pixels.</p>
            <button className="st-primary" disabled={!preview} onClick={() => edit({ approved: !item.approved })}>
              {item.approved ? 'Withdraw approval' : 'Approve artwork'}</button>
          </>}
          {stage === 4 && <Sizing item={item} edit={edit} native={preview}/>}
          {stage === 5 && <Presets preset={item.preset} set={preset => edit({ preset })}
            apply={target => change(applyPreset(job,item.preset,job.items.filter(i =>
              target === 'all' || checked.includes(i.id) === (target === 'checked')).map(i => i.id)))}/>}
          {(stage === 3 || stage === 4) && <button onClick={() => request('png')}>Download PNG</button>}
        </>}
        {stage === 6 && <>
          <p>Drag a cut shape to move it. Changing the project repacks the sheets.</p>
          <button disabled={!job.moves?.length} onClick={() => change({ ...job,moves: [] })}>Auto repack</button>
          <Paper sheet={job.sheet} set={sheet => change({ ...job,sheet })}/>
        </>}
        {stage === 7 && <>
          {current && <p>{JSON.parse(current.group).join(' · ')} pass(es)</p>}
          <p>Print at 100% on matching paper. Disable fitting. Import cuts separately and check scale. Alignment is unverified.</p>
          <button disabled={!current} onClick={() => request('pdf')}>Sheet PDF</button>
          <button disabled={!current} onClick={() => request('svg')}>Cut SVG</button>
          <button className="st-primary" onClick={() => request('archive')}>Project folder ZIP</button>
          <p>Native Print Then Cut · Phase 3<br/>Calibration · Phase 4<br/>One-click production · Phase 5</p>
        </>}
        {stage < 7 && <button className="st-primary" onClick={() => nav(stage+1)}>Next · {stages[stage+1]}</button>}
      </aside>
    </div>
  </div>;
}
