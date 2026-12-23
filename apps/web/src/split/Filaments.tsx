/** Which filaments the colours of a model need: what is at hand, and what to buy. And the page with the spools the user owns. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Copy, Download, Palette, SwatchBook, Trash2 } from 'lucide-react';
import { colourByCode, filamentById, findSpool, slotFor, type BambuCatalog } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { loadCatalog, loadVendorCatalog, usePrinting } from '../printing/printing';
import { changeOwned, useOwned, withRolls } from '../printing/ownedFilaments';
import { FINISHES, nearness, planInks, spoolName, spoolsToPrint, toBuy, type Finish, type InkPlan } from '../printing/spools';
import { toast } from '../state/app';
import { closePages, openPage } from '../state/pages';
import { dialogFocus } from '../ui/dialogFocus';
import { FilamentPicker } from '../ui/FilamentPicker';
import { MyFilamentTools, Rolls } from '../ui/MyFilaments';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { inksOfModel, partNamed, saveProject, useModel } from './model';
import { PrinterField } from './PrintSection';
import { chooseOrder, useOrder, useSplitPrinter, type Order } from './plates';
import { noteFilaments } from './sheetFilaments';
import type { Ink } from './worker';

const D = splitterDefaults.filaments;
const FINISH_NAMES: Record<Finish, string> = { Standard: 'Basic and other plain ones', Matte: 'Matte', Silk: 'Silk' };
const percent = (v: number): string => (v < 0.01 ? 'less than 1 %' : `${Math.round(100 * v)} %`);

/** All parts in one file for Bambu Studio, with these filaments. */
function ProjectSave({ catalog, plan, left, most, inks, of: inksOf }: { catalog: BambuCatalog; plan: readonly InkPlan[]; left: readonly string[]; most: number; inks: readonly Ink[]; of: object }) {
  const { now, busy } = useModel(), printer = useSplitPrinter((p) => p.id), [chosen, setChosen] = useState<boolean | null>(null), painted = chosen ?? now.parts.length === 1, order = useOrder((o) => o.order), several = painted && now.parts.length > 1, inTurn = several && order !== 'layers' && order !== 'plates';
  const { spools, to } = useMemo(() => spoolsToPrint(plan, left), [plan, left]);
  useEffect(() => noteFilaments({ of: inksOf, inks, spools, to, painted }), [inksOf, inks, spools, to, painted]); // the assembly sheet tells them too
  /** What was said about the last file, as long as nothing changed. */
  const [said, setSaid] = useState<{ of: unknown[]; text: string } | null>(null), of = [now, printer, painted, plan, left, order], still = said?.of.every((v, i) => v === of[i]);
  const save = async (): Promise<void> => {
    const filaments = spools.map((s) => {
      const product = filamentById(catalog, s.productId)!;
      return slotFor(product, (s.code && colourByCode(product, s.code)) || product.colours.find((c) => c.name === s.colour) || null);
    });
    const text = await saveProject({ catalog, printerId: printer!, filaments, most, to, painted, purgeMm3: inTurn ? splitterDefaults.purge.sizes[order] : undefined, alone: several && order === 'plates' });
    if (text) setSaid({ of, text });
  };
  return (
    <>
      <h3 className="buy-head">Save for Bambu Studio</h3>
      <p className="hint">One file with all parts on plates, your filaments and {D.type} settings for a {splitterDefaults.project.nozzleMm} mm nozzle, with supports turned on.</p>
      <PrinterField testId="project-printer" />
      <label className="field long-choice">
        <span>Colours</span>
        <select value={painted ? 'painted' : 'plain'} data-testid="project-colours" onChange={(e) => setChosen(e.target.value === 'painted')}>
          <option value="plain">{now.parts.length > 1 ? 'One for each part' : 'One for the model'}</option>
          <option value="painted">Painted like the model</option>
        </select>
      </label>
      <p className="hint">{painted ? 'Changing filament within a part takes much longer and wastes filament.' : `${now.parts.length > 1 ? 'Each part gets' : 'It gets'} the colour it has most of. ${now.parts.length > 1 ? 'Parts of one colour lie on the same plate, so nothing is wasted on changing filament.' : ''}`}</p>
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
              </select>
            </label>
          )}
          <p className="hint" data-testid="project-order-hint">{inTurn ? 'Bambu Studio makes no prime tower then. So each part gets a block next to it that takes the first plastic after every colour change. Throw the block away afterwards. All parts together uses the least filament.' : order === 'plates' ? 'Each part has its own prime tower, and a part that fails does not spoil the others. You start every plate yourself.' : 'All parts grow at the same time and share one prime tower. This changes filament the fewest times, but if one part fails, all of them do.'}</p>
        </>
      )}
      <button type="button" className="btn btn-main" disabled={!!busy || !printer} data-testid="project-save" onClick={() => void save()}><Download aria-hidden /> Save the project</button>
      <p className="hint" role="status" data-testid="project-said">{!printer ? 'Choose your printer first.' : still ? said!.text : ''}</p>
    </>
  );
}

export function FilamentSection() {
  const s = useModel(), { now, busy, health } = s, owned = useOwned((o) => o.list), { catalog, catalogError } = usePrinting();
  const [on, setOn] = useState(false), [most, setMost] = useState<number>(D.most), [finish, setFinish] = useState<Finish | null>(null);
  const [found, setFound] = useState<{ of: typeof now; most: number; inks: Ink[] | null; failed?: string } | null>(null);
  useEffect(() => {
    if (!on || busy || (found?.of === now && found.most === most)) return;
    let gone = false;
    inksOfModel(most).then((inks) => { if (!gone) setFound({ of: now, most, inks }); }, (e: unknown) => { if (!gone) setFound({ of: now, most, inks: [], failed: e instanceof Error ? e.message : String(e) }); });
    return () => { gone = true; };
  }, [on, busy, now, most, found]);
  /** Colours the user does not need, such as thin painted lines. */
  const [left, setLeft] = useState<readonly string[]>([]);
  const others = owned.some((o) => o.productId.startsWith('v:'));
  useEffect(() => { if (on) void (others ? loadVendorCatalog() : loadCatalog()); }, [on, others]);
  const inks = found?.inks ?? null, all = useMemo(() => (inks && catalog ? planInks(inks.map((i) => i.hex), owned, catalog, finish) : null), [inks, catalog, owned, finish]);
  if (health && !health.ready) return null;
  const plan = all?.filter((p) => !left.includes(p.hex)), missing = plan?.filter((p) => !p.has).length ?? 0, buy = plan ? toBuy(plan) : [];
  const copy = (): void => void navigator.clipboard.writeText(buy.map(spoolName).join('\n')).then(() => toast('Copied the buying list.', 'info'), () => toast('Copying did not work. Select the list and press Ctrl+C.', 'warning'));
  return (
    <Section kind="colour" icon={Palette} title="Colours and filaments" id="model-filaments">
      {!on ? (
        <>
          <p className="hint">Finds the colours of the model, and tells which of your filaments fit and which ones to buy.</p>
          <button type="button" className="btn btn-main" disabled={!!busy || !health} data-testid="inks-start" onClick={() => setOn(true)}><Palette aria-hidden /> Check the colours</button>
        </>
      ) : found?.inks === null ? <p className="hint" data-testid="inks-none">This file has no colours. GLB files usually bring them along.</p> : (
        <>
          <p className={plan?.length && !missing ? 'inks-verdict good' : 'inks-verdict'} role="status" data-testid="inks-verdict">
            {found?.failed ?? catalogError ?? (!plan ? 'Looking at the colours…' : !owned.length ? `The model has ${plan.length} ${plan.length === 1 ? 'colour' : 'colours'}. Add your filaments to see which you have.` : plan.length > 0 && !missing ? `You have a filament for ${plan.length === 1 ? 'its one colour' : `all ${plan.length} colours`}.` : !plan.length ? 'No colour is needed.' : plan.length === 1 ? 'Its one colour is missing.' : `${missing} of ${plan.length} colours ${missing === 1 ? 'is' : 'are'} missing.`)}
          </p>
          <button type="button" className="btn btn-main" data-testid="spools-open" onClick={() => openPage('spools')}><SwatchBook aria-hidden /> My filaments ({owned.length})</button>
          {all && inks && (
            <ul className="inks" data-testid="inks">
              {all.map((p, i) => {
                const ink = inks[i]!, at = now.parts.filter((q) => (ink.parts[q.key] ?? 0) >= 0.005), best = p.has ? p.own! : p.buy[0], out = left.includes(p.hex);
                return (
                  <li key={p.hex} className={out ? 'left-out' : undefined} data-testid="ink">
                    <span className="ink-pair" aria-hidden><i style={{ background: p.hex }} /><i style={{ background: best?.spool.hex ?? 'transparent' }} /></span>
                    <span className="ink-says">
                      {out ? <b>Not needed</b> : best ? <><b>{p.has ? 'You have' : 'Missing'}</b> {p.has ? spoolName(best.spool) : `Nearest to buy: ${spoolName(best.spool)}`}</> : <b>Missing</b>}
                      <small>{best && !out ? `${nearness(best.distance)}, ` : ''}{percent(ink.share)} of the surface{now.parts.length > 1 && at.length ? `, on ${at.length > 3 ? `${at.length} parts` : at.map((q) => partNamed(s, q)).join(', ')}` : ''}</small>
                      {!out && !p.has && p.buy.slice(1).map((m) => <small key={spoolName(m.spool)}>or {spoolName(m.spool)}, {nearness(m.distance)}</small>)}
                    </span>
                    <input type="checkbox" checked={!out} aria-label={`Colour ${i + 1} is needed`} title="Turn it off when you do not need this colour" data-testid="ink-on" onChange={() => setLeft(out ? left.filter((h) => h !== p.hex) : [...left, p.hex])} />
                  </li>
                );
              })}
            </ul>
          )}
          <label className="field">
            <span>Kind of filament</span>
            <select value={finish ?? ''} data-testid="inks-finish" onChange={(e) => setFinish((e.target.value || null) as Finish | null)}>
              <option value="">Any</option>
              {FINISHES.map((f) => <option key={f} value={f}>{FINISH_NAMES[f]}</option>)}
            </select>
          </label>
          <NumberField label="Colours at most" unit="" integer value={most} min={D.mostRange[0]} max={D.mostRange[1]} step={1} testId="inks-most" onCommit={setMost} />
          {buy.length > 0 && (
            <>
              <h3 className="buy-head">To buy</h3>
              <ul className="buy-list" data-testid="buy-list">{buy.map((b) => <li key={spoolName(b)}>{spoolName(b)}</li>)}</ul>
              <button type="button" className="btn" data-testid="buy-copy" onClick={copy}><Copy aria-hidden /> Copy the list</button>
            </>
          )}
          {catalog && all && all.length > left.length && <ProjectSave catalog={catalog} plan={all} left={left} most={most} inks={inks!} of={found!.of} />}
          <p className="hint">Compared with the colours {D.brand} gives for its {D.type}. A printed piece looks a little different from the screen, and a colour may be sold out.</p>
        </>
      )}
    </Section>
  );
}

/** The spools the user owns. */
export function SpoolsPage() {
  const open = usePrinting((s) => s.spoolsOpen), cat = usePrinting((s) => s.catalog), error = usePrinting((s) => s.catalogError), owned = useOwned((o) => o.list);
  const others = owned.some((o) => o.productId.startsWith('v:'));
  useEffect(() => { if (open && others) void loadVendorCatalog(); }, [open, others]);
  useEffect(() => {
    if (!open) return;
    void loadCatalog();
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') closePages(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open]);
  if (!open) return null;
  const kept = (ok: boolean): true => {
    if (!ok) toast('This browser does not keep the list. It lasts until you close the page.', 'warning');
    return true;
  };
  const set = (o: { productId: string; colour: string }, rolls: number): true => kept(changeOwned((l) => withRolls(l, o.productId, o.colour, rolls)));
  return (
    <div className="modal-backdrop page">
      <div ref={dialogFocus} tabIndex={-1} aria-modal="false" className="modal modal-wide" role="dialog" aria-label="My filaments" data-testid="spools-page" onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}>
        <div className="modal-head">
          <button type="button" className="btn" data-testid="spools-back" onClick={closePages}><ArrowLeft aria-hidden /> Back</button>
          <h2>My filaments</h2>
        </div>
        {error && <p className="hint">The list of filaments did not load. Reload the page to try again.</p>}
        {cat && (
          <div className="printing-grid">
            <fieldset className="section">
              <legend>What I have</legend>
              {!owned.length && <p className="hint">Nothing yet. Find your filament beside this list and click its colour.</p>}
              <ul className="spools" data-testid="spools">
                {owned.map((o) => {
                  const s = findSpool(cat.filaments, o.productId, o.colour), name = s ? spoolName(s) : o.colour;
                  return (
                    <li key={`${o.productId} ${o.colour}`} data-testid="spool">
                      <span className="swatch" style={{ background: s?.hex ?? 'transparent' }} />
                      <span>{name}{!s && <small>Loading it, or no longer in the list</small>}</span>
                      <label className="filament-rolls">Rolls <Rolls rolls={o.rolls} set={(n) => set(o, n)} label={`Rolls of ${name}`} /></label>
                      <button type="button" className="icon-btn" aria-label={`Remove ${name}`} title="Remove" onClick={() => set(o, 0)}><Trash2 size={16} /></button>
                    </li>
                  );
                })}
              </ul>
              <MyFilamentTools />
              <p className="hint">Kept in this browser on this computer.</p>
            </fieldset>
            <FilamentPicker cat={cat} own to="your filaments" onAdd={(slot) => (slot.productId && slot.colourName !== 'Unspecified' ? set({ productId: slot.productId, colour: slot.colourName }, owned.find((o) => o.productId === slot.productId && o.colour === slot.colourName)?.rolls ?? 1) : (toast('Choose a colour.', 'warning'), false))} />
          </div>
        )}
      </div>
    </div>
  );
}
