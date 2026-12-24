/**
 * Print (W-65, slice 1): one place to make ready what is in the workspace one came from. The plates on the left, the chosen one in 3D, the
 * choices on the right and one button that saves the file. It holds no work of its own: it shows the design or the split model as it is now,
 * and its choices are the ones of the older windows. See docs/design/PRINT_WORKSPACE.md.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { loadCatalog, usePrinting } from '../printing/printing';
import { useApp } from '../state/app';
import { APP_TABS, useWorkspaceId } from '../state/uiMode';
import { modelInView, useModel } from '../split/model';
import { SpoolsPage } from '../split/Filaments';
import { goToTab } from '../ui/AppTabs';
import { DesignPrint } from './DesignPrint';
import { PlatePicture, PlateStage } from './PlateStage';
import type { PlatesShown } from './plates';
import { SplitPrint } from './SplitPrint';
import { plateWords } from './words';
import './print.css';

export function PrintTab({ inert }: { inert: boolean }) {
  const space = useWorkspaceId(), model = useModel(modelInView) && space === 'splitter', empty = useApp((s) => s.project.rootIds.length === 0);
  const catalog = usePrinting((s) => s.catalog), failed = usePrinting((s) => s.catalogError);
  useEffect(() => { void loadCatalog(); }, []);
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
  save: () => void;
}
/** The three columns. `stage`: what is said over the plate, such as that it is being worked out. */
export function PrintPage({ name, shown, stage, saving, children }: { name: string; shown: PlatesShown | null; stage: string | null; saving: Saving; children: ReactNode }) {
  const [key, setKey] = useState<string | null>(null), plates = shown?.plates ?? [], plate = plates.find((p) => p.key === key) ?? plates[0], space = useWorkspaceId(), from = APP_TABS.find((t) => t.id === space)!;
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
            </button>
          ))}
        </div>
      </aside>
      <div className="print-stage">
        {shown && plate && <PlateStage shown={shown} plate={plate} />}
        <p className="print-note" role="status" data-testid="print-stage-note" hidden={!stage}>{stage}</p>
      </div>
      <aside className="print-side" aria-label="How to print it">
        <div className="print-choices">{children}</div>
        <div className="print-foot">
          <p role="status" data-testid="print-said">{saving.said ?? saving.wait ?? 'Look it over in Bambu Studio before you print: this page does not slice.'}</p>
          <button type="button" className="btn btn-primary" disabled={!!saving.wait || saving.busy} data-testid="print-save" onClick={saving.save}><Download aria-hidden /> {saving.busy ? 'Saving…' : 'Save for Bambu Studio'}</button>
        </div>
      </aside>
    </>
  );
}
