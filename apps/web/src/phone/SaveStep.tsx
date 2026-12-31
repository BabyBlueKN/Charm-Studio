/**
 * The last step on the phone (W-27, W-65): how it will be printed. The parts, or the layers that Bambu Studio on the owner's computer
 * worked out, stay in sight above; below are tiles, and what belongs to one opens as a list from below. The rules, the words and the
 * requests are those of the Print page. Where there is no Bambu Studio, the file is saved as before.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, CircleAlert, CircleCheck, Clock, FileBox, Info, Palette, Printer, SlidersHorizontal, Square, TriangleAlert } from 'lucide-react';
import { NeedLine, NeedsOf, NeedWarning, useNeeds } from '../inventory/NeedLine';
import { DesignPrinter, OrderAndCosts } from '../print/DesignPrint';
import { useDesignCosts } from '../print/designCosts';
import { designSubject } from '../printing/ownPrint';
import type { DesignColour } from '../print/designChoices';
import { printColourWith, useDesignPrint } from '../print/designSource';
import { forgetLayers, gramWords, lookForSlicer, openLayers, sameOf, showLayers, stopLayers, timeWords, useLayers } from '../print/layers';
import { LayersFacts } from '../print/LayersPanel';
import { LookAtThese } from '../print/LookAtThese';
import { looksOf } from '../print/looks';
import { lookParts } from '../print/plates';
import { shortSpool } from '../print/words';
import type { ColourBy } from '../print/useLayersView';
import { EXPORT_QUALITIES } from '../printing/exportQuality';
import type { Place } from '../printing/lookFor';
import { useOwned } from '../printing/ownedFilaments';
import { arrangeAll, loadCatalog, setExportQuality, usePrinting } from '../printing/printing';
import type { ShownPlate } from '../printing/shownLayers';
import type { FlowIssue } from '../state/flow';
import { useThinLines } from '../state/thinLines';
import { NOT_SLICED, NOT_TESTED, thinLinesNote } from '../state/wording';
import { FilamentChoice } from '../ui/FilamentChoice';
import { noHandleLine } from '../ui/handleWords';
import { HelpMark } from '../ui/HelpMark';
import { MainButton } from '../ui/MainButton';
import { Problem } from '../ui/Problem';
import { WordsBackwards } from '../ui/WordsBackwards';
import { WORDS_BACKWARDS } from '../state/backwards';
import { Fold, Notes } from './Fold';
import { LayersPicture } from './LayersPicture';
import { FileReady, type Saving } from './Save';
import { Sheet } from './Sheet';
import { Chips } from './Stage';

/** Lines of all plates together that a phone is asked to hold: 28 bytes each in the page and as many on the graphics chip, about 170 MB. */
export const PHONE_LINES = 3_000_000;

/** The parts, or the layers, of the design. In the step only once there are layers. */
export function LayersChips() {
  const open = useLayers((s) => s.open);
  return <Chips label="What to look at" value={open ? 'layers' : 'parts'} onChange={(v) => openLayers(v === 'layers')} options={[['parts', 'Parts'], ['layers', 'Layers']]} />;
}

type List = 'time' | 'look' | 'filament' | 'printer' | 'files';

export function SaveStep({ ready, waiting, saving, issues, stage, bar, toPrint }: {
  /** The parts are made. */ ready: boolean; /** They are being made. */ waiting: boolean; saving: Saving; issues: readonly FlowIssue[];
  /** Where the picture and the lists go: over the choices. */ stage: HTMLElement | null; bar: HTMLElement | null;
  /** To the Print page, in the computer layout. */ toPrint: () => void;
}) {
  const catalog = usePrinting((s) => s.catalog), noList = usePrinting((s) => !!s.catalogError), exporting = usePrinting((s) => s.exporting);
  const { project, quality, shapes, placement, plates, colours, printer, handlesOnly, ask, issues: wrong, wait, sliced } = useDesignPrint(catalog, noList);
  const { there, run, kept, problem, open } = useLayers();
  // Measured on the cookie as it is now: what was said while it was made is gone after a reload.
  const thinOf = useThinLines(), thin = issues.some((i) => i.severity === 'error') ? [] : Object.values(project.nodes).flatMap((n): FlowIssue[] => { const k = n.kind === 'stamp' && n.visible ? thinOf(n) : 0; return k ? [{ nodeId: n.id, name: n.name, severity: 'warning', message: thinLinesNote(k) }] : []; });
  const needs = useNeeds(useDesignCosts(catalog, wait === null && !exporting, sliced.none === undefined ? sliced.of : null, true).now, sliced.none === undefined ? sliced.subject : designSubject(project));
  const [list, setList] = useState<List | null>(null), [key, setKey] = useState<string | null>(null), [by, setBy] = useState<ColourBy>('kind'), [look, setLook] = useState<{ plate: ShownPlate; place: Place } | null>(null), [colour, setColour] = useState<string | null>(null);
  useEffect(() => { void loadCatalog(); void lookForSlicer(); }, []);
  // A phone has little memory: the layers go with the step, and at once when something changes.
  useEffect(() => forgetLayers, []);
  const of = sliced.none === undefined ? sliced.of : null, stale = [run, kept].some((l) => l && (!of || !sameOf(of, l.of)));
  useEffect(() => { if (stale) { forgetLayers(); setLook(null); } }, [stale]);

  const shown = plates.shown.plates, layered = kept && !stale ? shown.filter((p) => kept.plates.has(p.key)) : [], plate = layered.find((p) => p.key === key) ?? layered[0], layers = plate && kept!.plates.get(plate.key);
  const looks = layers ? looksOf(layers) : [], worst = looks[0];
  const canSlice = there === true && sliced.none === undefined, sizes = printer && [...new Set(printer.nozzles.map((n) => n.diameterMm))].join(' and ');
  const show = (): void => { if (sliced.none === undefined) void showLayers({ subject: sliced.subject, of: sliced.of, make: sliced.make, plates: shown.map((p) => ({ key: p.key, plate: p.plate, side: p.side, look: () => lookParts(p, plates.shown) })) }, { mostLines: PHONE_LINES }); };
  const said = new Set(issues.map((i) => i.message)), more = wrong.filter((i) => i.severity === 'error' && !said.has(i.message));

  const close = (): void => {
    const from = list;
    setList(null);
    setColour(null);
    // Safari does not focus a button that is tapped, so its place is found by its name.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-list="${from}"]`)?.focus({ preventScroll: true }));
  };
  const tile = (id: List, icon: ReactNode, title: ReactNode, text: ReactNode, tone = ''): ReactNode => <button type="button" className={`phone-tile ${tone}`} data-list={id} data-testid={`phone-${id}`} aria-haspopup="dialog" onClick={() => setList(id)}>{icon}<span><b>{title}</b><small>{text}</small></span></button>;
  const noHandle = noHandleLine(project);
  const spools = [...new Map(colours.flatMap((c) => (c.now ? [[`${c.now.name} ${c.now.colour}`, c.now] as const] : []))).values()];
  const pressing = saving.busy || exporting, done = !!saving.file;

  const sheet = list === 'time' && layers && sliced.none === undefined ? <Sheet title="Time and filament" onClose={close} testId="phone-sheet"><LayersFacts plate={layers} printer={sliced.printer} by={by} onBy={(b) => { setBy(b); openLayers(true); }} names={sliced.names} own={false} /></Sheet>
    : list === 'look' && layers ? <Sheet title="Look at these" onClose={close} testId="phone-sheet"><LookAtThese titled plate={layers} own={false} subject={`design ${project.id}`} old={false} onShow={(place) => { setLook({ plate: layers, place }); openLayers(true); }}
      others={layered.flatMap((p) => { const count = p === plate ? 0 : looksOf(kept!.plates.get(p.key)!).length; return count ? [{ name: p.name, count }] : []; })} /></Sheet>
      : list === 'filament' ? <NeedsOf of={needs}><Filaments colours={colours} at={colour} setAt={setColour} onClose={close} onPick={(on, id, c) => { if (printColourWith(usePrinting.getState().catalog, on, id, c)) setColour(null); }} /></NeedsOf>
        : list === 'printer' ? <Sheet title={ask ? 'Which printer do you have?' : 'Printer and order'} onClose={close} testId="phone-sheet"><DesignPrinter catalog={catalog} only={ask} />{!ask && <OrderAndCosts catalog={catalog} ready={wait === null} of={of} />}</Sheet>
          : list === 'files' ? <Sheet title="Other files" onClose={close} testId="phone-sheet">
            <button type="button" disabled={!ready || pressing} onClick={() => { close(); saving.run('design'); }}>The design itself<small>To go on with it on your computer</small></button>
            <button type="button" disabled={!ready || pressing} onClick={() => { close(); saving.run('stl'); }}>STL file<small>The shapes, for other print programs</small></button>
          </Sheet> : null;

  const Tone = worst ? { 3: CircleAlert, 2: TriangleAlert, 1: Info }[worst.grade] : CircleCheck;
  return <>
    {stage && createPortal(<>
      {open && !done && layers && plate && <LayersPicture plate={layers} name={plate.key} widthMm={plates.shown.widthMm} depthMm={plates.shown.depthMm} by={by} look={look}
        chips={layered.length < 2 ? <LayersChips /> : <Chips label="What to look at" value={plate.key} onChange={(k) => (k ? setKey(k) : openLayers(false))} options={[['', 'Parts'], ...layered.map((p) => [p.key, p.name] as const)]} />} />}
      {sheet}
    </>, stage)}
    {done ? <section data-testid="phone-ready"><FileReady key={saving.file!.files.map((f) => f.name).join()} ready={saving.file!} bar={list ? null : bar} /></section> : <>
      {run && !stale && <Working />}
      {problem && !run && canSlice && <Problem severity="warning" message={problem} testId="layers-problem" />}
      {more.map((i, k) => <div key={k} role="alert"><Problem message={i.message} severity="error" /></div>)}
      {plates.problem && <Problem severity="warning" message={plates.problem} />}
      {placement.length > 0 && !shapes && <button type="button" disabled={exporting} data-testid="print-arrange" onClick={() => void arrangeAll()}>Arrange for me</button>}
      <NeedWarning needs={needs} />
      <WordsBackwards /><Notes notes={[]} issues={[...issues, ...thin].filter((i) => i.message !== WORDS_BACKWARDS)} />
      <div className="phone-tiles">
        {layers && tile('time', <Clock aria-hidden />, timeWords(layers.seconds), `${gramWords(layers.grams)} of filament`)}
        {layers && tile('look', <Tone aria-hidden />, looks.length ? `${looks.length} to look at` : 'Nothing found', worst?.line ?? 'Worked out, not printed', worst ? `grade-${worst.grade}` : 'fine')}
        {!shapes && colours.length > 0 && tile('filament', <Palette aria-hidden />, 'Filament', <><span className="phone-dots" aria-hidden>{spools.map((s) => <i key={`${s.name} ${s.colour}`} style={{ background: s.hex }} />)}</span>{spools.length === 1 ? spools[0]!.colour : spools.length ? `${spools.length} colours` : 'Choose'}</>)}
        {!handlesOnly && printer && <label className="phone-tile"><SlidersHorizontal aria-hidden /><span><b>Print quality</b><select value={quality} disabled={pressing} data-testid="phone-quality" onChange={(e) => setExportQuality(e.target.value as typeof quality)}>{EXPORT_QUALITIES.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select></span></label>}
        {!handlesOnly && catalog && tile('printer', <Printer aria-hidden />, ask ? 'Which printer?' : printer!.modelName.replace(/^Bambu Lab /, ''), ask ? 'Choose it first' : `${sizes} mm nozzle`, ask ? 'grade-2' : '')}
        {tile('files', <FileBox aria-hidden />, 'Other files', 'Design, STL')}
      </div>
      {noHandle && <p className="phone-line" data-testid="phone-no-handle">{noHandle} <HelpMark name="Where do I get a handle?">Go back to “Make it yours”, open Parts and switch on “Make a handle too”. A handle you printed before fits too, when it is of the same kind.</HelpMark></p>}
      {there === false && !shapes && <p className="phone-line" data-testid="phone-no-layers">Your computer shows how long it prints <HelpMark name="Where can I see the print time?">To see how each layer is printed, how long it takes and how much filament it needs, open Charm Studio from the computer that has Bambu Studio, signed in as its owner. Saving works all the same.</HelpMark></p>}
      {layers ? <p className="phone-line" data-testid="phone-same-file">Worked out, not printed yet <HelpMark name="What does that mean?">The file you save is the one whose layers you see. Look through them all, then print one set to see that the parts fit.</HelpMark></p>
        : <Fold tone="look" testId="phone-unchecked" title={shapes ? NOT_TESTED.title : NOT_SLICED.title}><p>{shapes ? `${NOT_TESTED.hold} ${NOT_TESTED.saveAnyway}` : NOT_SLICED.body}</p><p>The cookie only shows the result: it is not in the file.</p></Fold>}
      {!layers && !shapes && <p className="phone-line phone-to-print" data-testid="phone-not-looked"><span>Does a part need support? See the</span> <button type="button" className="link-btn" onClick={toPrint}>Print page</button></p>}
      {bar && !list && createPortal(run && !stale ? <button type="button" data-testid="layers-stop" onClick={stopLayers}><Square aria-hidden />Stop</button> : <>
        <MainButton plain={canSlice && !layers} ready={ready && !pressing && !wait} waiting={(waiting || (!catalog && !noList)) && !pressing} onPress={() => saving.run('print', layers ? kept!.made : null)} testId="phone-save">{saving.busy ? 'Making your file…' : 'Save for printing'}</MainButton>
        {canSlice && !layers && <button type="button" className="phone-primary" disabled={!ready || !!wait || plates.working || pressing} data-testid="layers-show" onClick={show}>Show the layers</button>}
      </>, bar)}
    </>}
  </>;
}

/** How far it is. */
function Working() {
  const run = useLayers((s) => s.run), [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!run) return null;
  const s = Math.max(0, Math.floor((now - run.since) / 1000));
  return <div className="phone-working" data-testid="layers-run">
    <p><span role="status" data-testid="layers-says">{run.says}</span><span aria-hidden>{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`}</span></p>
    <progress aria-label="Working out the layers" {...(run.all > 0 && run.ready > 0 && { value: run.ready, max: run.all })} />
  </div>;
}

/** One row for the stamp, the cutter and the handle; a tap opens the filaments for it. */
function Filaments({ colours, at, setAt, onPick, onClose }: { colours: readonly DesignColour[]; at: string | null; setAt: (key: string | null) => void; onPick: (on: DesignColour['on'], productId: string, colour: string) => void; onClose: () => void }) {
  const all = colours.length > 1 ? { key: 'all', where: 'All parts', on: colours.flatMap((c) => c.on), now: colours.every((c) => c.now?.productId === colours[0]!.now?.productId && c.now?.colour === colours[0]!.now?.colour) ? colours[0]!.now : null } : null;
  const c = at === 'all' ? all : colours.find((q) => q.key === at) ?? null;
  if (c) return <Sheet title={c.where} onClose={onClose} onBack={() => setAt(null)} testId="phone-sheet"><FilamentChoice ids={[]} other={{ now: c.now && { productId: c.now.productId, colourName: c.now.colour }, pick: (f, k) => onPick(c.on, f.id, k.name) }} /></Sheet>;
  // The filaments at home come first, whatever was looked at for another part.
  const row = ({ key, where, now }: Pick<DesignColour, 'key' | 'where' | 'now'>, choose: string): ReactNode => <button key={key} type="button" className="phone-spool" data-testid="phone-spool" onClick={() => { useOwned.setState({ mine: null }); setAt(key); }}><i style={{ background: now?.hex ?? 'transparent' }} aria-hidden /><span><b>{where}</b><small>{now ? shortSpool(now.name, now.colour) : choose}</small></span><ChevronRight aria-hidden /></button>;
  /** Once for each filament, under the last part that has it: the grams are those of all of them, and so is another filament. */
  const need = (q: Pick<DesignColour, 'key' | 'now'>): ReactNode => {
    const same = colours.filter((o) => o.now && o.now.productId === q.now?.productId && o.now.colour === q.now?.colour);
    return (q.key === 'all' || same.at(-1)?.key === q.key) && <NeedLine now={q.now} onPick={(s) => onPick(same.flatMap((o) => o.on), s.productId, s.colour)} />;
  };
  return <Sheet title="Filament" onClose={onClose} testId="phone-sheet">
    {colours.map((q) => <div key={q.key}>{row(q, 'Choose')}
      {q.have === false && <p className="phone-near">Not at home.{q.near && <button type="button" onClick={() => onPick(q.on, q.near!.spool.productId, q.near!.spool.colour)}>Use {shortSpool(q.near.spool.product, q.near.spool.colour)}</button>}</p>}
      {!all?.now && need(q)}</div>)}
    {all && row(all, 'One filament for all of them')}
    {all?.now && need(all)}
  </Sheet>;
}
