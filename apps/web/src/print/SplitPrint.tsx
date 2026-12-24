/** The Print page for the model in the 3D Splitter. Saves with `saveSplit`, like "Colours and filaments" there. */
import { useEffect, useMemo, useState } from 'react';
import type { BambuCatalog } from '@charm-studio/catalog';
import { splitterDefaults } from '@charm-studio/defaults';
import { useOwned } from '../printing/ownedFilaments';
import { nearness, spoolsToPrint, type InkPlan } from '../printing/spools';
import type { ShownPlate } from '../printing/shownLayers';
import { saveMade, type Made } from '../printing/madeFiles';
import type { Ink } from '../split/worker';
import { joinedNow, joinInks, makeSplit, paintedNow, undoJoin, saveSplit, setInks, useFoundInks, useInkPlan, useInks, useSaid } from '../split/inkChoice';
import { ownWay } from '../split/holdWords';
import { chooseHold, holdsNow, noSupportNow, partNamed, useModel } from '../split/model';
import { chooseOrder, choosePrinter, useOrder, useSplitPrinter } from '../split/plates';
import { goToTab } from '../ui/AppTabs';
import { MineSwitch, useOwnedData } from '../ui/MyFilaments';
import { Problem } from '../ui/Problem';
import { COMMON_PRINTERS } from '../ui/printerChoice';
import { ORDERS, PIECES, PURGE_WORDS } from './DesignPrint';
import { fewerFilaments, fewerWords, joinedWords, spoolNames, wasteful } from './fewer';
import { ColourGroup, ColourRow, Fact, Group, Pick, type ColourLine } from './parts';
import { HoldTouch } from './HoldTouch';
import { PartWays } from './PartWays';
import { Nothing, PrintPage } from './PrintTab';
import { useSplitPlates } from './useSplitPlates';
import { shortSpool } from './words';

type Support = 'own' | 'studio' | 'none';
/** The colour that a part is printed in when it gets only one: the largest of the filament that covers most of it. */
export function mainInks(inks: readonly Ink[], plan: readonly InkPlan[], parts: readonly { key: string }[]): Map<string, number> {
  const spool = plan.map((p) => { const s = (p.has ? p.own : p.buy[0])?.spool; return s ? `${s.productId} ${s.colour}` : p.hex; });
  return new Map(parts.map(({ key }) => {
    const share = (i: number): number => inks[i]!.parts[key] ?? 0, all = new Map<string, number>();
    inks.forEach((_, i) => all.set(spool[i]!, (all.get(spool[i]!) ?? 0) + share(i)));
    const most = [...all].sort((a, b) => b[1] - a[1])[0]?.[0];
    return [key, inks.map((_, i) => i).filter((i) => spool[i] === most).sort((a, b) => share(b) - share(a))[0] ?? 0];
  }));
}

/** What was put together, and the way back. */
function Joined({ words }: { words: string }) {
  return <p className="print-hint" role="status" data-testid="print-joined">{words} <button type="button" className="link-btn" data-testid="print-join-undo" onClick={undoJoin}>Undo</button></p>;
}
export function SplitPrint({ catalog, failed }: { catalog: BambuCatalog | null; failed: boolean }) {
  const s = useModel(), { now, busy, health, lay, phase } = s, { left, painted: chosen, noSupport, touch, most } = useInks(), printer = useSplitPrinter((p) => p.id), order = useOrder((o) => o.order), owned = useOwned((o) => o.list);
  const found = useFoundInks(), plan = useInkPlan(), said = useSaid(plan), plates = useSplitPlates(catalog, plan), [open, setOpen] = useState<string | null>(null), [saving, setSaving] = useState(false);
  useOwnedData();
  // Coming here is asking for the colours.
  useEffect(() => { if (phase === 'open') setInks({ on: true }); }, [phase]);
  const back = () => goToTab('splitter'), many = now.parts.length, painted = paintedNow(chosen, many), several = painted && many > 1, inTurn = order !== 'layers' && order !== 'plates';
  const joined = useInks(joinedNow), to = useMemo(() => (plan ? spoolsToPrint(plan, left) : null), [plan, left]);
  /** The parts that have one of these colours, the most of it first, in words. */
  const whereOf = (is: readonly number[], parts = now.parts.filter((q) => is.some((i) => (found!.inks![i]!.parts[q.key] ?? 0) >= 0.005)).sort((a, b) => is.reduce((n, i) => n + (found!.inks![i]!.parts[b.key] ?? 0) - (found!.inks![i]!.parts[a.key] ?? 0), 0))): string =>
    many < 2 ? (is.length > 1 ? `${is.length} colours` : `Colour ${is[0]! + 1}`) : !parts.length ? 'Small spots' : parts.length > 2 ? `${partNamed(s, parts[0]!)} and ${parts.length - 1} more` : parts.map((q) => partNamed(s, q)).join(' and ');
  const lines = useMemo((): (ColourLine & { at: number })[] => (plan && found?.inks ? plan.flatMap((p, i): (ColourLine & { at: number })[] => {
    const main = many > 1 && !painted ? mainInks(found.inks!, plan, now.parts) : null, best = p.has ? p.own : p.buy[0], out = left.includes(p.hex);
    // With one colour for each part the others are not printed: only what counts is asked.
    const on = main ? now.parts.filter((q) => main.get(q.key) === i) : undefined;
    if (on && !on.length && !out) return [];
    const where = whereOf([i], on);
    return [{
      at: i,
      key: p.hex, where, hex: p.hex, now: best && !out ? { name: best.spool.product, colour: best.spool.colour, hex: best.spool.hex, productId: best.spool.productId } : null,
      have: out || !owned.length ? null : p.has, near: !p.has && p.own ? { spool: p.own.spool, words: nearness(p.own.distance) } : null,
    }];
  }) : []), [plan, found, now, left, owned, many, painted, s.names]); // eslint-disable-line react-hooks/exhaustive-deps
  if (health && !health.ready) return <Nothing title="This model needs repair first" go="3D Splitter" onGo={back}>It has faults that would spoil the print. 3D Splitter can repair it.</Nothing>;
  if (found?.of === now && found.inks === null) return <Nothing title="This model has no colours" go="3D Splitter" onGo={back}>A file for Bambu Studio is made from its colours, so there is none for this model yet. You can save its parts in 3D Splitter.</Nothing>;

  const tilts = lay.goal ? [] : Object.keys(lay.tilt ?? {}).filter((k) => lay.tilt![k]), support: Support = noSupportNow(noSupport, lay) ? 'none' : lay.on && (lay.props || tilts.length) ? 'own' : 'studio';
  const setSupport = (to: Support): void => {
    if (to !== 'own') chooseHold({ props: false, tilt: Object.fromEntries(tilts.map((k) => [k, false])) });
    // A dome gets the better of its two ways, as in the 3D Splitter; laid for a purpose, by that.
    else chooseHold({ on: true, props: true, ...(!lay.goal && { tilt: Object.fromEntries(Object.entries(holdsNow(s)).flatMap(([k, h]) => { const way = ownWay(h); return way ? [[k, way]] : []; })) }) });
    setInks({ noSupport: to === 'none' });
  };
  const opening = phase !== 'open' || !health, fixed = saving || opening, off = !!busy || fixed;
  const wait = failed ? 'The list of printers did not load. Reload the page to try again.' : opening || !catalog ? 'Getting the model ready…' : !printer ? 'Choose your printer first.' : found?.failed ? 'The colours could not be read.' : !plan ? 'Looking at the colours…' : plan.length <= left.length ? 'Choose a filament for one colour at least.' : plates.problem ? 'Something needs fixing first, see above.' : busy ?? null;
  const save = async (made: Made | null): Promise<void> => {
    setSaving(true);
    try {
      if (made) await saveMade(made);
      else await saveSplit(catalog!, plan!);
    } finally {
      setSaving(false);
    }
  };
  /** These colours of the model get this filament. */
  const give = (keys: readonly string[], spool: { productId: string; colour: string }): void => {
    setInks({ chosen: { ...useInks.getState().chosen, ...Object.fromEntries(keys.map((k) => [k, spool])) }, left: left.filter((h) => !keys.includes(h)) });
    setOpen(null);
  };
  /** One row for each filament: colours that share one are one filament in the file, without a change between them. */
  const rows = [...lines.reduce((m, c) => { const k = to?.to[c.at] ?? 0; return m.set(k, [...(m.get(k) ?? []), c]); }, new Map<number, (typeof lines)[number][]>()).values()];
  const row = (c: (typeof lines)[number], inGroup: boolean) => (
    <ColourRow key={c.key} line={{ ...c, ...(left.includes(c.key) && { where: `${c.where} (takes the nearest)` }), ...(inGroup && { have: null }) }} open={open === c.key} disabled={fixed} onOpen={() => setOpen(open === c.key ? null : c.key)} onPick={(spool) => give([c.key], spool)}>
      <label className="check"><input type="checkbox" checked={left.includes(c.key)} data-testid="print-leave" onChange={(e) => setInks({ left: e.target.checked ? [...left, c.key] : left.filter((h) => h !== c.key) })} /> Leave this colour out: it takes the nearest of the others</label>
    </ColourRow>
  );
  /** Under the figures of a plate that throws away more than it prints: what would save most. Only while the layers are those of the choices. */
  const note = (plate: ShownPlate, all: readonly ShownPlate[], old: boolean) => {
    if (old || !to || !found?.inks || !wasteful(plate)) return joined && <Joined words={joined.words} />;
    const share = to.spools.map((_, f) => found.inks!.reduce((n, ink, i) => (to.to[i] === f + 1 ? n + ink.share : n), 0)), best = fewerFilaments(plate, all, to.spools, share);
    if (!best) return joined && <Joined words={joined.words} />;
    const called = spoolNames(to.spools), into = to.spools[best.into]!;
    return (
      <>
        {joined && <Joined words={joined.words} />}
        <section className="print-fewer" aria-label="What would save most" data-testid="layers-fewer">
          <p>{fewerWords(best, called, all.length)}</p>
          <span className="print-dots" aria-hidden>{best.from.map((f) => <i key={f} style={{ background: to.spools[f]!.hex }} />)}→<i style={{ background: into.hex }} /></span>
          <button type="button" className="btn" disabled={fixed} data-testid="layers-join" onClick={() => joinInks(plan!.flatMap((p, i) => (best.from.includes(to.to[i]! - 1) ? [p.hex] : [])), into, joinedWords(best, called))}>Print {best.from.length > 1 ? 'them' : 'it'} in {called[best.into]}</button>
        </section>
      </>
    );
  };
  const common = COMMON_PRINTERS.flatMap((id) => catalog?.printers.find((p) => p.id === id) ?? []), printers = [...common, ...(catalog?.printers.filter((p) => !COMMON_PRINTERS.includes(p.id)) ?? [])].map(({ id, name }) => ({ id, name }));
  const field = <Pick label="Printer" value={printer ?? ''} options={[...(printer ? [] : [{ id: '', name: 'Choose…' }]), ...printers]} testId="print-printer" onChoose={(id) => choosePrinter(id || null)} />;
  const problem = plates.problem ?? found?.failed ?? s.problem, name = printers.find((p) => p.id === printer)?.name;
  // The plan is worked out anew whenever the page is opened: what is in it counts.
  const of = [now, s.pegs, s.hollow, lay, s.names, s.name, JSON.stringify(plan), left.join(), painted, noSupport, touch, most, printer, order];
  const names = new Map((plan ?? []).flatMap((p) => { const b = p.has ? p.own : p.buy[0]; return b ? [[b.spool.hex.toUpperCase(), shortSpool(b.spool.product, b.spool.colour)] as const] : []; }));
  return (
    <PrintPage name={s.name} sliced={{ subject: `model ${s.id}`, of, make: () => makeSplit(catalog!, plan!), printer: name ?? null, names, own: support === 'own' && !!plates.own, note }} shown={plates.shown} stage={plates.problem ? 'The parts do not lie on a plate like this.' : !printer || (plan && plan.length <= left.length) ? null : opening ? 'Getting the model ready…' : plates.working ? busy ?? 'Working on the plates…' : null}
      saving={{ wait: saving ? null : wait, busy: saving, save: (made) => void save(made), said: said && `Saved. ${said}` }}>
      {problem && <div className="print-problems" data-testid="print-problems"><Problem severity="error" message={problem}>{plates.problem && several && order !== 'layers' && <button type="button" className="btn" data-testid="print-together" onClick={() => chooseOrder('layers')}>Print them all together</button>}{plates.problem && several && <button type="button" className="btn" data-testid="print-plain" onClick={() => setInks({ painted: false })}>One colour for each part</button>}</Problem></div>}
      {!printer && catalog && <Group title="Which printer do you have?">{field}</Group>}
      <Group title="How should it print?">
        <p className="print-fact"><strong>Balanced</strong>, for a {splitterDefaults.project.nozzleMm} mm nozzle. Split models have only this one so far.</p>
      </Group>
      {now.cuts.length > 0 && <PartWays disabled={off} />}
      <Group title="Colours" testId="print-colours">
        <MineSwitch />
        <ul className="print-colour-list">
          {rows.map((all) => {
            if (all.length < 2) return row(all[0]!, false);
            const main = all.find((c) => c.now) ?? all[0]!, key = `all ${to?.to[main.at]}`, on = painted || many < 2 ? undefined : now.parts.filter((q) => all.some((c) => mainInks(found!.inks!, plan!, now.parts).get(q.key) === c.at));
            return (
              <ColourGroup key={key} line={{ ...main, where: whereOf(all.map((c) => c.at), on), dots: all.map((c) => c.key) }} says={`${all.length} colours`} open={open === key} disabled={fixed} onOpen={() => setOpen(open === key ? null : key)} onPick={(spool) => give(all.map((c) => c.key), spool)}>
                {all.map((c) => row(c, true))}
              </ColourGroup>
            );
          })}
        </ul>
        {joined && <Joined words={joined.words} />}
        {!lines.length && <p className="print-hint" role="status">Looking at the colours…</p>}
        <Pick label="Colour the parts" value={painted ? 'painted' : 'plain'} options={[{ id: 'plain', name: many > 1 ? 'One for each part' : 'One for the model' }, { id: 'painted', name: 'Painted like the model' }]} disabled={fixed} testId="print-painted" onChoose={(v) => setInks({ painted: v === 'painted' })} />
      </Group>
      <Group title="Order and support">
        {several ? (
          <>
            <Pick label="Print the parts" value={inTurn ? 'normal' : order as 'layers' | 'plates'} options={ORDERS} disabled={fixed} testId="print-order-choice" onChoose={chooseOrder} />
            {inTurn && <Pick label="Purge piece" value={order} options={PIECES} disabled={fixed} testId="print-purge" onChoose={chooseOrder} />}
            {inTurn && <p className="print-hint">{PURGE_WORDS}</p>}
          </>
        ) : many > 1 && <Fact label="Print the parts">By colour, no changes</Fact>}
        <Pick<Support> label="Support" value={support} options={[...(now.cuts.length ? [{ id: 'own' as const, name: 'Ours where needed' }] : []), { id: 'studio', name: 'From Bambu Studio' }, { id: 'none', name: 'None' }]} disabled={off} testId="print-support" onChoose={setSupport} />
        {support === 'own' && <p className="print-hint" data-testid="print-own">{plates.working ? 'Working out which parts need ours…' : plates.own ? `${plates.own === 1 ? 'One part gets' : `${plates.own} parts get`} help of our own, to break off after printing. Bambu Studio supports the rest. Not tested in print yet.` : 'No part needs ours. Bambu Studio supports them.'}</p>}
        {support === 'own' && !!plates.own && <HoldTouch disabled={off} inTurn={painted && many > 1 && order !== 'layers' && order !== 'plates'} />}
        {support === 'none' && <p className="print-hint">Parts that lean out far or start in the air may fail.</p>}
      </Group>
      {printer && (
        <details className="print-more" data-testid="print-more">
          <summary><span>More</span><small>{name}, {splitterDefaults.project.nozzleMm} mm</small></summary>
          {field}
          <Fact label="Nozzle">{splitterDefaults.project.nozzleMm} mm</Fact>
        </details>
      )}
    </PrintPage>
  );
}
