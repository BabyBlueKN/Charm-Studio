/**
 * Print (W-65, slice 1): one place to make ready what is in the workspace one came from. The plates on the left, the chosen one in 3D, the
 * choices on the right and one button that saves the file. It holds no work of its own: it shows the design or the split model as it is now,
 * and its choices are the ones of the older windows. See docs/design/PRINT_WORKSPACE.md.
 */
import { HelpMark } from '../ui/HelpMark';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, Layers, Square } from 'lucide-react';
import { loadCatalog, usePrinting } from '../printing/printing';
import { useApp } from '../state/app';
import { APP_TABS, useWorkspaceId } from '../state/uiMode';
import { modelInView, useModel } from '../split/model';
import { SpoolsPage } from '../split/Filaments';
import { goToTab } from '../ui/AppTabs';
import { Problem } from '../ui/Problem';
import type { Made } from '../printing/madeFiles';
import type { ShownPlate } from '../printing/shownLayers';
import { DesignPrint } from './DesignPrint';
import { forgetLayers, lookForSlicer, openLayers, sameOf, showLayers, stopLayers, timeWords, useLayers, gramWords, type LayersSource } from './layers';
import type { Place } from '../printing/lookFor';
import { LayersFacts, LayersStage } from './LayersPanel';
import type { ColourBy } from './useLayersView';
import { LookAtThese } from './LookAtThese';
import { looksOf } from './looks';
import { PlatePicture, PlateStage } from './PlateStage';
import { lookParts, type PlatesShown } from './plates';
import { SplitPrint } from './SplitPrint';
import { plateWords } from './words';
import './print.css';

export function PrintTab({ inert }: { inert: boolean }) {
  const space = useWorkspaceId(), model = useModel(modelInView) && space === 'splitter', empty = useApp((s) => s.project.rootIds.length === 0);
  const catalog = usePrinting((s) => s.catalog), failed = usePrinting((s) => s.catalogError);
  useEffect(() => { void loadCatalog(); void lookForSlicer(); }, []);
  const name = APP_TABS.find((t) => t.id === space)!.label;
  return (
    <>
      <section className="print-tab" aria-label="Print" data-testid="print-tab" inert={inert}>
        {model ? <SplitPrint catalog={catalog} failed={!!failed} /> : !empty ? <DesignPrint catalog={catalog} failed={!!failed} /> : (
          <Nothing title="There is nothing to print yet" go={name} onGo={() => goToTab(space)}>
            {space === 'splitter' ? 'Open a model in 3D Splitter first, then come back here.' : `Make something in ${name} first, then come back here.`}
          </Nothing>
        )}
      </section>
      {/* The page with the filaments at home, which the Splitter has too. */}
      <SpoolsPage />
    </>
  );
}

export function Nothing({ title, children, go, onGo }: { title: string; children: ReactNode; go: string; onGo: () => void }) {
  return (
    <div className="print-nothing" data-testid="print-nothing">
      <h2>{title}</h2>
      <p>{children}</p>
      <button type="button" className="btn btn-primary" onClick={onGo}>Go to {go}</button>
    </div>
  );
}

export interface Saving {
  /** Why nothing can be saved now, in words; null when it can. */
  wait: string | null;
  busy: boolean;
  said: string | null;
  /** `made`: the very file whose layers are shown, when there is one; else it is made now. */
  save: (made: Made | null) => void;
}
/** What the layers would be of; or `none`: why this has no layers, in words. */
export type Sliced = (Pick<LayersSource, 'subject' | 'of' | 'make'> & { none?: undefined; printer: string | null; names: ReadonlyMap<string, string>; /** Parts have support made here: Bambu Studio takes it for a part, and so do its layers. */ own?: boolean; /** Said under the figures of a plate. `old`: something changed since. */ note?: (plate: ShownPlate, all: readonly ShownPlate[], old: boolean) => ReactNode }) | { none: string };
/** The three columns. `stage`: what is said over the plate, such as that it is being worked out. */
export function PrintPage({ name, shown, stage, saving, sliced, children }: { name: string; shown: PlatesShown | null; stage: string | null; saving: Saving; sliced: Sliced; children: ReactNode }) {
  const { there, run, kept, problem, open } = useLayers(), [by, setBy] = useState<ColourBy>('kind'), [look, setLook] = useState<{ plate: ShownPlate; place: Place } | null>(null);
  const [key, setKey] = useState<string | null>(null), plates = shown?.plates ?? [], plate = plates.find((p) => p.key === key) ?? plates[0], space = useWorkspaceId(), from = APP_TABS.find((t) => t.id === space)!;
  const of = sliced.none === undefined ? sliced.of : null, stale = !!run && (!of || !sameOf(of, run.of)), fresh = !!kept && !!of && sameOf(of, kept.of), looking = open && !!kept, layers = looking && plate ? kept.plates.get(plate.key) : undefined;
  // What it works on is no longer what is printed: the answer would be of no use.
  useEffect(() => { if (stale) stopLayers(); }, [stale]);
  // Old layers are kept only while the page is open, and those of another design not at all: a large print takes much memory.
  const wasFresh = useRef(fresh), other = sliced.none === undefined && [run, kept].some((l) => l && l.subject !== sliced.subject);
  useEffect(() => { wasFresh.current = fresh; }, [fresh]);
  useEffect(() => () => { if (useLayers.getState().kept && !wasFresh.current) forgetLayers(); }, []);
  useEffect(() => { if (other) forgetLayers(); }, [other]);
  const show = (): void => { if (sliced.none === undefined) void showLayers({ subject: sliced.subject, of: sliced.of, make: sliced.make, plates: plates.map((p) => ({ key: p.key, plate: p.plate, side: p.side, look: () => lookParts(p.parts, shown!) })) }); };
  const canShow = there === true && sliced.none === undefined, { busy } = saving;
  const saved = saving.said ?? (fresh ? null : saving.wait), said = saved ?? (fresh ? 'This file is the one whose layers you see. That is worked out, not printed: look at it all before you print.' : canShow ? 'Look at the layers before you print, here or in Bambu Studio.' : 'Look it over in Bambu Studio before you print.');
  return (
    <>
      <aside className="print-plates" aria-label="Plates">
        <h2>Plates</h2>
        <p className="print-from" title={name}>{name}<button type="button" className="link-btn" data-testid="print-back" onClick={() => goToTab(from.id)}>Change it in {from.label}</button></p>
        <div role="radiogroup" aria-label="Plate to show" className="plate-list" data-testid="print-plates">
          {shown && plates.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={p === plate} tabIndex={p === plate ? 0 : -1} className={p === plate ? 'on' : ''} title={p.parts.map((q) => q.name).join(', ')} data-testid="print-plate" onClick={() => setKey(p.key)}>
              <PlatePicture shown={shown} plate={p} />
              <strong>{p.name}</strong><span>{plateWords(p.parts.length, p.filaments)}</span>
              {fresh && kept.plates.has(p.key) && <span>{timeWords(kept.plates.get(p.key)!.seconds)}, {gramWords(kept.plates.get(p.key)!.grams)}</span>}
            </button>
          ))}
        </div>
      </aside>
      <div className="print-stage">
        {layers && shown && plate ? <LayersStage plate={layers} name={plate.key} widthMm={shown.widthMm} depthMm={shown.depthMm} by={by} old={!fresh} look={look} /> : shown && plate && <PlateStage shown={shown} plate={plate} />}
        <p className="print-note" role="status" data-testid="print-stage-note" hidden={!stage && !(looking && (!fresh || !layers))}>{looking && !fresh ? 'Something changed. These are the layers from before.' : looking && !layers ? 'There are no layers for this plate.' : stage}</p>
      </div>
      <aside className="print-side" aria-label="How to print it">
        {kept && (
          <div className="segmented print-sides" role="radiogroup" aria-label="What to look at" data-testid="print-views">
            {[false, true].map((l) => <button key={String(l)} type="button" role="radio" aria-checked={looking === l} tabIndex={looking === l ? 0 : -1} className={looking === l ? 'on' : ''} data-testid={l ? 'view-layers' : 'view-choices'} onClick={() => openLayers(l)}>{l ? 'Layers' : 'Choices'}</button>)}
          </div>
        )}
        <div className="print-choices" hidden={looking}>{children}</div>
        {looking && <div className="print-choices" data-testid="layers-side" data-old={!fresh}>{layers && sliced.none === undefined ? <LayersFacts plate={layers} printer={sliced.printer} by={by} onBy={setBy} names={sliced.names} own={sliced.own === true} note={<LookAtThese plate={layers} own={sliced.own === true} subject={sliced.subject} old={!fresh} note={sliced.note?.(layers, [...kept!.plates.values()], !fresh)} onShow={(place) => setLook({ plate: layers, place })}
          others={plates.flatMap((p) => { const l = p === plate ? undefined : kept!.plates.get(p.key), count = l ? looksOf(l, sliced.own).length : 0; return count ? [{ name: p.name, count }] : []; })} />} /> : <p className="print-hint">There are no layers for this plate.</p>}</div>}
        <div className="print-foot">
          {problem && !run && canShow && <Problem severity="warning" message={problem} testId="layers-problem" />}
          {there === false && <p data-testid="layers-elsewhere">No layers to see on this computer. <HelpMark name="Where can I see the layers?">To see the layers, open Charm Studio on the computer that has Bambu Studio.</HelpMark></p>}
          {there && sliced.none && <p data-testid="layers-none">{sliced.none}</p>}
          {run && <Progress />}
          <p role="status" data-testid="print-said">{said}</p>
          {canShow && !run && !fresh && <button type="button" className="btn btn-primary" disabled={!!saving.wait || !!stage || busy} data-testid="layers-show" onClick={show}><Layers aria-hidden /> {kept ? 'Show the layers again' : 'Show the layers'}</button>}
          <button type="button" className={`btn${canShow && !fresh ? '' : ' btn-primary'}`} disabled={(!!saving.wait && !fresh) || busy} data-testid="print-save" onClick={() => saving.save(fresh ? kept.made : null)}><Download aria-hidden /> {busy && !run ? 'Saving…' : 'Save for Bambu Studio'}</button>
        </div>
      </aside>
    </>
  );
}

/** How far it is, for how long, and a way to stop it. */
function Progress() {
  const run = useLayers((s) => s.run), [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  if (!run) return null;
  const s = Math.max(0, Math.floor((now - run.since) / 1000));
  return (
    <div className="layers-run" data-testid="layers-run">
      <p role="status" data-testid="layers-says">{run.says}</p>
      <progress aria-label="Working out the layers" {...(run.all > 0 && run.ready > 0 && { value: run.ready, max: run.all })} />
      <p aria-hidden>{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`} so far. {s >= 20 ? 'Several plates or colours take a few minutes. ' : ''}You can go on meanwhile; a change stops it.</p>
      <button type="button" className="btn" data-testid="layers-stop" onClick={stopLayers}><Square aria-hidden /> Stop</button>
    </div>
  );
}
