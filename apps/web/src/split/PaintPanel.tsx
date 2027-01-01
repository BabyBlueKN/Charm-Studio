/** "Paint with filaments", beside the model before and after a split: which filament each colour gets, by itself or by hand, and what is missing. */
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArrowRight, Brush, ChevronDown, CircleCheck, Palette, PaintBucket, Puzzle, RotateCcw, SwatchBook, TriangleAlert, Undo2 } from 'lucide-react';
import { splitterDefaults } from '@charm-studio/defaults';
import { printerById, type Spool, type SpoolMatch } from '@charm-studio/catalog';
import { slotsOf } from '@charm-studio/bambu3mf/load';
import type { PartsView } from '@charm-studio/render';
import { openInventory } from '../inventory/open';
import { NeedLine, NeedsOf, useNeeds } from '../inventory/NeedLine';
import { spoolOfSlot } from '../inventory/known';
import { usePaintCost } from '../print/usePaintCost';
import { shortSpool } from '../print/words';
import { useOwned } from '../printing/ownedFilaments';
import { usePrinting } from '../printing/printing';
import { likeness, nextToJoin, sameSpool, spoolFor, spoolsToPrint, toBuy, type InkPlan, type OwnedSpool } from '../printing/spools';
import { FilamentChoice } from '../ui/FilamentChoice';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';
import { BuyList } from './BuyList';
import { GrooveColors } from './GrooveColors';
import { SIDE_STEPS, useSide } from './side';
import { canPaint, closePaint, finishPaint, openPaint, paintNow, setHand, useByHand, type HandTool } from './byHand';
import { hasHand, isHandInk, startAgain, type FilamentCoat } from './handPaint';
import { joinInks, joinedNow, paintedNow, setInks, splitSubject, undoJoin, useFoundInks, useInkPlan, useInks, usePaintWay } from './inkChoice';
import { partNamed, setPaint, useModel } from './model';
import { splitWayFor, useSplitPrinter, useSplitWay } from './plates';
import { Either } from './ToolFrame';
import type { Ink } from './worker';
import { Tap } from '../ui/Tap';

let back = false;
/** The way in, in Prepare and in Print; the keyboard comes back to it. */
export function PaintStart() {
  const can = useModel(canPaint), busy = useModel((s) => !!s.busy), panel = useInks((i) => i.panel), button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!panel && back && button.current?.offsetParent) { back = false; if (!document.activeElement || document.activeElement === document.body) button.current.focus(); } }, [panel]);
  if (!can) return null;
  return <div className="simple-line"><button type="button" className="btn btn-main" ref={button} disabled={busy} data-testid="paint-start" onClick={() => { back = true; openPaint(); }}><SwatchBook aria-hidden /> Paint with filaments</button><HelpMark what="Paint with filaments">Finds a real filament for every color, shows the model as it will be printed, and says what you would have to buy. The shape stays as it is.</HelpMark></div>;
}

const idOf = (s: OwnedSpool): string => `${s.productId}\n${s.colour}`;
const coatOf = (s: Spool): FilamentCoat => ({ productId: s.productId, colour: s.colour, hex: s.hex });
const percent = (v: number): string => (v < 0.01 ? 'under 1 %' : `${Math.round(100 * v)} %`);

/** A filament to choose: its colour, its name, and how it looks beside the colour of the model. */
function Offer({ hex, match, note, onPick }: { hex: string; match: SpoolMatch; note?: string | undefined; onPick: (s: Spool) => void }) {
  const { spool } = match, how = `${likeness(hex, match)}${note ? `, ${note}` : ''}`;
  return <li><button type="button" className="paint-offer" data-testid="paint-offer" onClick={() => onPick(spool)}><i style={{ background: spool.hex }} aria-hidden /><span><b>{spool.vendor === splitterDefaults.filaments.brand ? shortSpool(spool.product, spool.colour) : `${spool.product}, ${spool.colour}`}</b><small>{how}</small></span></button></li>;
}

function Row({ p, ink, index, open, onOpen, where }: { p: InkPlan; ink: Ink; index: number; open: boolean; onOpen: () => void; where: string | null }) {
  const [every, setEvery] = useState(false), left = useInks((i) => i.left), chosen = useInks((i) => i.chosen), way = usePaintWay(), owned = useOwned((o) => o.list), out = left.includes(p.hex), best = spoolFor(p), hex = p.hex.slice(0, 7), byHand = isHandInk(p.hex), mine = way?.from === 'mine';
  useEffect(() => { if (!open) setEvery(false); }, [open]);
  const give = (s: OwnedSpool): void => { setInks({ chosen: { ...chosen, [p.hex]: { productId: s.productId, colour: s.colour } }, left: left.filter((h) => h !== p.hex) }); onOpen(); };
  const has = new Set(owned.map(idOf)), offers = new Map<string, { match: SpoolMatch; note?: string | undefined }>(), offer = (m: SpoolMatch | null | undefined, note?: string): void => { if (m && (!best || idOf(m.spool) !== idOf(best.spool)) && !offers.has(idOf(m.spool))) offers.set(idOf(m.spool), { match: m, note: note ?? (has.has(idOf(m.spool)) ? (mine ? undefined : 'you have it') : mine ? 'to buy' : undefined) }); };
  offer(p.closer, 'another brand, much closer');
  if (!p.has) offer(p.own, 'nearest you have');
  (p.others ?? []).forEach((m) => offer(m));
  p.buy.forEach((m) => offer(m));
  const says = out ? 'Left out, takes the nearest of the others' : p.gone ? `Not in the list any more: ${p.gone}` : p.open ? 'Not chosen yet' : !best ? 'No filament found' : byHand && !chosen[p.hex] ? 'Painted by hand' : likeness(hex, best);
  return (
    <li className={out ? 'left-out' : undefined} data-testid="paint-row">
      <button type="button" className="paint-row" aria-expanded={open} data-testid="paint-row-open" onClick={onOpen}>
        <span className="ink-pair" aria-hidden><i style={{ background: hex }} /><i style={{ background: best && !out ? best.spool.hex : 'transparent' }} /></span>
        <span className="paint-says">
          <b>{best && !out ? shortSpool(best.spool.product, best.spool.colour) : !out && (p.open || p.gone) ? `Choose a filament for Color ${index + 1}` : `Color ${index + 1}`}</b>
          <small>{says}, {percent(ink.share)}{where ? `, ${where}` : ''}</small>
          {!out && mine && best && !p.has && <strong className="paint-not" data-testid="paint-not-mine"><span>Not in your filaments</span>{p.own && <>{' '}<small>Nearest: {p.own.spool.colour}</small></>}</strong>}
          {!out && !mine && best?.spool && has.has(idOf(best.spool)) && <small className="paint-have">You have it</small>}
        </span>
        {p.chosen && !byHand && <small className="paint-chosen">Chosen</small>}
        <ChevronDown aria-hidden />
      </button>
      {!out && best && <NeedLine now={{ productId: best.spool.productId, colour: best.spool.colour, hex: best.spool.hex }} onPick={(s) => setInks({ chosen: { ...chosen, [p.hex]: { productId: s.productId, colour: s.colour } } })} />}
      {open && (
        <div className="paint-more" data-testid="paint-more">
          {offers.size > 0 && <ul className="paint-offers" aria-label="Other filaments for it">{[...offers.values()].map((o) => <Offer key={idOf(o.match.spool)} hex={hex} {...o} onPick={give} />)}</ul>}
          <div className="paint-acts">
            <button type="button" className="btn" aria-expanded={every} data-testid="paint-other" onClick={() => setEvery(!every)}>Another filament</button>
            {chosen[p.hex] && <button type="button" className="btn" data-testid="paint-auto" onClick={() => { const { [p.hex]: _, ...rest } = chosen; setInks({ chosen: rest }); onOpen(); }}><RotateCcw aria-hidden /> {byHand ? 'As painted' : 'Match again'}</button>}
          </div>
          {!byHand && <label className="check"><input type="checkbox" checked={out} data-testid="paint-leave" onChange={(e) => setInks({ left: e.target.checked ? [...left, p.hex] : left.filter((h) => h !== p.hex) })} /> Leave this color out</label>}
          {every && <FilamentChoice ids={[]} other={{ now: best ? { productId: best.spool.productId, colourName: best.spool.colour } : null, pick: (f, c) => give({ productId: f.id, colour: c.name }) }} />}
        </div>
      )}
    </li>
  );
}

const TOOLS: readonly { value: HandTool; name: string; title: string; icon: ReactNode; says: string }[] = [
  { value: 'part', name: 'Part', title: 'One color for a whole part', icon: <Puzzle aria-hidden />, says: 'Click a part to give it one color.' },
  { value: 'area', name: 'Area', title: 'An area that has one color', icon: <PaintBucket aria-hidden />, says: 'Click an area of one color.' },
  { value: 'brush', name: 'Brush', title: 'Brush over the model', icon: <Brush aria-hidden />, says: 'Brush over the model.' },
  { value: 'stripe', name: 'Stripe', title: 'A stripe or patch up to its grooves', icon: <Palette aria-hidden />, says: 'Click a stripe or a patch between grooves.' },
];
function ByHand({ spools }: { spools: readonly Spool[] }) {
  const h = useByHand(), s = useModel(), [every, setEvery] = useState(false), parts = s.now.parts, picked = parts.length > 1 ? parts.find((p) => p.key === s.selected) : parts[0], { brushRangeMm: [min, max], brushStepMm } = splitterDefaults.filaments.paint, { depthsMm, usual } = splitterDefaults.fill;
  const own = h.spool && !spools.some((x) => idOf(x) === idOf(h.spool!)) ? h.spool : null, cat = usePrinting((p) => p.catalog), named = own && cat?.filaments.find((f) => f.id === own.productId)?.name;
  const chips = [...spools.map((x) => ({ spool: coatOf(x), name: shortSpool(x.product, x.colour) })), ...(own ? [{ spool: own, name: shortSpool(named ?? '', own.colour) }] : [])];
  const start = (tool: HandTool): void => { const first = chips[0]; setHand({ tool: h.tool === tool ? null : tool, ...(!h.spool && !h.own && first && { spool: first.spool }) }); };
  const tool = TOOLS.find((t) => t.value === h.tool);
  return (
    <div className="paint-hand" role="group" aria-label="Paint by hand">
      <div className="place-line"><h3 className="buy-head">Paint by hand <HelpMark name="How do I paint by hand?">{helpLines('Choose what to paint, a filament, and click the model. What a click takes lights up.', 'Each click is one step to undo. Matching by itself never changes what you painted.', 'By keyboard: turn the model with the arrow keys until the place is in the middle, and press Enter.', 'Edges follow the small triangles of the model, so on a coarse model they are a little jagged.')}</HelpMark></h3>
        {h.tool && <button type="button" className="btn" data-testid="hand-stop" onClick={() => setHand({ tool: null })}>Stop</button>}</div>
      <div className="tool-either" role="group" aria-label="What to paint">{TOOLS.map((t) => <button key={t.value} type="button" aria-pressed={h.tool === t.value} className={h.tool === t.value ? 'on' : ''} title={t.title} data-testid={`hand-${t.value}`} onClick={() => start(t.value)}>{t.icon}{t.name}</button>)}</div>
      {tool && (
        <>
          <div className="paint-chips" role="group" aria-label="Filament to paint with">
            {chips.map((c) => { const on = !h.own && !!h.spool && idOf(h.spool) === idOf(c.spool); return <button key={idOf(c.spool)} type="button" className={on ? 'touch-colour on' : 'touch-colour'} aria-pressed={on} title={c.name} aria-label={c.name} data-testid="hand-chip" onClick={() => setHand({ spool: c.spool })}><i style={{ background: c.spool.hex }} /></button>; })}
            <button type="button" className={h.own ? 'btn on' : 'btn'} aria-pressed={h.own} title="Take off what was painted here" data-testid="hand-own" onClick={() => setHand({ own: !h.own })}>Its own</button>
            <button type="button" className="btn" aria-expanded={every} data-testid="hand-other" onClick={() => setEvery(!every)}>Another…</button>
          </div>
          {every && <FilamentChoice ids={[]} other={{ now: h.spool ? { productId: h.spool.productId, colourName: h.spool.colour } : null, pick: (f, c) => { setHand({ spool: { productId: f.id, colour: c.name, hex: (c.hex[0] ?? '#808080').slice(0, 7).toLowerCase() } }); setEvery(false); } }} />}
          {h.tool === 'brush' && <NumberField label="Brush size" value={h.brushMm} min={min} max={max} step={brushStepMm} slider={[min, max]} testId="hand-size" onSlide={(brushMm) => setHand({ brushMm })} onCommit={(brushMm) => setHand({ brushMm })} />}
          {h.tool === 'brush' && <label className="check"><input type="checkbox" checked={h.stays} data-testid="hand-stays" onChange={(e) => setHand({ stays: e.target.checked })} /> Stay inside the lines</label>}
          {h.tool === 'stripe' && <label className="touch-area"><span>Area</span><small aria-hidden>Smaller</small><input type="range" className="cut-slider" min={0} max={depthsMm.length - 1} step={1} value={h.size} aria-label="How large the area is" aria-valuetext={h.size === usual ? 'As usual' : h.size < usual ? 'Smaller' : `Larger, ${h.size - usual}`} data-testid="hand-area-size" onChange={(e) => setHand({ size: Number(e.target.value) })} /><small aria-hidden>Larger</small></label>}
          {h.tool === 'stripe' && <label className="check"><input type="checkbox" checked={h.turns} data-testid="hand-turns" onChange={(e) => setHand({ turns: e.target.checked })} /> Every second stripe of the ring too</label>}
          {h.tool === 'part' && picked && <button type="button" className="btn btn-main" disabled={h.waiting > 0} data-testid="hand-whole" onClick={() => paintNow([picked.key], { tool: 'part' })}><Puzzle aria-hidden /> One color for {parts.length > 1 ? partNamed(s, picked) : 'the whole model'}</button>}
          <p className="hint" role="status" data-testid="hand-says"><Tap>{h.problem ?? (h.waiting ? 'Painting…' : tool.says)}</Tap></p>
        </>
      )}
    </div>
  );
}

/** Without its picture a model is gray, and only a note that goes away says why. */
const LOST = 'The colors of this model are missing. Open it again together with its picture files.';
export function PaintPanel() {
  const s = useModel(), { now, busy, paint } = s, found = useFoundInks(), fresh = useInkPlan(), way = usePaintWay()!, { left, painted: chosenLook } = useInks(), owned = useOwned((o) => o.list), { catalog, catalogError, vendors } = usePrinting(), printer = useSplitPrinter((p) => p.id), h = useByHand(), joined = useInks(joinedNow), title = useRef<HTMLDivElement>(null);
  // The last list stays in sight while another one is made.
  const [kept, setKept] = useState<{ plan: InkPlan[]; inks: readonly Ink[] } | null>(null), [open, setOpen] = useState<string | null>(null), many = now.parts.length, painted = paintedNow(chosenLook, many);
  useEffect(() => { if (fresh && found?.inks?.length && fresh.length === found.inks.length) setKept({ plan: fresh, inks: found.inks }); else if (found?.of === now && found.inks === null) setKept(null); }, [fresh, found, now]);
  useEffect(() => { if (!document.activeElement || document.activeElement === document.body) title.current?.focus(); }, []);
  const { nozzleMm } = splitWayFor(catalog, printer, useSplitWay()), tooFine = paint.on ? h.fine.filter((mm) => mm < nozzleMm).length : 0;
  const cost = usePaintCost(catalog, fresh, !!paint.on && !!printer && !h.tool && !h.waiting), needs = useNeeds(cost, splitSubject(s.id));
  const plan = kept?.plan ?? null, inks = kept?.inks ?? [], print = useMemo(() => (plan ? spoolsToPrint(plan, left) : null), [plan, left]), on = plan?.filter((p) => !left.includes(p.hex)) ?? [], buy = toBuy(on), count = h.used ?? print?.spools.length ?? 0, slots = slotsOf(catalog && printer ? printerById(catalog, printer) : null).length;
  const same = plan ? sameSpool(plan, left).flatMap((all) => { const l = all.filter((i) => !isHandInk(plan[i]!.hex) && !left.includes(plan[i]!.hex)); const p = plan[l[0] ?? -1], b = p && spoolFor(p); return b && l.length > 1 ? [`${l.length} colors print in ${shortSpool(b.spool.product, b.spool.colour)}`] : []; }) : [];
  const join = plan && print && print.spools.length > 1 ? nextToJoin(plan, left, inks.map((i) => i.share)) : null;
  const grams = (b: Spool): number | null => { const all = needs?.uses.filter((u) => { const k = spoolOfSlot(catalog, u.of); return k && idOf(k) === idOf(b); }) ?? []; return all.length ? all.reduce((n, u) => n + u.grams, 0) : null; };
  const change = (next: Partial<typeof way>): void => setPaint({ ...paint, way: { ...way, ...next } });
  const missing = way.from === 'mine' ? on.filter((p) => !p.has).length : 0, failed = found?.failed !== undefined, waiting = failed ? `The colors could not be read. ${found!.failed}`.trim() : !plan ? (catalogError ?? (found?.inks === null ? LOST : found?.inks && !found.inks.length ? 'This file has no colors.' : null) ?? (vendors === 'loading' ? 'Loading the filaments…' : 'Looking at the colors…')) : null;
  // A file without colors that nobody painted yet: the areas can still be found.
  const bare = !s.info?.coloured && !hasHand(paint);
  const where = (ink: Ink): string | null => { if (many < 2) return null; const at = now.parts.filter((q) => (ink.parts[q.key] ?? 0) >= 0.005); return at.length === 1 ? partNamed(s, at[0]!) : at.length ? `${at.length} parts` : null; };
  // Strokes go onto the model with the filaments as they were when they were made: what is chosen here waits for them.
  const waits = h.waiting > 0 || h.ending;
  // Beside “Next: Join” a plain “Done” did not say where it leads.
  const step = useSide((p) => p.step), backTo = step === 'paint' ? 'Done' : `Back to ${SIDE_STEPS.find((p) => p.id === step)!.name}`;
  const done = (): void => { back = true; if (waiting) closePaint(); else void finishPaint(); };
  return (
    <div className="paint-panel" ref={title} tabIndex={-1} role="region" aria-label="Paint with filaments" data-testid="paint-panel">
      <Section kind="colour" icon={SwatchBook} title="Paint with filaments" id="model-paint" force help={helpLines('Every color of the model gets the filament that looks most like it. Click a row for others.', 'Colors on a screen differ a little from plastic, and a color may be sold out.', 'Painting never changes the shape. It stays with your design, also when you split the model later.')}>
        <fieldset className="paint-waits" disabled={waits}>
        <Either label="Which filaments" value={way.from} testId="paint-from" onChoose={(from) => change({ from })} of={[{ value: 'all', name: 'All filaments' }, { value: 'mine', name: 'My filaments' }]} />
        <div className="paint-ways">
          <label className="check"><input type="checkbox" checked={way.bambu} data-testid="paint-bambu" onChange={(e) => change({ bambu: e.target.checked })} /> Prefer Bambu</label>
          {way.from === 'mine' && <label className="check"><input type="checkbox" checked={way.auto} data-testid="paint-match" onChange={(e) => change({ auto: e.target.checked })} /> Match automatically</label>}
        </div>
        </fieldset>
        {way.from === 'mine' && !owned.length && <div className="simple-line"><p className="hint" data-testid="paint-none">No filaments on your list yet.</p><button type="button" className="btn" onClick={openInventory}>Add filaments</button></div>}
        {vendors === 'failed' && <p className="hint">The other brands did not load, so only Bambu is shown. Reload the page to try again.</p>}
        {s.info?.pictureMissing && !waiting && <p className="hint" data-testid="paint-lost">{LOST}</p>}
        {bare ? <GrooveColors first /> : waiting ? <p className="hint" role="status" data-testid="paint-waiting">{waiting} {failed && <button type="button" className="link-btn" data-testid="paint-try" onClick={() => useInks.setState({ found: null })}>Try again</button>}</p> : (
          <>
            <fieldset className="paint-waits" disabled={waits}>
            {paint.on ? <p className="paint-is" data-testid="paint-is"><CircleCheck aria-hidden className="check-ok" /> Painted with these filaments</p>
              : <button type="button" className="btn btn-primary btn-main" disabled={!!busy || !on.length} data-testid="paint-go" onClick={() => setPaint({ ...paint, way, on: true })}><PaintBucket aria-hidden /> Paint with these filaments</button>}
            {many > 1 && <Either label="Colors on each part" value={painted ? 'painted' : 'plain'} testId="paint-parts" onChoose={(v) => setInks({ painted: v === 'painted' })} of={[{ value: 'plain', name: 'One for each part' }, { value: 'painted', name: 'Like the model' }]} />}
            <NeedsOf of={needs}>
              <ul className="paint-rows" aria-label="Colors of the model and their filaments" data-testid="paint-rows">
                {plan!.map((p, i) => <Row key={p.hex} p={p} ink={inks[i]!} index={i} where={where(inks[i]!)} open={open === p.hex} onOpen={() => setOpen(open === p.hex ? null : p.hex)} />)}
              </ul>
            </NeedsOf>
            {same.length > 0 && <p className="hint" data-testid="paint-same">{same.join(', ')}. The difference between them is gone in print.</p>}
            <div className="place-line" data-testid="paint-count">
              {h.making || waits ? <span className="paint-count" role="status" data-testid="paint-making"><span className="spinner" aria-hidden /> Painting…</span> : <span className={count > slots ? 'paint-count over' : 'paint-count'}>{count > slots && <TriangleAlert aria-hidden />}{count} {count === 1 ? 'filament' : 'filaments'}{count > slots ? `, ${catalog && printer && printerById(catalog, printer)?.tools ? 'the printer has tools for' : 'one AMS holds'} ${slots}` : ''}</span>}
              {join && <button type="button" className="btn" title={`Prints ${shortSpool(join.from.product, join.from.colour)} in ${shortSpool(join.into.product, join.into.colour)}`} data-testid="paint-join" onClick={() => joinInks(join.hexes, join.into, `${shortSpool(join.from.product, join.from.colour)} now prints in ${shortSpool(join.into.product, join.into.colour)}.`)}><i className="paint-dot" style={{ background: join.from.hex }} aria-hidden /><ArrowRight aria-hidden /><i className="paint-dot" style={{ background: join.into.hex }} aria-hidden /> Use one fewer</button>}
            </div>
            {joined && <p className="hint" role="status" data-testid="paint-joined">{joined.words} <button type="button" className="link-btn" onClick={undoJoin}>Undo</button></p>}
            </fieldset>
            {h.lost.length > 0 && <p className="hint" role="status" data-testid="paint-lost">Something you painted by hand could not be found again on {h.lost.length === 1 ? '1 part' : `${h.lost.length} parts`}. Paint it once more.</p>}
            {!!paint.on && h.rare > 0 && <p className="hint" role="status" data-testid="paint-rare">{h.rare === 1 ? '1 tiny detail has a color of its own that is not listed. It prints' : `${h.rare} tiny details have colors of their own that are not listed. They print`} in the nearest filament. Paint {h.rare === 1 ? 'it' : 'them'} by hand if you want another.</p>}
            {tooFine > 0 && <p className="hint" role="status" data-testid="paint-fine">{tooFine === 1 ? '1 small detail is' : `${tooFine} small details are`} finer than a {nozzleMm} mm nozzle draws. {tooFine === 1 ? 'It stays' : 'They stay'} in the file. <HelpMark name="What happens to small details?">The program takes no detail away. The slicer may leave out what is narrower than one line. A finer nozzle shows more, or paint a detail larger by hand.</HelpMark></p>}
            {way.from === 'mine' && missing === 0 && on.length > 0 && <p className="hint" data-testid="paint-all-mine">You have a filament for {on.length === 1 ? 'its one color' : `all ${on.length} colors`}.</p>}
            {way.from === 'mine' && <BuyList buy={buy} grams={grams} />}
            <GrooveColors />
            <ByHand spools={print!.spools} />
            {h.missing > 0 && <p className="paint-missing" role="alert" data-testid="paint-missing"><TriangleAlert aria-hidden /> {h.missing === 1 ? 'A stroke is missing: it' : `${h.missing} strokes are missing: they`} could not be painted. Paint {h.missing === 1 ? 'it' : 'them'} again, or go on without {h.missing === 1 ? 'it' : 'them'}.</p>}
            <div className="paint-end">
              {hasHand(paint) && <button type="button" className="btn" disabled={waits} title="Lets go of everything you chose or painted by hand" data-testid="paint-again" onClick={() => setPaint(s.info?.coloured ? startAgain(paint) : { way })}><Undo2 aria-hidden /> Start again</button>}
              <button type="button" className="btn" disabled={h.ending} data-testid="paint-done" onClick={done}>{backTo}</button>
            </div>
          </>
        )}
        {waiting && <button type="button" className="btn btn-main" data-testid="paint-done" onClick={done}>{backTo}</button>}
      </Section>
    </div>
  );
}

/** What painting by hand needs of the 3D view: clicks, what lights up under the pointer, or the brush. */
export function usePaintView(view: RefObject<PartsView | null>): void {
  const { tool, brushMm, hover, waiting, spool, own } = useByHand(), clicks = !!tool && tool !== 'brush', brushes = tool === 'brush', colour = own ? undefined : spool?.hex;
  useEffect(() => {
    if (!clicks) return;
    const v = view.current;
    v?.setChoosing(true);
    v?.setHovering(true);
    return () => { v?.setChoosing(false); v?.setHovering(false); v?.setLit(null, null, []); };
  }, [clicks, view]);
  useEffect(() => { if (clicks) view.current?.setLit(hover?.part ?? null, hover?.shape ?? null, []); }, [clicks, hover, view]);
  useEffect(() => {
    if (!brushes) return;
    const v = view.current;
    if (v) v.brushMost = splitterDefaults.heal.strokeMost;
    return () => v?.setBrush(null);
  }, [brushes, view]);
  useEffect(() => { if (brushes) view.current?.setBrush(brushMm, colour); }, [brushes, brushMm, colour, view]);
  useEffect(() => { if (!waiting) view.current?.endBrush(); }, [waiting, view]);
}
