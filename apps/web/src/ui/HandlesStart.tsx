/**
 * Handles, opened from the tools of the Cookie Cutter workspace (owner, 2026-12-16): a plate of handles on its own prints quicker than one handle with
 * every set. Any mix of designs and sizes, each in a number or as many as fit. They are made as a design
 * of their own; the open one stays in My designs.
 */
import { HelpMark } from './HelpMark';
import { LocksStart } from './LocksStart';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { plateRect } from '@charm-studio/catalog';
import { handlePlateDefaults, handleSizes, handleType } from '@charm-studio/defaults';
import { commands } from '@charm-studio/document';
import { docStore, toast, useApp } from '../state/app';
import * as A from '../state/actions';
import { openPage } from '../state/pages';
import { geometryFor, loadCatalog, usePrinting } from '../printing/printing';
import { goToTab } from './AppTabs';
import { HandleSize, HandleTypeSelect, sizeNote, Stepper } from './HandleChoice';
import { MAX_ROWS, newRow, planHandles, plateWords, readRows, type HandlePlate, type HandleRow, type PlateTypeId } from './handlePlate';
import { MainButton } from './MainButton';
import { usePageKeys } from './pageKeys';

const STORE = 'charm-studio:handle-plate';
const MAX = handlePlateDefaults.maxCount;
const kept = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Makes the parts as a design of their own and shows them; the open design stays in My designs. */
async function makeDesign(add: () => void): Promise<void> {
  try {
    if (docStore.project.rootIds.length) A.newProject();
    add();
    A.setSelection([]);
    goToTab('cookie');
    await A.fitWhenReady();
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error');
  }
}

type Sub = 'handles' | 'locks';
const SUB = 'charm-studio:handle-page';

/** Handles, and the locks between stamps and cutters (owner, 2026-12-16). Both are printed apart from the sets. */
export function HandlesStart() {
  const [sub, setSub] = useState<Sub>(() => (kept(SUB) === 'locks' ? 'locks' : 'handles'));
  usePageKeys();
  const show = (id: Sub) => {
    setSub(id);
    try {
      localStorage.setItem(SUB, id);
    } catch {
      /* private mode: not remembered */
    }
  };
  return (
    <section className="welcome" aria-labelledby="handles-title" data-testid="handles-page">
      <div className="welcome-in">
        <div className="segmented sub-tabs" role="group" aria-label="What to print">
          {([['handles', 'Handles'], ['locks', 'Locks']] as const).map(([id, name]) => (
            <button key={id} type="button" aria-pressed={sub === id} className={sub === id ? 'on' : ''} onClick={() => show(id)} data-testid={`sub-${id}`}>{name}</button>
          ))}
        </div>
        <button type="button" className="link-btn place-back" data-testid="handles-back" onClick={() => goToTab('cookie')}><ArrowLeft size={15} aria-hidden /> Back to your cookie cutter</button>
        {sub === 'handles' ? <Handles /> : <LocksStart makeDesign={makeDesign} />}
      </div>
    </section>
  );
}

function Handles() {
  const project = useApp((s) => s.project);
  const cat = usePrinting((s) => s.catalog);
  const [rows, setRows] = useState(() => readRows(kept(STORE)));
  const [busy, setBusy] = useState(false);
  useEffect(() => void loadCatalog(), []);
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(rows));
    } catch {
      /* private mode: not remembered */
    }
  }, [rows]);

  const geometry = useMemo(() => geometryFor(project, cat), [project, cat]);
  const plan = useMemo(() => planHandles(geometry, rows), [geometry, rows]);
  // Only one row can fill the plate.
  const change = (i: number, patch: Partial<HandleRow>) => setRows((old) => old.map((r, k) => (k === i ? { ...r, ...patch } : patch.fill ? { ...r, fill: false } : r)));
  const total = plan?.placed.length ?? 0;
  const words = plan ? plateWords(rows, plan.counts) : '';
  const printer = project.printing.printer;
  const untried = rows.find((r) => sizeNote(r.sizeMm));

  const make = async () => {
    if (!plan || !total) return;
    setBusy(true);
    await makeDesign(() => void commands.addHandles(docStore, plan.placed.map((h) => {
        const r = rows[h.row]!;
        return { revision: handleType(r.type).revision as 'V7.1' | 'V7.1F', sizeMm: r.sizeMm, at: [h.x, h.y] as const };
      }), { plates: plan.plates, projectName: words, printer }));
    setBusy(false);
  };

  return (
    <>
        <header>
          <h1><span id="handles-title">Which handles would you like to print?</span> <HelpMark name="How many handles do I need?">Each stamp needs its own handle, because the handle is glued. You can mix designs and sizes on one plate.</HelpMark></h1>
        </header>
        <div className="handles-cols">
          <div>
            <ul className="handle-rows">
              {rows.map((r, i) => (
                <li key={i} data-testid={`handles-row-${i}`}>
                  <span className={`handle-dot row-${i % 4}`} aria-hidden />
                  <HandleTypeSelect plateOnly value={r.type} testId={`handles-type-${i}`} onChange={(id) => change(i, { type: id as PlateTypeId })} />
                  {rows.length > 1 && <button type="button" className="icon-btn" aria-label={`Remove handle ${i + 1}`} title="Remove" onClick={() => setRows((old) => old.filter((_, k) => k !== i))} data-testid={`handles-remove-${i}`}><Trash2 size={18} /></button>}
                  <div className="handle-row-numbers">
                    <HandleSize value={r.sizeMm} testId={`handles-size-${i}`} onChange={(sizeMm) => change(i, { sizeMm })} />
                    <Stepper label="How many" unit="" min={r.fill ? 0 : 1} max={MAX} value={r.fill ? plan?.counts[i] ?? 0 : r.count} disabled={r.fill} testId={`handles-count-${i}`} onChange={(count) => change(i, { count })} />
                    <div className="segmented" role="group" aria-label={`Quick choices for handle ${i + 1}`}>
                      {[1, 10].map((n) => <button key={n} type="button" aria-pressed={!r.fill && r.count === n} className={!r.fill && r.count === n ? 'on' : ''} onClick={() => change(i, { count: n, fill: false })} data-testid={`handles-${n}-${i}`}>{n}</button>)}
                      <button type="button" aria-pressed={r.fill} className={r.fill ? 'on' : ''} onClick={() => change(i, { fill: !r.fill })} data-testid={`handles-fill-${i}`}>Fill the plate</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <button type="button" className="btn" disabled={rows.length >= MAX_ROWS} onClick={() => setRows((old) => [...old, newRow()])} data-testid="handles-add"><Plus size={16} aria-hidden /> Add another design or size</button>
            {untried && <p className="hint" data-testid="handles-size-note">{sizeNote(untried.sizeMm)}</p>}
          </div>
          <div className="handles-side">
            {plan && total > 0
              ? <PlatePicture plan={plan} rows={rows} geometry={geometry} />
              : <p className="hint picture-wait">{plan ? 'There is no room left for more handles.' : `That is too many for one design. Choose at most ${MAX} handles.`}</p>}
            <p className="handles-printer">
              <span>{printer ? `${printer.modelName}, plate` : 'Plate'} {Math.round(geometry.widthMm)} × {Math.round(geometry.depthMm)} mm</span>
              <button type="button" className="link-btn" onClick={() => openPage('printing')} data-testid="handles-printer">Change printer</button>
            </p>
            <p className="you-get" data-testid="you-get">
              <span>{total ? `You get ${words}${plan!.plates > 1 ? `, on ${plan!.plates} plates` : ''}, ready to save for printing.` : 'Nothing to make yet.'}</span>
              {project.rootIds.length > 0 && <small>They open as a new design. The one you have open stays in its own tab.</small>}
            </p>
            <MainButton ready={!busy && total > 0} waiting={busy} onPress={() => void make()} testId="handles-make">{total === 1 ? 'Make the handle' : `Make ${total} handles`}</MainButton>
          </div>
        </div>
    </>
  );
}

/** The plates from above, with every handle where it will be. */
function PlatePicture({ plan, rows, geometry }: { plan: HandlePlate; rows: readonly HandleRow[]; geometry: ReturnType<typeof geometryFor> }) {
  return (
    <div className={`plate-pictures${plan.plates > 1 ? ' many' : ''}`} role="img" aria-label={`Plate with ${plateWords(rows, plan.counts)}`} data-testid="handles-plate">
      {Array.from({ length: plan.plates }, (_, k) => {
        const r = plateRect(geometry, k), w = r.x1 - r.x0, h = r.y1 - r.y0;
        return (
          <svg key={k} viewBox={`${r.x0 - 2} ${-r.y1 - 2} ${w + 4} ${h + 4}`} aria-hidden>
            <rect className="plate-bed" x={r.x0} y={-r.y1} width={w} height={h} rx={6} />
            {plan.placed.filter((p) => p.plate === k && rows[p.row]).map((p, i) => {
              const { sizeMm, type } = rows[p.row]!;
              return (
                <g key={i} className={`plate-handle row-${p.row % 4}`}>
                  <circle cx={p.x} cy={-p.y} r={sizeMm / 2} />
                  {type === 'twist' && <circle className="plate-mark" cx={p.x} cy={-p.y} r={sizeMm * (2 / handleSizes.standard)} />}
                </g>
              );
            })}
          </svg>
        );
      })}
    </div>
  );
}
