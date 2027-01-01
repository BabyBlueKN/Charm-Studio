/** "Your test: 0.18 mm" beside the usual gap of a connector (W-70b). It is only offered: nothing changes until it is pressed, and the usual one is one press back. */
import { useMemo } from 'react';
import { Ruler } from 'lucide-react';
import { usePrinting } from '../printing/printing';
import type { Fit, FitKind } from '../printing/fitResults';
import { useLengths } from '../state/units';
import { HelpMark } from '../ui/HelpMark';
import { FIT_NAMES, fitWords, openFitTest, productName, sayFilament, useFitFor, useFitForAll, useFitNow } from './fitTest';
import { testedGap } from '../state/joinLists';
import { downOf, plannedSide, lyingJoint, planJoin, setPlanGaps, useModel } from './model';
import type { JoinKind } from './recipe';
import { GapFromPrints } from './GapFromPrints';
import './fitTest.css';

function Two({ usual, test, yours, disabled, onChoose }: { usual: string; test: string; /** Null: another gap than both. */ yours: boolean | null; disabled: boolean; onChoose: (yours: boolean) => void }) {
  return (
    <div className="segmented" role="group" aria-label="Which gap">
      <button type="button" className={yours === false ? 'on' : ''} aria-pressed={yours === false} disabled={disabled} data-testid="gap-usual" onClick={() => onChoose(false)}>Usual{usual}</button>
      <button type="button" className={yours ? 'on' : ''} aria-pressed={!!yours} disabled={disabled} data-testid="gap-test" onClick={() => onChoose(true)}>Your test{test}</button>
    </div>
  );
}
/** Which test it is, or that there is one for something else; and the way to the test. */
function Which({ fit, other }: { fit: Fit | null; other: Fit | null }) {
  const catalog = usePrinting((p) => p.catalog), now = useFitNow();
  // The filament of the design is not known yet: one press says that it is the one of the test.
  const ask = !fit && other && !now.productIds && other.printerId === now.printerId && other.nozzleMm === now.nozzleMm ? other : null;
  return (
    <p className="hint gap-which" data-testid="gap-which">
      {fit ? <span>Tested: {fitWords(catalog, fit)}</span> : other && <span>There is a test for {fitWords(catalog, other)}</span>}
      {ask && <button type="button" className="link-btn" data-testid="fit-mine" onClick={() => sayFilament(ask.productId)}>I print in {productName(catalog, ask.productId)}</button>}
      <button type="button" className="link-btn" data-testid="fit-open" onClick={openFitTest}>{!fit && !other && <Ruler size={14} aria-hidden />}{fit ? 'Change' : ask ? 'Test another' : other ? 'Test this one' : 'Test how tight it fits'}</button>
      {!fit && <HelpMark name="Which gap should I choose?">The usual gap is a start that was not tested in print yet. A small test piece shows which one fits on your printer.</HelpMark>}
    </p>
  );
}

/** `value`: the gap now, `usual`: the one it starts with. `onChoose`: the gap of the test, or null for the usual one. */
export function TestGap({ of, kind, value, usual, disabled, onChoose }: { of?: string | number; kind: FitKind; value: number; usual: number; disabled: boolean; onChoose: (gapMm: number | null) => void }) {
  const lying = useModel((s) => lyingJoint(s, of));
  const L = useLengths(), { fit, other } = useFitFor(kind, lying), gap = fit ? testedGap(fit.gaps, kind, lying) : undefined, is = (v: number): boolean => Math.abs(value - v) < 0.0005;
  return (
    <div className="test-gap" data-testid="test-gap">
      {gap !== undefined && <Two usual={` ${L.num(usual, 2)}`} test={`: ${L.len(gap, 2)}`} yours={is(gap) ? true : is(usual) ? false : null} disabled={disabled} onChoose={(yours) => onChoose(yours ? gap : null)} />}
      <GapFromPrints kind={kind} lying={lying} value={value} start={gap ?? usual} disabled={disabled} onChoose={(v) => onChoose(v ?? gap ?? null)} />
      <Which fit={fit} other={other} />
      {lying && gap !== undefined && (kind === 'pin' || (kind === 'peg' && fit?.gaps.lying?.peg === undefined)) && <p className="hint" data-testid="gap-pin-side">Tested standing up. On its side a {kind === 'pin' ? 'round pin' : 'peg'} can come out tighter.</p>}
    </div>
  );
}

/** The same for all connectors of a plan at once, each with the gap of its kind. */
export function PlanGaps({ on, usual, kinds: ofParts, tapers, disabled }: { on: boolean; usual: number; kinds: readonly JoinKind[]; /** The whole plan is cut along its joints, each a taper that stands on its flat face. */ tapers: boolean; disabled: boolean }) {
  const kinds = tapers ? ['taper' as const] : ofParts;
  const L = useLengths(), { fit, other } = useFitForAll();
  const items = useModel((s) => s.plan?.items), all = useModel((s) => s.pegs.all);
  const down = useModel((s) => s.plan && downOf(s, s.plan.part).down);
  const active = useMemo(() => {
    const keys = new Set<string>();
    if (tapers) return keys.add('taper');
    items?.forEach((item) => {
      const kind = planJoin(item, all);
      if (item.on && !item.locked && kind !== 'none') keys.add(kind + (plannedSide(item, down ?? undefined) ? '-side' : ''));
    });
    return keys;
  }, [items, all, down, tapers]);
  const has = (['peg', 'pin', 'taper'] as const).flatMap((k) => {
    if (!fit || !kinds.includes(k)) return [];
    const standing = testedGap(fit.gaps, k, false), side = testedGap(fit.gaps, k, true);
    const useStanding = active.has(k) || (side === standing && active.has(k + '-side'));
    return [
      ...(standing !== undefined && useStanding ? [{ name: FIT_NAMES[k], gap: standing }] : []),
      ...(side !== undefined && side !== standing && active.has(k + '-side') ? [{ name: FIT_NAMES[k] + ' on its side', gap: side }] : []),
    ];
  });
  if (!kinds.some((k) => k !== 'none')) return null;
  return (
    <div className="test-gap" data-testid="plan-gaps">
      {fit && has.length > 0 && (
        <>
          <span className="field-label">Gap of the connectors <HelpMark name="Which gaps are those?">{has.map(({ name, gap }) => `${name}: ${L.len(gap, 2)}`).join('. ')}. The others keep the usual gap. Each part can have its own, under its connector.</HelpMark></span>
          <Two usual={` ${L.num(usual, 2)}`} test={new Set(has.map((v) => v.gap)).size === 1 ? `: ${L.len(has[0]!.gap, 2)}` : ''} yours={on} disabled={disabled} onChoose={(yours) => setPlanGaps(yours ? fit.gaps : null)} />
        </>
      )}
      <Which fit={has.length ? fit : null} other={has.length ? null : fit ?? other} />
      {active.has('peg-side') && fit?.gaps.peg !== undefined && fit.gaps.lying?.peg === undefined && <p className="hint">Square pegs were tested standing up. On their side they can come out tighter.</p>}
      {active.has('pin-side') && fit?.gaps.pin !== undefined && <p className="hint">Round pins were tested standing up. On their side they can come out tighter.</p>}
    </div>
  );
}
