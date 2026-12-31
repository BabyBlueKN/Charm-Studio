/**
 * Print (W-65): one place to make ready what is in the workspace one came from. The chosen plate in 3D with all plates above it, the settings
 * on the right, and below them what it takes and the button that saves the file. It holds no work of its own: it shows the design or the split model as it is now,
 * and its choices are the ones of the older windows. See docs/design/PRINT_WORKSPACE.md.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, Layers, Square } from 'lucide-react';
import { loadCatalog, usePrinting } from '../printing/printing';
import { useApp } from '../state/app';
import { placeWords, useJoined } from '../state/joined';
import { useWorkspaceId } from '../state/uiMode';
import { modelInView, useModel } from '../split/model';
import { goToTab } from '../ui/AppTabs';
import { goToPlace } from '../state/tabs';
import { KeptModels } from '../split/OpenModel';
import { roomForModel } from '../ui/openFiles';
import { useOpenProject } from '../ui/Welcome';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { WorkSteps, WorkTime } from '../ui/WorkSteps';
import { atWork, usePrintWork, useSteps } from '../ui/workSteps';
import type { Made } from '../printing/madeFiles';
import type { ShownPlate } from '../printing/shownLayers';
import { DesignPrint } from './DesignPrint';
import { forgetLayers, lookForSlicer, openLayers, sameOf, showLayers, stopLayers, useLayers, type LayersSource } from './layers';
import type { Place } from '../printing/lookFor';
import { LayersBin, LayersLegend, LayersStage, LayersSum } from './LayersPanel';
import type { ColourBy } from './useLayersView';
import { LookAtThese } from './LookAtThese';
import { looksOf } from './looks';
import { SaveHeld, useCheckedSave } from './checkedSave';
import type { PostFix } from './lookFixes';
import { PlatePicture, PlateStage } from './PlateStage';
import type { HowShown } from './HowParts';
import { ShowPart } from './HoldCheck';
import { AllPlates, PICTURE_MIME, takesWords } from './AllPlates';
import type { PurgeHost } from './PurgeCard';
import { lookParts, type PlatesShown, type PrintPlate } from './plates';
import { SheetPrint } from './SheetPrint';
import { PART_MIME, startSheet, useFileDrop } from './SheetList';
import { useSheet } from './sheet';
import { SplitPrint } from './SplitPrint';
import { allWords, plateWords } from './words';
import { NeedsOf, NeedWarning, type Needs } from '../inventory/NeedLine';
import { WaitingHere } from '../inventory/SavedPrints';
import { MyPrinters } from '../printers/MyPrinters';
import { openedSubject } from '../printers/said';
import { useFingerDrag } from './fingerDrag';
import './print.css';

/** As in the panel of every other step. */
const PRINT_ABOUT = 'Choose how it prints, then save the file.';

export function PrintTab({ inert }: { inert: boolean }) {
  const space = useWorkspaceId(), model = useModel(modelInView) && space === 'splitter', empty = useApp((s) => s.project.rootIds.length === 0);
  const catalog = usePrinting((s) => s.catalog), failed = usePrinting((s) => s.catalogError);
  useEffect(() => { void loadCatalog(); void lookForSlicer(); }, []);
  const words = placeWords(space, useJoined()), sheet = useSheet((s) => s.on), [input, openFile] = useOpenProject('print-open-input'), page = useRef<HTMLElement>(null), [over, drop] = useFileDrop();
  useFingerDrag(page);
  return (
      <section ref={page} className="print-tab" aria-label="Print" data-testid="print-tab" inert={inert}>
        {sheet ? <SheetPrint catalog={catalog} failed={!!failed} back={words.name} /> : model ? <SplitPrint catalog={catalog} failed={!!failed} /> : !empty ? <DesignPrint catalog={catalog} failed={!!failed} /> : (
          <div className="print-start" data-testid="print-start" data-over={over} {...drop}>
            <Nothing title="There is nothing to print yet" go={words.name} press={words.go} onGo={space === 'cookie' ? () => goToTab(space) : openFile}>
              {words.make}
            </Nothing>
            {input}
            <button type="button" className="btn" data-testid="sheet-open" onClick={startSheet}>Print files from this computer</button>
            <p className="print-hint">3MF, STL, OBJ or GLB, several at once. You can also drop them here.</p>
            <MyPrinters />
            {space !== 'cookie' && <KeptModels before={roomForModel} then={() => goToPlace('print')} />}
          </div>
        )}
      </section>
  );
}

export function Nothing({ title, children, go, press, onGo }: { title: string; children: ReactNode; go: string; /** On the button, where “Go to” does not fit. */ press?: string; onGo: () => void }) {
  return (
    <div className="print-nothing" data-testid="print-nothing">
      <h2>{title}</h2>
      <p>{children}</p>
      <button type="button" className="btn btn-primary" onClick={onGo}>{press ?? `Go to ${go}`}</button>
    </div>
  );
}

export interface Saving {
  /** Why nothing can be saved now, in words; null when it can. */
  wait: string | null;
  busy: boolean;
  /** On the button, where one file is not all. */
  label?: string | undefined;
  said: string | null;
  /** What to see to before it is saved. It never stops saving. */
  warn?: ReactNode;
  /** Parts that cannot stand while they print, each in words: the first press on Save only says so. */
  risky?: readonly string[] | undefined;
  /** Lays every part for the best print, offered beside those; missing where that was done already. */
  lay?: (() => void) | undefined;
  /** `made`: the very file whose layers are shown, when there is one; else it is made now. */
  save: (made: Made | null) => void;
}
/** What the layers would be of; or `none`: why this has no layers, in words. */
export type Sliced = (Pick<LayersSource, 'subject' | 'of' | 'make'> & { none?: undefined; printer: string | null; /** Two printers at once: which plates are whose. */ sides?: readonly { name: string; plates: readonly string[] }[]; names: ReadonlyMap<string, string>; /** Parts have support made here: Bambu Studio takes it for a part, and so do its layers. */ own?: boolean; /** Said under the figures of a plate. `old`: something changed since. */ note?: (plate: ShownPlate, all: readonly ShownPlate[], old: boolean) => ReactNode; /** A thin post beside a tip that may stay soft. */ post?: PostFix; /** The key of a part of a figure, by its number in the layers. */ keyOf?: (part: string) => string | undefined }) | { none: string };
const NO_PLATE: PrintPlate = { key: 'none', plate: 0, name: 'Plate', filaments: 0, parts: [] }, USUAL_MM = 256;
/** The plates, and beside them the settings. `stage`: what is said over the plate, such as that it is being worked out. `on`: the printer and its nozzle. `purge`: for the purge pieces on the plates. */
/** Plates that are arranged by hand. Parts by their ids on the plates, plates from 0. */
export interface ByHand { /** The part that is chosen in the list. */ pick: string | null; movable: (part: string) => boolean; disabled: boolean; move: (part: string, by: readonly [number, number]) => void; /** A part of the list was dropped on a plate; one more than there are is a new one. */ drop: (id: string, plate: number) => void; /** One part on a plate goes to another one, or to a new one. */ to: (part: string, plate: number) => void; /** Chooses it in the list, or no longer. */ choose: (part: string) => void; /** Chosen there, with all copies of it. */ picked: (part: string) => boolean; held: (plate: number) => boolean; hold: (plate: number, on: boolean) => void; /** How it works, where that is not as for several files. */ help?: readonly string[] }
export function PrintPage({ back, hand, how, over: work, name, on, shown, stage, saving, sliced, purge, needs, subject, children }: { /** What it takes of each filament, once that is known. */ needs: Needs | null; /** The design or model, whose saved files wait. */ /** Where one goes back to; without, the workspace one came from. */ back?: { label: string; go: () => void }; hand?: ByHand; /** How single parts print, shown on them. */ how?: HowShown | undefined; /** Work on one part, in place of the plate. */ over?: ReactNode; subject: string; name: string; on: string | null; shown: PlatesShown | null; stage: string | null; saving: Saving; sliced: Sliced; purge?: PurgeHost; children: ReactNode }) {
  const { there, run, kept, problem, open } = useLayers(), [by, setBy] = useState<ColourBy>('kind'), [look, setLook] = useState<{ plate: ShownPlate; place: Place } | null>(null);
  const [key, setKey] = useState<string | null>(null), plates = shown?.plates ?? [], plate = plates.find((p) => p.key === key) ?? plates[0], space = useWorkspaceId(), words = placeWords(space, useJoined());
  /** The part that was asked for: on its plate, near and marked. */
  const [seen, setSeen] = useState<{ part: string } | null>(null), [noView, setNoView] = useState(false), [all, setAll] = useState(false);
  const showPart = (part: string | null): void => {
    const on = part !== null && plates.find((p) => p.parts.some((q) => q.id === part));
    setSeen(on ? { part } : null);
    if (on) { setKey(on.key); setAll(false); openLayers(false); }
  };
  const of = sliced.none === undefined ? sliced.of : null, stale = !!run && (!of || !sameOf(of, run.of)), fresh = !!kept && !!of && sameOf(of, kept.of), looking = open && !!kept, layers = looking && plate ? kept.plates.get(plate.key) : undefined;
  // What it works on is no longer what is printed: the answer would be of no use.
  useEffect(() => { if (stale) stopLayers(); }, [stale]);
  useEffect(() => openedSubject(subject), [subject]);
  // Old layers are kept only while the page is open, and those of another design not at all: a large print takes much memory.
  const wasFresh = useRef(fresh), other = sliced.none === undefined && [run, kept].some((l) => l && l.subject !== sliced.subject);
  useEffect(() => { wasFresh.current = fresh; }, [fresh]);
  useEffect(() => () => { if (useLayers.getState().kept && !wasFresh.current) forgetLayers(); }, []);
  useEffect(() => { if (other) forgetLayers(); }, [other]);
  // What to look at is on top of the panel: there when the layers are, wherever it was scrolled to.
  const side = useRef<HTMLDivElement>(null);
  // The printer is chosen far down in the panel, once there is one: its name on top leads there.
  const toPrinter = (): HTMLSelectElement | null => side.current?.querySelector<HTMLSelectElement>('[data-testid="print-printer"]') ?? null, [picks, setPicks] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the choice comes and goes with what the page shows, so it is looked for after each drawing; the same answer draws nothing again
  useEffect(() => { setPicks(!!toPrinter()); });
  useEffect(() => { if (layers) side.current?.scrollTo({ top: 0 }); }, [layers]);
  const source: LayersSource | null = sliced.none === undefined ? { subject: sliced.subject, of: sliced.of, make: sliced.make, plates: plates.map((p) => ({ key: p.key, plate: p.plate, side: p.side, file: p.file, look: () => lookParts(p, p.size ?? shown!) })) } : null;
  // One that is chosen in the list is marked on its plate, which stays as it is seen.
  const chosen = (hand ? hand.pick : how?.picked) ?? null;
  useEffect(() => { const on = chosen !== null && plates.find((p) => p.parts.some((q) => q.id === chosen)); if (on) setKey(on.key); }, [chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  const [onto, setOnto] = useState<number | null>(null), taking = (k: number) => (hand && !hand.disabled ? {
    onDragOver: (e: React.DragEvent) => { if ([PART_MIME, PICTURE_MIME].some((t) => [...e.dataTransfer.types].includes(t))) { e.preventDefault(); setOnto(k); } }, onDragLeave: () => setOnto(null),
    onDrop: (e: React.DragEvent) => { const id = e.dataTransfer.getData(PART_MIME), part = e.dataTransfer.getData(PICTURE_MIME); setOnto(null); if (id || part) e.preventDefault(); if (id) hand.drop(id, k); else if (part) hand.to(part, k); },
  } : {});
  const beside = !!hand && all && !looking && !!shown && plates.length > 0, view = looking ? 'layers' : beside ? 'all' : 'one';
  const views = [...(hand && shown && plates.length ? [{ id: 'all', name: 'All plates', testId: 'view-all' }] : []), { id: 'one', name: hand ? 'One plate' : 'Parts', testId: 'view-choices' }, ...(kept ? [{ id: 'layers', name: 'Layers', testId: 'view-layers' }] : [])];
  /** What each plate takes: from the slicer, once it was asked. */
  const takes = plates.map((p) => { const l = fresh ? kept.plates.get(p.key) : undefined; return l ? { seconds: l.seconds, grams: l.grams, about: false } : p.takes ?? null; });
  const show = (): void => { if (source) void showLayers(source); };
  const checked = useCheckedSave({ source, plates, own: sliced.none === undefined ? sliced.own : false, save: saving.save, risky: saving.risky, onFound: (worst) => { setKey(worst.key); openLayers(true); } }), { held } = checked, unchecked = saving.busy || (!source && !saving.said) ? null : checked.unchecked;
  // What is being worked on stands in one place, over the plate, with its steps; Save rests until it is done, and the status bar says the same.
  const working = run ? null : [stage, fresh ? null : saving.wait].find(atWork) ?? null, tells = run ? run.says : saving.busy ? 'Saving…' : working;
  useEffect(() => { usePrintWork.setState({ says: tells }); }, [tells]);
  useEffect(() => () => usePrintWork.setState({ says: null }), []);
  const canShow = there === true && sliced.none === undefined, { busy } = saving, said = saving.said ?? (fresh || atWork(saving.wait) ? null : saving.wait);
  const before = <HelpMark name="What should I do before I print?" testId="print-before">{helpLines(fresh ? 'This file is the one whose layers you see.' : canShow ? 'Look at the layers before you print, here or in Bambu Studio.' : 'Look it over in Bambu Studio before you print.', 'The layers are worked out, not printed: nothing here says that a print will succeed.')}</HelpMark>;
  const drawn = plate && !layers && how ? how.plate(plate) : plate;
  const over = run ? null : looking && !fresh ? 'Something changed. These are the layers from before.' : looking && !layers ? 'There are no layers for this plate.' : working ?? stage;
  return (
    <>
      <div className="print-main">
        <header className="print-top">
          <div className="print-from"><strong title={name}>{name}</strong>{on && (picks ? <button type="button" className="link-btn" title="Change the printer" data-testid="print-on" onClick={() => { const f = toPrinter(); f?.scrollIntoView({ block: 'center' }); f?.focus(); }}>{on}</button> : <span>{on}</span>)}<button type="button" className="link-btn" data-testid="print-back" onClick={back?.go ?? (() => goToTab(space))}>{back ? `Back to ${back.label}` : words.change}</button>{!back && <button type="button" className="link-btn" data-testid="sheet-open" onClick={startSheet}>Print several files</button>}</div>
          <div role="radiogroup" aria-label="Plate to show" className="plate-list" data-testid="print-plates">
            {shown && !beside && plates.map((p, k) => (
              <button key={p.key} type="button" role="radio" aria-checked={p === plate} tabIndex={p === plate ? 0 : -1} className={`${p === plate ? 'on' : ''}${onto === k ? ' onto' : ''}`} {...taking(k)} title={p.parts.map((q) => q.name).join(', ')} data-testid="print-plate" onClick={() => { setKey(p.key); setSeen(null); }}>
                <PlatePicture shown={p.size ?? shown} plate={p} />
                <span><strong>{p.name}</strong><span>{plateWords(p.parts.length, p.filaments)}</span>
                  {takes[k] && plates.length > 1 && <span data-testid="plate-takes">{takesWords(takes[k]!)}</span>}</span>
              </button>
            ))}
          </div>
          {views.length > 1 && (
            <div className="segmented print-sides" role="radiogroup" aria-label="What to look at" data-testid="print-views">
              {views.map((v) => <button key={v.id} type="button" role="radio" aria-checked={view === v.id} tabIndex={view === v.id ? 0 : -1} className={view === v.id ? 'on' : ''} data-testid={v.testId} onClick={() => { openLayers(v.id === 'layers'); if (v.id !== 'layers') setAll(v.id === 'all'); }}>{v.name}</button>)}
            </div>
          )}
          <MyPrinters />
        </header>
        <div className="print-stage">
          {work ?? (layers && shown && plate ? (
            <LayersStage plate={layers} name={plate.key} widthMm={(plate.size ?? shown).widthMm} depthMm={(plate.size ?? shown).depthMm} by={by} old={!fresh} look={look}>{sliced.none === undefined && <LayersLegend plate={layers} by={by} onBy={setBy} names={sliced.names} />}</LayersStage>
          ) : beside && hand && shown ? <AllPlates shown={shown} takes={takes} hand={hand} onto={onto} taking={taking} onOpen={(k) => { setKey(k); setSeen(null); setAll(false); }} /> : <PlateStage shown={{ ...(shown ?? { widthMm: USUAL_MM, depthMm: USUAL_MM, plates: [] }), ...plate?.size }} plate={drawn ?? NO_PLATE} purge={purge} seen={seen} how={how} {...(hand && { hand })} onLost={() => setNoView(true)} />)}
          <div className="print-note" role="status" data-testid="print-stage-note" data-middle={!plate} data-working={!!over && over === working} hidden={!over || !!work}>
            {!!over && over === working ? <Working says={over} /> : over}
          </div>
          {plate && !layers && !work && !beside && how?.legend}
          {run && <Progress />}
          {hand && !work && !beside && plate && !layers && plates.length > 1 && <label className="check sheet-keep"><input type="checkbox" checked={hand.held(plates.indexOf(plate))} disabled={hand.disabled} data-testid="sheet-hold-plate" onChange={(e) => hand.hold(plates.indexOf(plate), e.target.checked)} /> Hold this plate</label>}
        </div>
      </div>
      <aside className="print-side" aria-label="How to print it">
        <div className="tile-head"><h2>Print</h2><p>{PRINT_ABOUT}</p></div>
        <div className="print-choices" ref={side}>
          {looking && (
            <div className="layers-side" data-testid="layers-side" data-old={!fresh}>
              {layers && sliced.none === undefined ? (
                <>
                  <LookAtThese plate={layers} own={sliced.own === true} subject={sliced.subject} old={!fresh} post={sliced.post} keyOf={sliced.keyOf} note={sliced.note?.(layers, [...kept!.plates.values()], !fresh)} onShow={(place) => setLook({ plate: layers, place })}
                    others={plates.flatMap((p) => { const l = p === plate ? undefined : kept!.plates.get(p.key), count = l ? looksOf(l, sliced.own).length : 0; return count ? [{ name: p.name, count }] : []; })} />
                  <LayersBin plate={layers} own={sliced.own === true} names={sliced.names} />
                </>
              ) : <p className="print-hint">There are no layers for this plate.</p>}
            </div>
          )}
          <ShowPart.Provider value={noView ? null : showPart}><NeedsOf of={needs} subject={subject}>{children}</NeedsOf></ShowPart.Provider>
        </div>
        <div className="print-foot">
          {problem && !run && canShow && <Problem severity="warning" message={problem} testId="layers-problem" />}
          {kept && fresh && sliced.none === undefined ? <LayersSum plates={[...kept.plates.values()]} printer={sliced.printer} sides={sliced.sides?.map((s) => ({ name: s.name, plates: s.plates.flatMap((k) => kept.plates.get(k) ?? []) }))} /> : shown && plates.length > 0 && (
            <div className="print-sum" data-testid="print-sum"><strong>{allWords(plates)}</strong>
              {there === false && <span data-testid="layers-elsewhere">Estimates only <HelpMark name="Where are the exact figures?">Time and filament are worked out here, about right. For the exact figures, and to look through the layers one by one, open Charm Studio on the computer that has Bambu Studio.</HelpMark></span>}
              {there && sliced.none && <span data-testid="layers-none">No layers <HelpMark name="Why are there no layers?">{sliced.none}</HelpMark></span>}
              {!fresh && before}</div>
          )}
          {!saving.said && <NeedWarning needs={needs} />}
          {!saving.said && <ShowPart.Provider value={noView ? null : showPart}>{saving.warn}</ShowPart.Provider>}
          <WaitingHere subject={subject} />
          {held && <SaveHeld held={held} onLay={saving.lay} several={plates.length > 1} subject={sliced.none === undefined ? sliced.subject : subject} {...(sliced.none === undefined && { post: sliced.post, keyOf: sliced.keyOf })} />}
          <p role="status" data-testid="print-said" hidden={!said}>{said}</p>
          <p role="status" className="print-unchecked" data-testid="print-unchecked" hidden={!unchecked}>{unchecked && `This file was not checked: ${unchecked}. Look through its layers in Bambu Studio.`}</p>
          <div className="print-buttons">
            {canShow && !run && !fresh && <button type="button" className="btn btn-primary" disabled={!!saving.wait || !!stage || busy} title={working ?? saving.wait ?? undefined} data-testid="layers-show" onClick={show}><Layers aria-hidden /> {kept ? 'Show the layers again' : 'Show the layers'}</button>}
            <button type="button" className={`btn${canShow && !fresh ? '' : ' btn-primary'}`} disabled={(!!(saving.wait || working) && !fresh) || busy || !!run} title={(!fresh && (working ?? saving.wait)) || undefined} data-testid="print-save" onClick={checked.press}><Download aria-hidden /> {busy && !run ? 'Saving…' : checked.checking ? 'Checking the layers…' : held ? 'Save anyway' : saving.label ?? 'Save for Bambu Studio'}</button>
            {fresh && before}
          </div>
        </div>
      </aside>
    </>
  );
}

/** What is being worked on over the plate, with the steps before it. On its own, as it is drawn each second. */
function Working({ says }: { says: string }) {
  const work = useSteps(says);
  return <><WorkSteps steps={work.steps} /><p><span className="spinner" aria-hidden="true" />{says} <WorkTime {...work} /></p></>;
}

/** How far it is, for how long, and a way to stop it. */
function Progress() {
  const run = useLayers((s) => s.run), [now, setNow] = useState(Date.now()), { steps } = useSteps(run?.says ?? null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!run) return null;
  const s = Math.max(0, Math.floor((now - run.since) / 1000));
  return (
    <div className="layers-run" data-testid="layers-run">
      <WorkSteps steps={steps} />
      <p role="status" data-testid="layers-says">{run.saving ? 'Checking the layers. ' : ''}{run.says}</p>
      <progress aria-label="Working out the layers" {...(run.all > 0 && run.ready > 0 && { value: run.ready, max: run.all })} />
      <p aria-hidden>{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`} so far. {s >= 20 ? 'Several plates or colors take a few minutes. ' : ''}{run.saving ? 'It is saved when nothing is found. ' : ''}You can go on meanwhile; a change stops it.</p>
      <button type="button" className="btn" data-testid="layers-stop" onClick={stopLayers}><Square aria-hidden /> Stop</button>
    </div>
  );
}
