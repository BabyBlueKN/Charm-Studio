/** Which filaments the colours of a model need: what is at hand, and what to buy. */
import { useEffect, useRef } from 'react';
import { Download, Palette, SwatchBook } from 'lucide-react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadCatalog, loadVendorCatalog, usePrinting } from '../printing/printing';
import { useOwned } from '../printing/ownedFilaments';
import { FINISHES, nearness, spoolFor, spoolName, toBuy, type Finish, type InkPlan } from '../printing/spools';
import { BuyList } from './BuyList';
import { PaintStart } from './PaintPanel';
import { openInventory } from '../inventory/open';
import { NumberField } from '../ui/NumberField';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Section } from '../ui/Section';
import { StuckSupport } from '../print/HoldCheck';
import { joinSupport, useHoldAsk, withoutOurs, paintedNow, saveSplit, setInks, useFoundInks, useInkPlan, useInks, useMissing, useSaid, missingWords, neededOf } from './inkChoice';
import { holdAsked, noSlicerNow, oursChosen, partNamed, useModel } from './model';
import { NOT_LOOKED, ToPrint } from '../ui/ToPrint';
import { PrinterField } from './PrintSection';
import { pieceSentence } from '../print/pieceShapes';
import { chooseOrder, useOrder, usePieceShape, useSplitPrinter, type Order } from './plates';

const D = splitterDefaults.filaments;
const FINISH_NAMES: Record<Finish, string> = { Standard: 'Basic and other plain ones', Matte: 'Matte', Silk: 'Silk' };
const percent = (v: number): string => (v < 0.01 ? 'less than 1 %' : `${Math.round(100 * v)} %`);

/** How a part is held when our support cannot only touch it: asked right above the button that was pressed. The answer goes on with saving. */
function HoldAsk({ onSave }: { onSave: () => void }) {
  const s = useModel(), keys = holdAsked(s), box = useRef<HTMLDivElement>(null);
  useEffect(() => { useHoldAsk.setState({ beside: true }); return () => useHoldAsk.setState({ beside: false }); }, []);
  useEffect(() => { if (keys) box.current?.scrollIntoView({ block: 'center' }); }, [keys]);
  if (!keys) return null;
  const names = keys.map((k) => { const p = s.now.parts.find((q) => q.key === k); return p ? partNamed(s, p) : 'a part'; });
  return <div ref={box} role="alert"><StuckSupport names={names} disabled={!!s.busy} onJoin={() => { joinSupport(keys); onSave(); }} onStudio={() => { withoutOurs(false); onSave(); }} /></div>;
}

/** All parts in one file for Bambu Studio, with these filaments. */
function ProjectSave({ catalog, plan }: { catalog: BambuCatalog; plan: readonly InkPlan[] }) {
  const { now, busy } = useModel(), missing = useMissing(plan), printer = useSplitPrinter((p) => p.id), painted = paintedNow(useInks((s) => s.painted), now.parts.length), ours = oursChosen(useModel((s) => s.lay)), noSupport = noSlicerNow(useInks((s) => s.noSupport), useModel((s) => s.lay)), said = useSaid(plan), order = useOrder((o) => o.order), shape = usePieceShape((o) => o.shape), several = painted && now.parts.length > 1, inTurn = several && order !== 'layers' && order !== 'plates';
  return (
    <>
      <h3 className="buy-head">Save for Bambu Studio <HelpMark name="What is in this file?">One file with all parts lying as Plates shows them, your filaments and {D.type} settings for a {splitterDefaults.project.nozzleMm} mm nozzle. {now.parts.length > 1 ? 'With one colour for each part, a part gets the colour it has most of, and parts of one colour lie together, one colour after another. Each change of colour on a plate still takes some time and filament: the Print tab says how much.' : 'With one colour, it gets the colour it has most of.'}</HelpMark></h3>
      <p className="hint">Bambu Studio’s support is {ours ? 'off, as ours is chosen.' : noSupport ? <>off. <button type="button" className="link-btn" data-testid="project-support-on" onClick={() => setInks({ noSupport: false })}>Turn it on</button></> : 'on.'}</p>
      <PrinterField testId="project-printer" />
      <label className="field long-choice">
        <span>Colours</span>
        <select value={painted ? 'painted' : 'plain'} data-testid="project-colours" onChange={(e) => setInks({ painted: e.target.value === 'painted' })}>
          <option value="plain">{now.parts.length > 1 ? 'One for each part' : 'One for the model'}</option>
          <option value="painted">Painted like the model</option>
        </select>
      </label>
      {painted && <p className="hint">Takes much longer and wastes filament.</p>}
      {several && (
        <>
          <label className="field long-choice">
            <span>Print order</span>
            <select value={inTurn ? 'normal' : order} data-testid="project-order" onChange={(e) => chooseOrder(e.target.value as Order)}>
              <option value="layers">All parts together</option>
              <option value="plates">One part on each plate</option>
              <option value="normal">One part after another</option>
            </select>
          </label>
          {inTurn && (
            <label className="field long-choice">
              <span>Purge piece</span>
              <select value={order} data-testid="project-purge" onChange={(e) => chooseOrder(e.target.value as Order)}>
                <option value="normal">Normal, like a prime tower</option>
                <option value="medium">Medium</option>
                <option value="small">Small, uses least filament</option>
                <option value="bare">None: colours mix in the parts</option>
              </select>
            </label>
          )}
          <p className="hint" data-testid="project-order-hint">{order === 'bare' ? 'Bambu Studio makes no prime tower then, and there is no purge piece: the first plastic after every colour change goes into the parts, so their colours mix.' : inTurn ? `Bambu Studio makes no prime tower then. So each part gets ${pieceSentence(shape)} All parts together uses the least filament.` : order === 'plates' ? 'Each part has its own prime tower, and a part that fails does not spoil the others. You start every plate yourself.' : 'All parts grow at the same time and share one prime tower. This mostly uses the least time and filament, but if one part fails, all of them do.'}</p>
        </>
      )}
      <HoldAsk onSave={() => void saveSplit(catalog, plan)} />
      <button type="button" className="btn btn-main" disabled={!!busy || !printer || missing.length > 0} data-testid="project-save" onClick={() => void saveSplit(catalog, plan)}><Download aria-hidden /> Save the project</button>
      <p className="hint" role="status" data-testid="project-said">{!printer ? 'Choose your printer first.' : missing.length ? missingWords(plan, missing) : said ?? ''}</p>
      <p className="hint" data-testid="project-unchecked">{NOT_LOOKED}</p>
      <ToPrint />
    </>
  );
}

export function FilamentSection() {
  const s = useModel(), { now, busy, health } = s, owned = useOwned((o) => o.list), { catalog, catalogError } = usePrinting();
  const { on, most, finish, left } = useInks(), found = useFoundInks(), all = useInkPlan();
  const others = owned.some((o) => o.productId.startsWith('v:'));
  useEffect(() => { if (on) void (others ? loadVendorCatalog() : loadCatalog()); }, [on, others]);
  const inks = found?.inks ?? null;
  if (health && !health.ready) return null;
  const plan = all?.filter((p) => !left.includes(p.hex)), missing = plan?.filter((p) => !p.has).length ?? 0, buy = plan ? toBuy(plan) : [];
  return (
    <Section kind="colour" icon={Palette} title="Colours and filaments" id="model-filaments" one="save" defaultOpen={false} help={helpLines('Finds the colours of the model, and tells which of your filaments fit and which ones to buy.', `Compared with the colours ${D.brand} gives for its ${D.type}. A printed piece looks a little different from the screen, and a colour may be sold out.`)}>
      {!on ? (
        <>
          <button type="button" className="btn btn-main" disabled={!!busy || !health} data-testid="inks-start" onClick={() => setInks({ on: true })}><Palette aria-hidden /> Check the colours</button>
        </>
      ) : found?.inks === null ? <p className="hint" data-testid="inks-none">This file has no colours. GLB files usually bring them along.</p> : (
        <>
          <p className={plan?.length && !missing ? 'inks-verdict good' : 'inks-verdict'} role="status" data-testid="inks-verdict">
            {found?.failed ?? catalogError ?? (!plan ? 'Looking at the colours…' : !owned.length ? `The model has ${plan.length} ${plan.length === 1 ? 'colour' : 'colours'}. Add your filaments to see which you have.` : plan.length > 0 && !missing ? `You have a filament for ${plan.length === 1 ? 'its one colour' : `all ${plan.length} colours`}.` : !plan.length ? 'No colour is needed.' : plan.length === 1 ? 'Its one colour is missing.' : `${missing} of ${plan.length} colours ${missing === 1 ? 'is' : 'are'} missing.`)}
          </p>
          <button type="button" className="btn btn-main" data-testid="spools-open" onClick={openInventory}><SwatchBook aria-hidden /> My filaments ({owned.length})</button>
          {all && inks && (
            <ul className="inks" data-testid="inks">
              {all.map((p, i) => {
                const ink = inks[i]!, at = now.parts.filter((q) => (ink.parts[q.key] ?? 0) >= 0.005), best = spoolFor(p), out = left.includes(p.hex);
                return (
                  <li key={p.hex} className={out ? 'left-out' : undefined} data-testid="ink">
                    <span className="ink-pair" aria-hidden><i style={{ background: p.hex.slice(0, 7) }} /><i style={{ background: best?.spool.hex ?? 'transparent' }} /></span>
                    <span className="ink-says">
                      {out ? <b>Not needed</b> : best ? <><b>{p.has ? 'You have' : 'Missing'}</b> {p.has ? spoolName(best.spool) : `${p.chosen ? 'Chosen' : 'Nearest to buy'}: ${spoolName(best.spool)}`}</> : p.open || p.gone ? <><b>Choose a filament</b> for Colour {i + 1}{p.gone ? `. Not in the list any more: ${p.gone}` : ''}</> : <b>Missing</b>}
                      <small>{best && !out ? `${nearness(best.distance)}, ` : ''}{percent(ink.share)} of the surface{now.parts.length > 1 && at.length ? `, on ${at.length > 3 ? `${at.length} parts` : at.map((q) => partNamed(s, q)).join(', ')}` : ''}</small>
                      {!out && !p.has && p.buy.slice(1).map((m) => <small key={spoolName(m.spool)}>or {spoolName(m.spool)}, {nearness(m.distance)}</small>)}
                    </span>
                    <input type="checkbox" checked={!out} aria-label={`Colour ${i + 1} is needed`} title="Turn it off when you do not need this colour" data-testid="ink-on" onChange={() => setInks({ left: out ? left.filter((h) => h !== p.hex) : [...left, p.hex] })} />
                  </li>
                );
              })}
            </ul>
          )}
          <label className="field">
            <span>Kind of filament</span>
            <select value={finish ?? ''} data-testid="inks-finish" onChange={(e) => setInks({ finish: (e.target.value || null) as Finish | null })}>
              <option value="">Any</option>
              {FINISHES.map((f) => <option key={f} value={f}>{FINISH_NAMES[f]}</option>)}
            </select>
          </label>
          <NumberField label="Colours at most" unit="" integer value={most} min={D.mostRange[0]} max={D.mostRange[1]} step={1} testId="inks-most" onCommit={(most) => setInks({ most })} />
          <BuyList buy={buy} />
          <PaintStart />
          {catalog && all && neededOf(all, left).length > 0 && <ProjectSave catalog={catalog} plan={all} />}
        </>
      )}
    </Section>
  );
}
