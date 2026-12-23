/** How the parts are laid on the plate: which way up, for which printer, and whether they fit. */
import { useEffect } from 'react';
import { Layers, Minus, Pencil, Plus, Scissors, TriangleAlert, Undo2, WandSparkles } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadCatalog, usePrinting } from '../printing/printing';
import { useLengths } from '../state/units';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { cancelPlanEdit, changeable, cutPlan, dropPlan, editPlanItem, editPlanLine, flatCut, lineCan, keepPlanEdit, partNamed, planGrow, planParts, planUndoClick, planWhy, plugged, setLay, setPlanItem, setPlanPlug, setStay, showOnPlate, splitByItself, stopSplitting, useModel, waysNow, type PlanState } from './model';
import { PLUG_DEEP_MM, PLUG_SHARE, type ConnectorChoice } from './recipe';
import { DotsPanel } from './DotsPanel';
import { layVerdict, layWords, touchWords } from './layWords';
import { seamHint, seamOf, seamOptions } from './shellSeam';
import { choosePrinter, fitsHow, plateOf, useSplitPrinter } from './plates';

/** Less than this inside a closed room is the rounding of a roof. */
const SHUT_IN_MM3 = 100;

export function PrinterField({ testId }: { testId: string }) {
  const catalog = usePrinting((p) => p.catalog), failed = usePrinting((p) => p.catalogError), printer = useSplitPrinter((p) => p.id);
  useEffect(() => { void loadCatalog(); }, []);
  return (
    <>
      <label className="field long-choice">
        <span>Printer</span>
        <select value={catalog && printer ? printer : ''} disabled={!catalog} data-testid={testId} onChange={(e) => choosePrinter(e.target.value || null)}>
          <option value="">{plateOf(null, null).name}</option>
          {catalog?.printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {failed && <p className="hint">The list of printers could not be loaded.</p>}
    </>
  );
}

/** The colours that tell the parts of a plan apart on the model: as the worker draws them. */
const PLAN_TINTS = ['rgb(230,75,60)', 'rgb(60,140,230)', 'rgb(250,190,40)', 'rgb(90,190,110)', 'rgb(170,100,210)', 'rgb(240,130,190)', 'rgb(60,200,200)', 'rgb(150,110,70)', 'rgb(120,120,240)', 'rgb(200,220,80)'];
const CONNECTOR_WORDS: Record<Exclude<ConnectorChoice, 'auto'> | 'seat', string> = { plug: 'Plug', bars: 'Rectangles', peg: 'Peg', seat: 'Tapered seat', none: 'None' };

export function AutoSection({ most, setMost }: { most: number; setMost: (n: number) => void }) {
  const s = useModel(), { busy, health, splitting, plan } = s, { mostRange } = splitterDefaults.autoSplit;
  if (health && !health.ready) return null;
  const plate = async () => plateOf(await loadCatalog(), useSplitPrinter.getState().id);
  const go = async (): Promise<void> => splitByItself(most, await plate());
  return (
    <Section kind="shape" icon={WandSparkles} title="Split it for me" id="model-auto">
      {splitting ? <button type="button" className="btn" disabled={splitting === 'stopping'} data-testid="auto-stop" onClick={stopSplitting}>{splitting === 'stopping' ? 'Stopping…' : 'Stop after this step'}</button> : s.dots?.plan ? (
        <>
          <p className="hint" data-testid="plan-line-hint">Changing where <strong>{s.dots.plan.state.items[s.dots.plan.index]!.name || 'this part'}</strong> is cut off. Nothing is cut yet.</p>
          <DotsPanel />
        </>
      ) : plan ? (
        <PlanList plan={plan} pegsOn={s.pegs.on} blocked={!!busy || !!s.finding} onCut={() => cutPlan()} />
      ) : (
        <>
          <p className="hint">Looks at the shape and the colours and plans the parts that print faster and with less support on their own, such as eyes, arms and legs. You see the plan, with a connector for each part, before anything is cut.</p>
          <PrinterField testId="auto-printer" />
          <NumberField label="Parts, at most" value={most} min={mostRange[0]} max={mostRange[1]} step={1} unit="" integer disabled={!!busy || s.choosing} testId="auto-most" onCommit={(v) => setMost(v)} />
          <button type="button" className="btn btn-primary btn-main" disabled={!!busy || !health} data-testid="auto-plan" onClick={async () => planParts(most, await plate())}><WandSparkles aria-hidden /> Plan the parts</button>
          <button type="button" className="btn" disabled={!!busy || !health} data-testid="auto-go" onClick={() => void go()}>Cut straight to fit the printer</button>
          {!health && <p className="hint" data-testid="auto-go-why">The model is still being checked. This takes a moment.</p>}
          <p className="hint">“Parts, at most” counts the parts one split or plan makes, here and under “Split off an object”: the parts there are already do not count. Planning takes up to a minute or two for a large model. Every cut can be undone, and hidden parts are left alone.</p>
        </>
      )}
    </Section>
  );
}

function PlanList({ plan, pegsOn, blocked, onCut }: { plan: PlanState; pegsOn: boolean; blocked: boolean; onCut: () => Promise<void> }) {
  const { items, edit } = plan, on = items.filter((i) => i.on).length;
  let shade = 0;
  const tints = items.map((i) => (i.on && i.object ? PLAN_TINTS[shade++ % PLAN_TINTS.length]! : 'transparent'));
  if (edit) {
    const item = items[edit.index]!;
    return (
      <>
        <p className="hint" data-testid="plan-edit-hint">Changing {item.name || 'this part'}. Click on the model to add the thing under the pointer, or click inside it to take that away.</p>
        <div className="row-buttons">
          <button type="button" className="btn" disabled={blocked || !edit.ops.length} data-testid="plan-smaller" onClick={() => void planGrow(-1)}><Minus aria-hidden /> Smaller</button>
          <button type="button" className="btn" disabled={blocked || !edit.ops.length} data-testid="plan-larger" onClick={() => void planGrow(1)}><Plus aria-hidden /> Larger</button>
          <button type="button" className="btn" disabled={blocked || !edit.ops.length} data-testid="plan-undo-click" onClick={() => void planUndoClick()}><Undo2 aria-hidden /> Undo click</button>
        </div>
        <button type="button" className="btn btn-primary btn-main" disabled={blocked} data-testid="plan-keep" onClick={() => void keepPlanEdit()}>Keep this change</button>
        <button type="button" className="btn" disabled={blocked} onClick={() => cancelPlanEdit()}>Cancel</button>
      </>
    );
  }
  return (
    <>
      <p className="hint" data-testid="plan-hint">{items.some((i) => i.chosen) ? 'The ticked parts would print better on their own. Check each one on the model, change it if needed, then cut. Each of the others says why it is left out; you can take them too.' : 'None of these pays on its own, but you can still take any of them.'}{plan.smoothed ? ` ${plan.smoothed} rough ${plan.smoothed === 1 ? 'place was' : 'places were'} made smooth first.` : ''}</p>
      <ul className="choice-list plan-list" data-testid="plan-list">
        {items.map((item, i) => (
          <li key={i} data-testid="plan-item">
            <label className="plan-take">
              <input type="checkbox" checked={item.on} disabled={blocked} aria-label={`Cut off ${item.name || `part ${i + 1}`}`} onChange={(e) => setPlanItem(i, { on: e.target.checked })} />
              <span className="swatch" style={{ background: tints[i] }} aria-hidden />
            </label>
            <span className="plan-what">
              {item.kind === 'plane' ? <strong className="plan-name">{item.name}</strong> : <input className="plan-name" value={item.name} disabled={blocked} aria-label={`Name of part ${i + 1}`} data-testid="plan-name" onChange={(e) => setPlanItem(i, { name: e.target.value })} />}
              <small>{planWhy(item)}</small>
            </span>
            <select value={flatCut(item) ? (plan.pegs || pegsOn ? 'peg' : 'none') : item.connector} disabled={blocked || !item.on || (flatCut(item) && pegsOn)} title={flatCut(item) && pegsOn ? 'Pegs are on for every flat joint of this model. Turn them off under Pegs and magnets to cut without.' : undefined} aria-label={`Connector for ${item.name || `part ${i + 1}`}`} data-testid="plan-connector" onChange={(e) => setPlanItem(i, { connector: e.target.value as ConnectorChoice })}>
              {!flatCut(item) && <option value="auto">Automatic ({CONNECTOR_WORDS[item.suggested].toLowerCase()})</option>}
              {(Object.keys(CONNECTOR_WORDS) as (keyof typeof CONNECTOR_WORDS)[]).filter((k) => !flatCut(item) || k === 'peg' || k === 'none').map((k) => <option key={k} value={k}>{CONNECTOR_WORDS[k]}</option>)}
            </select>
            <button type="button" className="icon-btn" disabled={blocked || !(changeable(item) || lineCan(item))} title={lineCan(item) ? 'Change its cut line with dots' : item.kind === 'plane' ? 'A straight cut goes where its plane is' : 'Change it'} aria-label={`Change ${item.name || `part ${i + 1}`}`} data-testid="plan-adjust" onClick={() => { if (lineCan(item)) return void editPlanLine(i); try { editPlanItem(i); } catch { /* another part is being changed: its buttons say so */ } }}><Pencil size={16} /></button>
            {item.on && seamOf(item) && (
              <div role="radiogroup" aria-label={`Where the seam of ${item.name || `part ${i + 1}`} lies`} className="seam-choice" data-testid="plan-seam">
                {seamOptions(item).map((o) => (
                  <label key={o.seam} className={`strategy ${seamOf(item) === o.seam ? 'on' : ''}`}><input type="radio" name={`plan-seam-${i}`} checked={seamOf(item) === o.seam} disabled={blocked} data-testid={`plan-seam-${o.seam}`} onChange={() => setPlanItem(i, { shellSeam: o.seam })} />
                    <span><strong>{o.name}</strong><span className="hint block">{seamHint(o)}</span></span></label>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {items.some((i) => i.on && flatCut(i)) && <p className="hint" data-testid="plan-limb-hint">{items.some((i) => i.on && i.kind === 'colour' && i.seam === 'flat') ? 'Arms, legs, a head, a tail and a shell are cut flat, so the edge is clean. The cut is turned at the joint until the part stands on that face to print with as little support as can be; limbs come off before the shell. Pegs or nothing join all flat cuts alike' : 'Arms, legs, a head or a tail are cut flat, so the edge is clean. The cut is turned at the joint until the part stands on that face to print with as little support as can be. Pegs or nothing join all flat cuts alike'}{pegsOn ? '; pegs are already on for this model, so they get pegs' : ''}.{items.some((i) => i.on && i.seam === 'edge') ? ' An arm or a leg that goes into a part of another colour is cut along that edge instead: behind the seam the cut runs inward to a flat face for one large peg.' : ''}</p>}
      {items.some(plugged) && (
        <>
          <p className="hint" data-testid="plan-plug-hint">Eyes and mouths narrow to a rounded plug that is glued into the body. Where there is less room, the plug gets wider or shorter.</p>
          <NumberField label="Plug width" description="Compared with the eye or mouth it belongs to." value={Math.round(100 * (plan.plug?.share ?? splitterDefaults.inlayPlug.shares[0]!))} min={100 * PLUG_SHARE[0]} max={100 * PLUG_SHARE[1]} step={5} unit="%" integer disabled={blocked} testId="plan-plug-width" onCommit={(v) => setPlanPlug({ share: v / 100 })} />
          <NumberField label="Plug depth" value={plan.plug?.deepMm ?? splitterDefaults.inlayPlug.deepsMm[0]!} min={PLUG_DEEP_MM[0]} max={PLUG_DEEP_MM[1]} step={0.1} disabled={blocked} testId="plan-plug-depth" onCommit={(v) => setPlanPlug({ deepMm: v })} />
        </>
      )}
      {plan.straight && <p className="hint">The model is also too big for the printer. After these, use Cut straight to fit the printer.</p>}
      <button type="button" className="btn btn-primary btn-main" disabled={blocked || !on} data-testid="plan-cut" onClick={() => void onCut()}><Scissors aria-hidden /> Cut {on === 1 ? 'this part' : `these ${on} parts`}</button>
      <button type="button" className="btn" disabled={blocked} data-testid="plan-cancel" onClick={dropPlan}>Cancel</button>
    </>
  );
}

export function PrintSection() {
  const L = useLengths(), s = useModel(), { lay, now, busy, health, onPlate, wayProblem } = s, catalog = usePrinting((p) => p.catalog), printer = useSplitPrinter((p) => p.id);
  if (health && !health.ready) return null;
  const plate = plateOf(catalog, printer), ways = waysNow(s), list = ways ? now.parts.flatMap((p) => {
    const w = ways.parts[p.key];
    if (!w) return [];
    const stays = lay.stay.includes(p.key), turns = w.best.down !== w.now.down && w.best.down.some((v, k) => Math.abs(v - w.now.down[k]!) > 1e-6), used = turns && !stays ? w.best : w.now, size = (stays ? w.stands : w.turned).size;
    return [{ key: p.key, name: now.parts.length > 1 ? partNamed(s, p) : 'The model', stays, turns, used, before: w.now, after: w.best, size, fits: fitsHow(size, plate) !== null }];
  }) : [];
  const all = (of: 'before' | 'used') => list.reduce((n, p) => ({ supportMm3: n.supportMm3 + p[of].supportMm3, touchedMm2: n.touchedMm2 + p[of].touchedMm2, skinTouchedMm2: n.skinTouchedMm2 + p[of].skinTouchedMm2 }), { supportMm3: 0, touchedMm2: 0, skinTouchedMm2: 0 }), big = list.filter((p) => !p.fits);
  return (
    <Section kind="shape" icon={Layers} title="On the plate" id="model-print">
      <label className="check"><input type="checkbox" checked={lay.on} disabled={!!busy || !health} data-testid="lay-on" onChange={(e) => setLay(e.target.checked)} /> Turn {now.parts.length > 1 ? 'each part' : 'the model'} the best way up</label>
      {!lay.on ? <p className="hint">Looks at every way {now.parts.length > 1 ? 'a part' : 'the model'} can lie on the plate. It takes the one that needs least support, unless another leaves clearly fewer marks where they show. Files are then saved already turned.</p> : (
        <>
          <PrinterField testId="lay-printer" />
          <p className="lay-verdict" role="status" data-testid="lay-verdict">{wayProblem ?? (!ways ? 'Looking for the best way up…' : layVerdict(all('before'), all('used')))}</p>
          {big.length > 0 && <p className="model-warning" role="alert" data-testid="lay-big"><TriangleAlert aria-hidden /> {big.map((p) => p.name).join(', ')} {big.length === 1 ? 'is' : 'are'} too big for this printer ({L.size([plate.widthMm, plate.depthMm, plate.heightMm], 0)}). Cut {big.length === 1 ? 'it' : 'them'} into more parts.</p>}
          {ways && (
            <>
              <button type="button" className={`btn${onPlate ? ' on' : ''}`} aria-pressed={onPlate} disabled={!!busy} data-testid="lay-show" onClick={() => showOnPlate(!onPlate)}><Layers aria-hidden /> {onPlate ? 'Back to the model' : 'Show on the plate'}</button>
              <ul className="lay-list">
                {list.map((p) => (
                  <li key={p.key} data-testid="lay-part">
                    <div>
                      <strong>{p.name}</strong>
                      <small>{layWords(p.before, p.after, p.turns, p.stays)}</small>
                      {touchWords(p.used) && <small data-testid="lay-marks">{touchWords(p.used)}</small>}
                      <small>{L.size(p.size, 0)}{p.fits ? '' : ', too big'}</small>
                      {p.used.shutInMm3 > SHUT_IN_MM3 && <small className="warn">This way its hollow inside needs support that cannot be taken out.</small>}
                    </div>
                    {p.turns && <button type="button" className="btn" disabled={!!busy} aria-label={p.stays ? `Turn ${p.name}` : `Leave ${p.name} as it stands`} data-testid="lay-turn" onClick={() => setStay(p.key, !p.stays)}>{p.stays ? 'Turn it' : 'Leave it'}</button>}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="hint">An estimate: it counts the space under surfaces that lean over more than {splitterDefaults.layWay.overhangDeg}°. Your printing program makes the supports and may need more or less.</p>
        </>
      )}
    </Section>
  );
}
