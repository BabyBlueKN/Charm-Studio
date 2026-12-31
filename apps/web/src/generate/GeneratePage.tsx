/**
 * Make a 3D model from pictures (W-74, step a). Two faces: what is wanted, and the run with its receipt. It fills the window under the bars now;
 * `Generate` is the whole of it without that frame, for the category "Generate" of the one 3D workspace.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, Check, Circle, CircleAlert, Copy, FolderOpen, Images, ImagePlus, LoaderCircle, Minus, Plus, RotateCcw, Square, Trash2, WandSparkles, X } from 'lucide-react';
import { generateDefaults, splitterDefaults } from '@charm-studio/defaults';
import { toast, useApp } from '../state/app';
import { MODEL_ACCEPT } from '../state/fileKinds';
import { closePages } from '../state/pages';
import { useLengths } from '../state/units';
import { dialogFocus } from '../ui/dialogFocus';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { thisDevice } from '../state/thisDevice';
import { NumberField } from '../ui/NumberField';
import { MODEL_LIMITS, modelFormat } from '@charm-studio/io';
import { showMade, splitMade } from './bring';
import { askHelper } from './helper';
import { dollars, lasted, spentUsd } from './money';
import { computerRequest, earlierRequest, isOld } from './ownComputer';
import { readPicture, shareAt, type Ready } from './pictures';
import { AFTER, left, lineCost, paid, spentSoFar, totalOf } from './run';
import { wholeHeight } from './size';
import { SERVICES, serviceOf } from './services';
import { busyRun, computerIsGone, goOn, heardOf, loadRuns, makeModel, mayGetOne, pageOpen, removeComputer, removeRun, runOf, showRun, stopRun, useComputer, useRuns, usingRun } from './store';
import { Fault, type Measure, type Run, type Step, type StepId } from './types';
import { SIDES, type Side } from './wishes';
import './generate.css';

export function GeneratePage() {
  // Read when the app starts: a computer may have been left on by a run of before.
  useEffect(() => { void loadRuns(); }, []);
  return useApp((s) => s.generateOpen) ? (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal finish-page" role="dialog" aria-labelledby="generate-title" data-testid="generate-page">
        <div className="modal-head">
          <h2 id="generate-title"><Images size={18} aria-hidden /> Make a 3D model from pictures</h2>
          <button type="button" className="icon-btn" aria-label="Close" title="Close" onClick={closePages} data-testid="generate-close"><X size={18} /></button>
        </div>
        <Generate />
      </div>
    </div>
  ) : null;
}

export function Generate() {
  const { runs, shown, loaded } = useRuns(), run = runs.find((r) => r.id === shown);
  useEffect(pageOpen, []);
  if (!loaded) return <p className="gen-wait" role="status">One moment…</p>;
  return <><ComputerOn run={run} />{run ? <RunView key={run.id} run={run} /> : <Wanted />}</>;
}
const copy = (text: string): void => void navigator.clipboard.writeText(text).then(() => toast('Copied. Paste it to Claude Code or Codex.', 'success'), () => toast('It could not be copied. Select the text and copy it.', 'warning'));

/** A rented computer that is on, or may be, above everything else: also one that no run knows of. */
function ComputerOn({ run }: { run: Run | undefined }) {
  const { on: c, unknown, removing, ending } = useComputer(), { runs, elsewhere } = useRuns(), using = usingRun(runs), going = !!using, now = useNow(!!c && !going);
  // A run looks after its own computer, and "So far" says there what it costs. Everywhere else it is named, also while something else is made.
  const earlier = run?.earlier ?? null, own = !!using && run?.id === using.id;
  if (using && !own && using.computerOn) return (
    <section className="gen-needs bad gen-on" role="alert" data-testid="generate-computer-on" data-state="used">
      <p><strong>A graphics computer is on and costs money</strong>{using.spentUsd !== null ? <>: <span data-testid="generate-on-spent">{dollars(using.spentUsd)}</span> so far</> : '. What it costs is not known'}. It works on “{using.ask.name}”.</p>
      <button type="button" className="btn" onClick={() => showRun(using.id)} data-testid="generate-show-used">Show</button>
    </section>
  );
  if (using && !(own && earlier)) return null;
  const live = !going && c && c.state !== 'away' ? c : null, since = earlier ?? (run?.computerOn ? run.since : null) ?? c?.startedAt ?? null, starting = !live && !earlier && !!c && c.startedAt === since && !isOld(c, now, heardOf(c));
  // Not rented for a run on this device: it may be at work for another one.
  const foreign = !!live && !runOf(live, runs);
  // It should be gone already.
  const due = runs.some((r) => r.mustEnd) || !!ending, trying = due && !earlier ? <> <strong>It has to go, and that is not confirmed yet. The app goes on trying to remove it.</strong></> : null;
  const known = live ?? (starting ? c : null), usd = known ? (known.pricePerHour === null ? null : spentUsd(known, now)) : run?.computerOn && !earlier ? run.spentUsd : null;
  // Asked for, but nobody knows whether it was created: only then it can be that it never cost anything.
  const maybeNever = !live && !!since && (c?.startedAt === since ? c.connected === false : run?.since === since && run.connected === false);
  if (!live && !since && !(unknown && (due || runs.some(mayGetOne)))) return null;
  const price = known && known.pricePerHour !== null ? `, ${dollars(known.pricePerHour)} an hour` : '';
  return (
    <section className="gen-needs bad gen-on" role="alert" data-testid="generate-computer-on" data-state={live ? 'on' : since ? 'silent' : 'unknown'}>
      <p>{live ? <><strong>A graphics computer is on and costs money</strong>{usd !== null ? <>: <span data-testid="generate-on-spent">{dollars(usd)}</span> so far{price}.</> : '. Its price is not known.'}{foreign && ' It was not started for a model on this list.'}{trying} <HelpMark name="What can I do?">{helpLines(foreign ? 'Nothing here uses it. It may be at work for your phone or another computer.' : '“Make the model” or “Take it up again” uses this computer.', 'If nobody needs it, remove it here.')}</HelpMark></>
        : starting && c.connected === false ? <><strong>A graphics computer was asked for, and it may cost money</strong>{usd !== null ? <>: <span data-testid="generate-on-spent">{dollars(usd)}</span> so far{price}, if it was started</> : ''}. Which one it is, is not known yet.{trying}</>
        : starting ? <><strong>A graphics computer was started and costs money</strong>{usd !== null ? <>: <span data-testid="generate-on-spent">{dollars(usd)}</span> so far{price}</> : ''}. It does not answer yet: that takes some minutes.{trying}</>
        : since ? <>{earlier ? `An earlier computer, started ${when(earlier)}, does not answer.` : 'The rented computer is not known to be gone.'} It may still be running and cost money{usd ? `: up to ${dollars(usd)} so far` : ''}.{trying} <HelpMark name="What to do?">{helpLines('Look in RunPod under Pods, or copy the request and let Claude Code or Codex look.', `A computer removes itself after ${generateDefaults.idleMinutes} minutes without work, and when its amount is used up. So it may be gone, but only RunPod shows that.`, run?.needs === 'earlier' && 'No other computer is asked for until this is known.', 'When it is no longer in the list there, press “It is gone”. It then counts with the most it can have cost.')}</HelpMark></>
        : due ? <strong>A graphics computer may be on and cost money. It has to go, but nobody could be asked yet. The app goes on trying to remove it.</strong>
        : 'It could not be asked whether a graphics computer is on. The app goes on trying.'}</p>
      {!live && since && <button type="button" className="btn" onClick={() => copy(earlierRequest(since))} data-testid="generate-copy-look"><Copy aria-hidden /> Copy the request</button>}
      {!live && since && !elsewhere && <button type="button" className="btn" onClick={() => { if (confirm('Have you seen in RunPod that this computer is no longer there? The warning goes away with this.')) void computerIsGone(run?.id ?? null, since); }} data-testid="generate-gone">It is gone</button>}
      {maybeNever && !elsewhere && <button type="button" className="btn" onClick={() => { if (confirm('Do you know for sure that RunPod never started this computer? Then it counts as nothing. If you are not sure, press “It is gone”.')) void computerIsGone(run?.id ?? null, since, false); }} data-testid="generate-never">It never started</button>}
      {!going && !elsewhere && (live || since) && !earlier && <button type="button" className="btn" disabled={removing} onClick={() => { if (!foreign || confirm('This computer was not started for a model on this list. If it is making one for another device, that is lost. Remove it?')) void removeComputer(); }} data-testid="generate-end-computer">{removing ? 'Removing…' : 'Remove the computer'}</button>}
    </section>
  );
}

/* ------------------------------------------------------------------ what is wanted */

const MEASURES: readonly Measure[] = ['height', 'width', 'depth'], MEASURE_WORDS: Record<Measure, string> = { height: 'Height', width: 'Width', depth: 'Depth' };
const SIDE_WORDS: Record<Side, string> = { front: 'Front', back: 'Back', left: 'Its left', right: 'Its right' };
type Picture = Ready & { url: string; name: string };
/** What was filled in stays while the app is open, also when the page is closed to look something up. */
let draft: { service: string; pictures: Partial<Record<Side, Picture>>; file: File | null; measure: Measure; sizeMm: number; split: boolean; line: boolean; down: number; wishes: string; change: boolean; look: boolean; limitUsd: number } = {
  service: SERVICES[0]!.id, pictures: {}, file: null, measure: 'height', sizeMm: generateDefaults.heightMm, split: true, line: false, down: 0, wishes: '', change: true, look: true, limitUsd: generateDefaults.limitUsd.start,
};
export const wishesOf = (text: string): string[] => text.split('\n').map((w) => w.trim().slice(0, generateDefaults.wishLetters)).filter(Boolean).slice(0, generateDefaults.mostWishes);

function Wanted() {
  const [d, setD] = useState(draft), [why, setWhy] = useState<Record<string, string | null>>({}), [canChange, setCanChange] = useState(false), [starting, setStarting] = useState(false);
  const L = useLengths(), runs = useRuns((s) => s.runs), elsewhere = useRuns((s) => s.elsewhere), busy = busyRun(runs), service = serviceOf(d.service)!, front = d.pictures.front, wishes = wishesOf(d.wishes);
  const set = (change: Partial<typeof draft>): void => { draft = { ...draft, ...change }; setD(draft); };
  useEffect(() => {
    let on = true;
    for (const s of SERVICES) void s.why().then((w) => { if (on) setWhy((x) => ({ ...x, [s.id]: w })); });
    void askHelper<{ wishes: boolean }>('status').then((s) => { if (on) setCanChange(s.wishes); }, () => undefined);
    return () => { on = false; };
  }, []);

  const take = async (side: Side, file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const picture = { ...(await readPicture(file)), url: '', name: file.name };
      picture.url = URL.createObjectURL(new Blob([picture.data as BlobPart], { type: picture.type }));
      drop(side);
      set({ pictures: { ...draft.pictures, [side]: picture }, ...(side === 'front' && { down: 0, ...(!picture.figure && { line: false }) }) });
    } catch (e) { toast(e instanceof Fault ? e.message : 'This picture cannot be read here.', 'warning', 8000); }
  };
  const drop = (side: Side): void => {
    const { [side]: was, ...rest } = draft.pictures;
    if (was) URL.revokeObjectURL(was.url);
    set({ pictures: rest, ...(side === 'front' && { line: false }) });
  };
  /** Several at once go to the places that are free, in their order. */
  const several = async (files: File[]): Promise<void> => {
    const free = SIDES.filter((s) => !draft.pictures[s]);
    for (const [i, f] of files.filter((x) => x.type.startsWith('image/')).entries()) if (free[i]) await take(free[i], f);
  };
  const takeModel = (file: File | undefined): void => {
    if (!file) return;
    if (!modelFormat(file.name) || file.size > MODEL_LIMITS.bytes) return toast(`Choose a GLB, OBJ or STL file of at most ${MODEL_LIMITS.bytes / 1e6} MB.`, 'warning');
    set({ file });
  };

  const pictures = service.needs === 'pictures', byLine = pictures && d.measure === 'height', upTo = byLine && d.line && front?.figure ? shareAt(d.down) : 1, whole = wholeHeight({ measure: d.measure, sizeMm: d.sizeMm, upTo }), changes = pictures && wishes.length > 0 && canChange && d.change, looks = pictures && canChange && d.look;
  const sends = [...service.sendsTo, ...(changes || looks ? ['ChatGPT'] : [])], high = splitterDefaults.heightRangeMm[1];
  const missing = why[service.id] ?? (elsewhere ? 'A model is being made in another window of the app.' : busy ? `“${busy.ask.name}” is being made. One goes after the other.` : pictures && !front ? 'Add a picture of the front.' : !pictures && !d.file ? 'Choose the file.' : whole !== null && whole > high ? `With the line there the whole model would be over ${L.len(high)} tall.` : null);
  const start = async (): Promise<void> => {
    setStarting(true);
    try {
      const file = d.file, name = (pictures ? front!.name : file!.name).replace(/\.[^.]+$/, '').slice(0, 120) || 'Model';
      await makeModel({
        name, service: service.id, measure: d.measure, sizeMm: d.sizeMm, upTo, wishes, changePictures: changes, describe: looks, split: d.split, limitUsd: service.cost ? d.limitUsd : 0, fileName: pictures ? null : file!.name,
        pictures: pictures ? SIDES.flatMap((side) => (d.pictures[side] ? [{ side, type: d.pictures[side].type }] : [])) : [],
      }, pictures ? Object.fromEntries(SIDES.flatMap((s) => (d.pictures[s] ? [[s, d.pictures[s].data]] : []))) : { model: new Uint8Array(await file!.arrayBuffer()) });
    } catch (e) {
      console.warn(e);
      toast('This could not be started, perhaps because the browser has no room left.', 'error', 8000);
    }
    setStarting(false);
  };

  return (
    <>
      <div className="gen-body" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (pictures) void several(f); else takeModel(f[0]); }}>
        <div className="gen-give">
          <div className="gen-ways" role="radiogroup" aria-label="How it is made">
            {SERVICES.map((s) => (
              <button key={s.id} type="button" role="radio" aria-checked={s.id === d.service} tabIndex={s.id === d.service ? 0 : -1} className={`gen-way${s.id === d.service ? ' on' : ''}`} onClick={() => set({ service: s.id })} data-testid={`generate-way-${s.id}`}>
                <strong>{s.name}</strong><span>{s.about}</span>
              </button>
            ))}
          </div>
          {pictures ? <div className="gen-pictures">
            {SIDES.map((s) => <Slot key={s} side={s} picture={d.pictures[s]} onFile={(f) => void take(s, f)} onDrop={() => drop(s)} line={s === 'front' && byLine && d.line ? d.down : null} onLine={(down) => set({ down })} />)}
          </div> : <FileSlot file={d.file} onFile={takeModel} />}
        </div>
        <div className="gen-ask">
          <div className="gen-row">
            <span>Size given as <HelpMark name="Which size?">{helpLines('Give one size. The others follow from the shape of the model, so that nothing is stretched.', 'Width is from side to side, depth from front to back.')}</HelpMark></span>
            <span className="segmented" role="radiogroup" aria-label="Size given as">
              {MEASURES.map((m) => <button key={m} type="button" role="radio" aria-checked={d.measure === m} tabIndex={d.measure === m ? 0 : -1} className={d.measure === m ? 'on' : ''} onClick={() => set({ measure: m })} data-testid={`generate-by-${m}`}>{MEASURE_WORDS[m]}</button>)}
            </span>
          </div>
          <NumberField label={MEASURE_WORDS[d.measure]} value={d.sizeMm} min={splitterDefaults.heightRangeMm[0]} max={high} step={5} testId="generate-height" onCommit={(sizeMm) => set({ sizeMm })} />
          {byLine && <div className="gen-row">
            <span>Measured to <HelpMark name="Where is the height measured?" testId="generate-line-help">{helpLines('Without a crown or a bow, for example: choose “A line” and put the line in the picture of the front where the height ends.', 'The app works out how tall the whole model has to be, from the picture. The picture needs a plain ground for it.')}</HelpMark></span>
            <span className="segmented" role="radiogroup" aria-label="Measured to">
              <button type="button" role="radio" aria-checked={!d.line} tabIndex={d.line ? -1 : 0} className={d.line ? '' : 'on'} onClick={() => set({ line: false })} data-testid="generate-to-top">Its top</button>
              <button type="button" role="radio" aria-checked={d.line} tabIndex={d.line ? 0 : -1} className={d.line ? 'on' : ''} disabled={!front?.figure} title={front && !front.figure ? 'The picture of the front needs a plain ground for this.' : undefined} onClick={() => set({ line: true })} data-testid="generate-to-line">A line</button>
            </span>
          </div>}
          {upTo < 1 && whole !== null && <p className="gen-whole" role="status" data-testid="generate-whole">The whole model is about {L.len(whole)} tall.</p>}
          {pictures && <div className="gen-wishes">
            <label htmlFor="gen-wishes">Wishes, one on each line</label>
            <textarea id="gen-wishes" rows={3} value={d.wishes} maxLength={generateDefaults.mostWishes * (generateDefaults.wishLetters + 1)} placeholder={'Leave out the basket\nMake the shoes white'} onChange={(e) => set({ wishes: e.target.value })} data-testid="generate-wishes" />
            {wishes.length > 0 && (canChange
              ? <label className="gen-check"><input type="checkbox" checked={d.change} onChange={(e) => set({ change: e.target.checked })} data-testid="generate-change" /> Let ChatGPT carry them out <HelpMark name="What does ChatGPT do?">{helpLines('Your pictures are drawn again with your wishes, with your own ChatGPT sign-in on this computer. That uses your allowance, not money.', 'The new pictures are compared with yours. When they show another figure, yours are used.', 'At the end it gets pictures of the finished model and says which wishes can be seen on it.', 'Without this your wishes are kept as a list for you.')}</HelpMark></label>
              : <p className="gen-note" data-testid="generate-by-hand">Kept as a list for you: ChatGPT is not signed in here to carry them out.</p>)}
          </div>}
          {pictures && canChange && <label className="gen-check"><input type="checkbox" checked={d.look} onChange={(e) => set({ look: e.target.checked })} data-testid="generate-look" /> Let ChatGPT check the pictures first <HelpMark name="What is checked?">{helpLines('Does each picture show the side you gave it, the whole figure, and only one? If not, the run stops there, before a computer is asked for.', 'It also names the parts of the figure, and at the end says which of them it finds on the finished model.', 'That uses your ChatGPT allowance, not money.')}</HelpMark></label>}
          <label className="gen-check"><input type="checkbox" checked={d.split} onChange={(e) => set({ split: e.target.checked })} data-testid="generate-propose" /> Propose the parts for printing <HelpMark name="What is proposed?">{helpLines('When the model is open, the app proposes how to split it, as “Split it for me” does.', 'Nothing is cut before you have looked at it.')}</HelpMark></label>
          {service.cost && <>
            <div className="gen-limit"><label htmlFor="gen-limit">At most</label><input id="gen-limit" type="range" {...rangeOf} value={d.limitUsd} aria-valuetext={dollars(d.limitUsd)} onChange={(e) => set({ limitUsd: Number(e.target.value) })} data-testid="generate-limit" /><output htmlFor="gen-limit">{dollars(d.limitUsd)}</output></div>
            <dl className="gen-facts" data-testid="generate-facts">
              <div><dt>Usually</dt><dd>about {dollars(service.cost.usd)}, {service.cost.minutes} min <HelpMark name="Where does this come from?">{helpLines(service.cost.how, 'It is an estimate. The receipt afterwards has the measured time and what it cost.', 'The run is stopped before your limit is reached, and the computer is removed after each run.')}</HelpMark></dd></div>
              <div><dt>Your pictures go to</dt><dd>{sends.join(' and ')} {service.terms && <HelpMark name="What about privacy and licenses?">{helpLines('The rented computer keeps your pictures only while it works, and is removed afterwards.', service.terms, 'You need the right to use the pictures.')}</HelpMark>}</dd></div>
            </dl>
          </>}
          {!pictures && <p className="gen-note">Nothing leaves {thisDevice()}, and opening a file costs nothing.</p>}
        </div>
      </div>
      <Earlier />
      <div className="modal-actions finish-actions">
        <span className="hint" role="status" data-testid="generate-missing">{missing ?? (service.cost ? `By pressing the button you allow up to ${dollars(d.limitUsd)}. Nothing is rented before you have seen the price of now and said yes.` : '')}</span>
        <button type="button" className="btn btn-primary btn-main" disabled={!!missing || starting || !(service.id in why)} onClick={() => void start()} data-testid="generate-start"><WandSparkles aria-hidden /> {pictures ? 'Make the model' : 'Open it at this size'}</button>
      </div>
    </>
  );
}
const rangeOf = { min: generateDefaults.limitUsd.min, max: generateDefaults.limitUsd.max, step: generateDefaults.limitUsd.step };

function Slot({ side, picture, onFile, onDrop, line, onLine }: { side: Side; picture: Picture | undefined; onFile: (f: File | undefined) => void; onDrop: () => void; line: number | null; onLine: (down: number) => void }) {
  const input = useRef<HTMLInputElement>(null), name = SIDE_WORDS[side], f = picture?.figure;
  return (
    <div className={`gen-slot gen-${side}`} data-testid={`generate-slot-${side}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { if (e.dataTransfer.files.length !== 1) return; e.preventDefault(); e.stopPropagation(); onFile(e.dataTransfer.files[0]); }}>
      {picture ? <>
        <div className="gen-picture">
          <span className="gen-frame"><img src={picture.url} alt={`${name}: ${picture.name}`} />
            {line !== null && f && <>
              <i className="gen-line" style={{ top: `${100 * (f.top + line * (f.bottom - f.top))}%` }} aria-hidden />
              <input type="range" className="gen-line-slider" min={0} max={0.9} step={0.005} value={line} style={{ top: `${100 * f.top}%`, height: `${90 * (f.bottom - f.top)}%` }} aria-label="Where the height ends, down from the top" aria-valuetext={`${Math.round(100 * line)} % down from the top`} onChange={(e) => onLine(Number(e.target.value))} data-testid="generate-line" />
            </>}
          </span>
        </div>
        <div className="gen-slot-foot"><strong>{name}</strong>
          <button type="button" className="icon-btn" title="Choose another" aria-label={`Choose another picture of ${name.toLowerCase()}`} onClick={() => input.current?.click()}><RotateCcw size={16} /></button>
          <button type="button" className="icon-btn" title="Take it out" aria-label={`Take out the picture of ${name.toLowerCase()}`} onClick={onDrop}><Trash2 size={16} /></button></div>
      </> : <button type="button" className="gen-empty" onClick={() => input.current?.click()}><ImagePlus aria-hidden /><strong>{name}</strong><span>{side === 'front' ? 'Needed' : 'If you have it'}</span></button>}
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" hidden data-testid={`generate-input-${side}`} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
function FileSlot({ file, onFile }: { file: File | null; onFile: (f: File | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="gen-slot gen-file">
      <button type="button" className="gen-empty" onClick={() => input.current?.click()} data-testid="generate-file">{file ? <Box aria-hidden /> : <FolderOpen aria-hidden />}<strong>{file ? file.name : 'Choose the file'}</strong><span>{file ? 'Choose another' : 'You can also drop it here'}</span></button>
      <input ref={input} type="file" accept={MODEL_ACCEPT} hidden data-testid="generate-input-model" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}

const STATE_WORDS: Record<Run['state'], string> = { running: 'Being made', stopped: 'Stopped', failed: 'Not finished', ready: 'Ready to open', done: 'Done' };
function Earlier() {
  const runs = useRuns((s) => s.runs);
  if (!runs.length) return null;
  return (
    <section className="gen-earlier" aria-labelledby="gen-earlier"><h3 id="gen-earlier">Before</h3>
      <ul>{runs.map((r) => <li key={r.id}><button type="button" className="btn" onClick={() => useRuns.setState({ shown: r.id })} data-testid="generate-earlier"><strong>{r.ask.name}</strong> <span>{STATE_WORDS[r.state]}</span></button></li>)}</ul>
    </section>
  );
}

/* ------------------------------------------------------------------ the run */

const STEP_WORDS: Record<StepId, string> = { figure: 'Check the pictures', wishes: 'Carry out the wishes in the pictures', computer: 'Get the graphics computer', model: 'Make the model', end: 'Remove the graphics computer', form: 'Upright, at its size, closed and with clean colors', split: 'Propose the parts for printing', check: 'Compare the model with the pictures' };
const WITHOUT: Partial<Record<StepId, string>> = { figure: 'Go on with these pictures', wishes: 'Go on without the wishes', split: 'Go on without the parts', check: 'Go on without the check' };
/** What became of a wish: on the model when somebody looked there, else in the pictures. */
const wishState = (r: Run, i: number): [boolean, string] => (r.seen[i] !== null && r.seen[i] !== undefined ? [r.seen[i], r.seen[i] ? 'On the model' : 'Not on the model'] : r.wishes[i] ? [true, 'In the pictures'] : [false, r.wishes[i] === false ? 'Not done' : 'For you']);
const SIGNS: Record<Step['state'], [ReactNode, string]> = {
  waiting: [<Circle key="w" />, 'To do'], running: [<LoaderCircle key="r" />, 'Going on'], done: [<Check key="d" />, 'Done'], skipped: [<Minus key="s" />, 'Left out'], failed: [<CircleAlert key="f" />, 'Did not work'], stopped: [<Square key="t" />, 'Stopped'],
};
/** The time now, once a second while something goes on. */
function useNow(on: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
const when = (at: string): string => new Date(at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const tenth = (mm: number): number => Math.round(mm * 10) / 10;
const took = (s: Step, now: number): number => s.seconds + (s.state === 'running' && s.beganAt !== undefined ? Math.max(0, now - s.beganAt) / 1000 : 0);

function RunView({ run }: { run: Run }) {
  const L = useLengths(), elsewhere = useRuns((s) => s.elsewhere), on = run.state === 'running', now = useNow(on), [ending, setEnding] = useState(false), { removing } = useComputer(), [limit, setLimit] = useState(run.ask.limitUsd), stopping = on && ending;
  const { cost } = serviceOf(run.ask.service) ?? { cost: null }, without = run.state === 'failed' || run.state === 'stopped' ? run.steps.find((s) => (s.state === 'failed' || s.state === 'stopped') && WITHOUT[s.id])?.id : undefined, opened = !on && !!run.modelId, onlyAfter = run.steps.every((s) => AFTER.includes(s.id) || s.id === 'end' || s.state === 'done' || s.state === 'skipped'), bad = without === 'figure' && run.state === 'failed' && !run.atLimit && !!run.figure?.trouble, least = run.atLimit ? Math.min(rangeOf.max, paid(run) + rangeOf.step) : rangeOf.min;
  useEffect(() => { if (!on) setEnding(false); }, [on]);
  const remove = (): void => { if (confirm(`Delete “${run.ask.name}” from this list, with its pictures and its receipt? This cannot be undone.${run.modelId ? ' The model stays in Your 3D models.' : ''}`)) void removeRun(run.id); };
  const show = async (split: boolean): Promise<void> => { if (split) await splitMade(run.modelId, run.ask.name).catch((e: unknown) => toast(e instanceof Fault ? e.message : 'The parts could not be proposed.', 'warning', 8000)); else if (!(await showMade(run.modelId!))) toast('This model is no longer on this computer.', 'warning'); };
  return (
    <>
      <div className="gen-body gen-run" data-testid="generate-run" data-state={run.state}>
        <div className="gen-going">
          <h3>{run.ask.name}</h3>
          {run.problem && <p className={`gen-problem${run.state === 'failed' ? ' bad' : ''}`} role="alert" data-testid="generate-problem">{run.problem}</p>}
          <ol className="gen-steps">
            {run.steps.map((s) => (
              <li key={s.id} className={s.state} data-testid={`generate-step-${s.id}`} data-state={s.state} aria-current={s.state === 'running' ? 'step' : undefined}>
                <i aria-hidden>{SIGNS[s.state][0]}</i><span>{STEP_WORDS[s.id]}<span className="sr-only">: {SIGNS[s.state][1]}</span>{s.state === 'running' && s.note && <small>{s.note}</small>}</span>
                {took(s, now) >= 1 && <time>{lasted(took(s, now))}</time>}
              </li>
            ))}
          </ol>
          {run.needs === 'computer' && run.approval && on && <section className="gen-needs" data-testid="generate-needs">
            <p>Ask Claude Code or Codex to start the computer. It names the price first and waits for your yes. <HelpMark name="Why not by itself?">{helpLines('Only your signed-in RunPod connection can start a computer, and the app has no key for it.', 'As soon as the computer is there, this goes on by itself.')}</HelpMark></p>
            <p className="gen-note" data-testid="generate-holds">Say yes there only to a price and an amount that you see. <HelpMark name="What does the app hold to?">{helpLines('From when the computer is connected the app counts its cost, and has it removed before your amount is used up. The computer keeps to that by itself too, also with the app closed.', 'The app does not start the computer. It cannot check which price you were told, that you said yes, or what else is running at RunPod.')}</HelpMark></p>
            <button type="button" className="btn btn-primary" onClick={() => copy(computerRequest(left(run), run.id, run.approval!))} data-testid="generate-copy"><Copy aria-hidden /> Copy the request</button>
          </section>}
          {run.needs === 'other' && on && <section className="gen-needs" role="status" data-testid="generate-needs-other">
            <p>A graphics computer is on for another model, and only one is rented at a time. This goes on when that one is gone. <HelpMark name="Which one is it?">{helpLines('It was asked for by another model on this list, on your phone, or on another computer.', 'Stop this one to see what it costs, and to remove it.')}</HelpMark></p>
          </section>}
          {run.atLimit && <div className="gen-limit"><label htmlFor="gen-more">At most, in all</label><input id="gen-more" type="range" {...rangeOf} min={least} value={Math.max(limit, least)} aria-valuetext={dollars(Math.max(limit, least))} onChange={(e) => setLimit(Number(e.target.value))} data-testid="generate-more" /><output htmlFor="gen-more">{dollars(Math.max(limit, least))}</output></div>}
        </div>
        <div className="gen-ask">
          {/* First of all, also afterwards and when it was nothing: the receipt below may be out of sight. */}
          {cost && <dl className="gen-facts"><div><dt>{on ? 'So far' : 'Spent'}</dt><dd data-testid="generate-spent">{on ? `${spentSoFar(run)} of at most` : `${totalOf(run)} of your`} {dollars(run.ask.limitUsd)}</dd></div></dl>}
          {run.result && <section data-testid="generate-result"><h3>The model</h3>
            <dl className="gen-facts">
              <div><dt>Height</dt><dd>{L.len(tenth(run.result.tallMm))}{run.ask.upTo < 1 && `, ${L.len(run.ask.sizeMm)} to your line`}</dd></div>
              <div><dt>Width and depth</dt><dd>{L.len(tenth(run.result.size[0]))}, {L.len(tenth(run.result.size[1]))}</dd></div>
              {run.parts !== null && <div><dt>Parts proposed</dt><dd data-testid="generate-parts">{run.parts || 'none'}</dd></div>}
              <div><dt>Surface</dt><dd>{run.result.closed ? 'Closed' : 'Not closed: it has to be repaired before it can be split'}</dd></div>
            </dl>
            {run.result.capped && <p className="gen-note">With the {run.ask.measure} you asked for it would be too tall for the app, so it is smaller.</p>}
            {!!run.result.done.length && <ul className="gen-list">{run.result.done.map((l) => <li key={l}>{l}</li>)}</ul>}
            {run.result.left && <p className="gen-note">{run.result.left}</p>}
          </section>}
          {!!run.ask.wishes.length && <section><h3>Your wishes</h3>
            <ul className="gen-list gen-checks" data-testid="generate-wish-list">{run.ask.wishes.map((w, i) => { const [yes, words] = wishState(run, i); return <li key={i} className={yes ? 'yes' : ''}>{yes ? <Check aria-hidden /> : <Circle aria-hidden />}<span>{w}</span><small>{words}</small></li>; })}</ul>
          </section>}
          {run.figure && <section data-testid="generate-figure"><h3>In the pictures</h3><p className="gen-note">{run.figure.about}</p>
            <ul className="gen-list gen-checks gen-parts">{run.figure.parts.map((p, i) => { const seen = run.figure!.seen[i] ?? null; return <li key={i} className={seen ? 'yes' : ''}>{seen ? <Check aria-hidden /> : <Circle aria-hidden />}<span>{p.name}</span><small>{seen === null ? p.color : seen === 'wish' ? 'Left out, as you wished' : seen ? 'On the model' : 'Not on the model'}</small></li>; })}</ul>
          </section>}
          {!!run.unsure.length && <section><h3>Not sure about</h3><ul className="gen-list">{run.unsure.map((u) => <li key={u}>{u}</li>)}</ul></section>}
          {!!run.costs.length && <section data-testid="generate-receipt"><h3>Receipt <HelpMark name="How is this worked out?">{helpLines('Times are measured. The dollars are the time from the start of the rented computer until it was gone, at its price per hour. The bill of RunPod can differ by a cent or two.', 'ChatGPT and this computer cost no extra money, so only their time is here.')}</HelpMark></h3>
            <table className="gen-receipt"><tbody>
              {run.costs.map((c, i) => <tr key={i}><th scope="row">{c.what}{c.about && <small>{c.about}</small>}</th><td>{lasted(c.seconds)}</td><td>{lineCost(c)}</td></tr>)}
              {/* While it goes on, "So far" says it, with the computer that is on. */}
              {!on && <tr className="sum"><th scope="row">In all</th><td>{run.endedAt ? lasted(run.steps.reduce((n, s) => n + s.seconds, 0)) : ''}</td><td data-testid="generate-total">{totalOf(run)}</td></tr>}
            </tbody></table>
          </section>}
        </div>
      </div>
      <div className="modal-actions finish-actions">
        {!on && <button type="button" className="btn" onClick={() => useRuns.setState({ shown: null })} data-testid="generate-new"><Plus aria-hidden /> New</button>}
        {!on && !elsewhere && !run.computerOn && !run.mustEnd && !run.earlier && <button type="button" className="btn" onClick={remove} data-testid="generate-remove"><Trash2 aria-hidden /> Delete</button>}
        <span className="hint" role="status">{elsewhere && on ? 'This goes on in another window of the app.' : stopping ? 'Stopping, and removing what costs money…' : on ? 'You can close this page and work on. Keep the app open.' : ''}</span>
        {on && !elsewhere && <button type="button" className="btn" disabled={stopping} onClick={() => { setEnding(true); stopRun(run.id); }} data-testid="generate-stop"><Square aria-hidden /> Stop</button>}
        {without && !elsewhere && <button type="button" className={bad ? 'btn btn-primary btn-main' : 'btn'} disabled={removing} onClick={() => void goOn(run.id, { without })} data-testid="generate-without">{WITHOUT[without]}</button>}
        {/* The same pictures would only be found wrong again. */}
        {!bad && (run.state === 'stopped' || run.state === 'failed') && !elsewhere && <button type="button" className={onlyAfter ? 'btn' : 'btn btn-primary btn-main'} disabled={removing} onClick={() => void goOn(run.id, run.atLimit ? { limitUsd: Math.max(limit, least) } : {})} data-testid="generate-go-on"><RotateCcw aria-hidden /> Take it up again</button>}
        {run.state === 'ready' && !elsewhere && <button type="button" className="btn btn-primary btn-main" onClick={() => void goOn(run.id)} data-testid="generate-open-model"><Box aria-hidden /> Open it</button>}
        {opened && run.state !== 'ready' && <>
          <button type="button" className="btn" onClick={() => void show(true)} data-testid="generate-split"><WandSparkles aria-hidden /> Split it for me</button>
          <button type="button" className="btn btn-primary btn-main" onClick={() => void show(false)} data-testid="generate-show"><Box aria-hidden /> Show it</button>
        </>}
      </div>
    </>
  );
}
