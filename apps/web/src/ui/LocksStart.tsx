/** The Locks page of the Handles page: the loose parts of the locks, for a number of stamps or as many as fit. One size only. */
import { HelpMark } from './HelpMark';
import { useEffect, useMemo, useState } from 'react';
import { plateRect } from '@charm-studio/catalog';
import { lockParts, lockPlateDefaults } from '@charm-studio/defaults';
import { commands } from '@charm-studio/document';
import { docStore, useApp } from '../state/app';
import { openPage } from '../state/pages';
import { geometryFor, loadCatalog, usePrinting } from '../printing/printing';
import { Stepper } from './HandleChoice';
import { lockCounts, lockWords, planLocks } from './lockPlate';
import { MainButton } from './MainButton';

export function LocksStart({ makeDesign }: { makeDesign: (add: () => void) => Promise<void> }) {
  const project = useApp((s) => s.project);
  const cat = usePrinting((s) => s.catalog);
  const [sets, setSets] = useState<number>(lockPlateDefaults.sets);
  const [fill, setFill] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => void loadCatalog(), []);
  const geometry = useMemo(() => geometryFor(project, cat), [project, cat]);
  const plan = useMemo(() => planLocks(geometry, fill ? 'fill' : sets), [geometry, sets, fill]);
  const printer = project.printing.printer;
  const count = plan?.sets ?? 0, words = lockWords(count);

  const make = async () => {
    if (!plan) return;
    setBusy(true);
    await makeDesign(() => void commands.addLockParts(docStore, plan.placed.map((p) => ({ part: p.part, at: [p.x, p.y] as const })), { plates: plan.plates, projectName: words.charAt(0).toUpperCase() + words.slice(1), printer }));
    setBusy(false);
  };

  return (
    <>
      <header>
        <h1><span id="handles-title">How many stamps need locks?</span> <HelpMark what="a lock">Each stamp has two locks that hold it in its cutter. They come in one size, so every lock fits every set.</HelpMark></h1>
      </header>
      <div className="handles-cols">
        <div>
          <div className="handle-rows"><div className="lock-card">
            <div className="handle-row-numbers">
              <Stepper label="Stamps" unit="" min={1} max={lockPlateDefaults.maxSets} value={fill ? count || 1 : sets} disabled={fill} testId="locks-count" onChange={setSets} />
              <div className="segmented" role="group" aria-label="Quick choices">
                {[1, 5].map((n) => <button key={n} type="button" aria-pressed={!fill && sets === n} className={!fill && sets === n ? 'on' : ''} onClick={() => { setFill(false); setSets(n); }} data-testid={`locks-${n}`}>{n}</button>)}
                <button type="button" aria-pressed={fill} className={fill ? 'on' : ''} onClick={() => setFill(!fill)} data-testid="locks-fill">Fill the plate</button>
              </div>
            </div>
            <ul className="lock-list" data-testid="locks-parts">
              {lockCounts(count).map((text, i) => <li key={text}><span className={`handle-dot row-${i}`} aria-hidden />{text}</li>)}
            </ul>
          </div></div>
          <p className="hint" data-testid="locks-untested">These locks have not been printed yet: best to wait. <HelpMark name="Why wait with the locks?">Their clip is very tight. A simpler lock is being tested.</HelpMark></p>
        </div>
        <div className="handles-side">
          {plan
            ? (
              <div className={`plate-pictures${plan.plates > 1 ? ' many' : ''}`} role="img" aria-label={`Plate with ${words}`} data-testid="locks-plate">
                {Array.from({ length: plan.plates }, (_, k) => {
                  const r = plateRect(geometry, k), w = r.x1 - r.x0, h = r.y1 - r.y0;
                  return (
                    <svg key={k} viewBox={`${r.x0 - 2} ${-r.y1 - 2} ${w + 4} ${h + 4}`} aria-hidden>
                      <rect className="plate-bed" x={r.x0} y={-r.y1} width={w} height={h} rx={6} />
                      {plan.placed.filter((p) => p.plate === k).map((p, i) => {
                        const n = lockParts.findIndex((q) => q.id === p.part), q = lockParts[n]!;
                        return <rect key={i} className={`plate-lock row-${n}`} x={p.x - q.widthMm / 2} y={-p.y - q.depthMm / 2} width={q.widthMm} height={q.depthMm} rx={2} />;
                      })}
                    </svg>
                  );
                })}
              </div>
            )
            : <p className="hint picture-wait">The locks do not fit on this plate.</p>}
          <p className="handles-printer">
            <span>{printer ? `${printer.modelName}, plate` : 'Plate'} {Math.round(geometry.widthMm)} × {Math.round(geometry.depthMm)} mm</span>
            <button type="button" className="link-btn" onClick={() => openPage('printing')} data-testid="locks-printer">Change printer</button>
          </p>
          <p className="you-get" data-testid="you-get">
            <span>{plan ? `You get ${words}${plan.plates > 1 ? `, on ${plan.plates} plates` : ''}, ready to save for printing.` : 'Nothing to make yet.'}</span>
            {project.rootIds.length > 0 && <small>They open as a new design. The one you have open stays in My designs.</small>}
          </p>
          <MainButton ready={!busy && !!plan} waiting={busy} onPress={() => void make()} testId="locks-make">{`Make ${words}`}</MainButton>
        </div>
      </div>
    </>
  );
}
