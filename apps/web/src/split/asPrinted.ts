/** The parts in their filaments, for the 3D view and for the assembly sheet: from the same work as the project (`paintLook` in the worker). */
import { useEffect, useMemo, useState } from 'react';
import type { Spool } from '@charm-studio/catalog';
import type { PrintedFilament, PrintedPaint } from '@charm-studio/render';
import { spoolsToPrint } from '../printing/spools';
import { useByHand } from './byHand';
import { paintedNow, useFoundInks, useInkPlan, useInks } from './inkChoice';
import { askModel, handOf, useModel } from './model';
import { noteFilaments } from './sheetFilaments';
import type { PaintLook } from './worker';

const FINISH: Record<string, PrintedFilament['finish']> = { Matte: 'matte', 'Standard (matte)': 'matte', Silk: 'silk', 'Silk+': 'silk', Translucent: 'clear' };
export const lookOfSpool = (s: Spool): PrintedFilament => ({ hex: s.hex, finish: FINISH[s.finish] ?? (/silk/i.test(s.product) ? 'silk' : /translucent|transparent/i.test(`${s.product} ${s.colour}`) ? 'clear' : 'plain') });

export interface AsPrinted { parts: ReadonlyMap<string, PrintedPaint>; /** The colour of pegs. */ pegs: string | null }
/** Always at work while a model is in view; null as long as it is shown in the colours of its file. */
export function useAsPrinted(): AsPrinted | null {
  const found = useFoundInks(), plan = useInkPlan(), left = useInks((i) => i.left), many = useModel((s) => s.now.parts.length), painted = paintedNow(useInks((i) => i.painted), many), now = useModel((s) => s.now), hand = useModel((s) => s.paint.hand), on = useModel((s) => !!s.paint.on), joined = useModel((s) => (s.joined?.now === s.now ? s.joined : null)), original = useByHand((h) => h.original);
  const print = useMemo(() => (plan && found?.inks && found.of === now ? { ...spoolsToPrint(plan, left), colours: plan.map((p) => p.hex), inks: found.inks, most: found.most } : null), [plan, found, now, left]);
  // The assembly sheet tells them too.
  useEffect(() => { if (print) noteFilaments({ of: now, inks: print.inks, spools: print.spools, to: print.to, painted }); }, [print, now, painted]);
  const [look, setLook] = useState<{ parts: PaintLook[]; pegs: number; what: string; filaments: PrintedFilament[] } | null>(null), what = print ? `${print.to.join()} ${print.colours.join()}` : null;
  useEffect(() => {
    if (!on || !print || !print.spools.length) { if (!on) { setLook(null); useByHand.setState({ making: false }); } return; }
    let gone = false;
    useByHand.setState({ making: true });
    askModel((a) => a.paintLook(now.parts.map((p) => p.key), !!joined, print.most, print.to, print.colours, painted, handOf())).then((r) => {
      if (gone) return;
      const used = new Set<number>(r.parts.map((p) => p.main));
      for (const p of r.parts) for (const f of p.of) used.add(f);
      setLook({ parts: r.parts, pegs: r.pegs, what: what!, filaments: print.spools.map(lookOfSpool) });
      useByHand.setState({ lost: r.lost, used: used.size, making: false });
    }, () => { if (!gone) useByHand.setState({ making: false }); }); // changed meanwhile: it is asked again
    return () => { gone = true; };
  }, [on, what, now, joined, painted, hand]); // eslint-disable-line react-hooks/exhaustive-deps
  const spools = print?.spools, filaments = useMemo(() => spools?.map(lookOfSpool) ?? null, [spools]);
  // Other filaments for the same areas show at once; other areas once they are worked out.
  const shown = look && (look.what === what && filaments ? filaments : look.filaments);
  const view = useMemo(() => (on && !original && look && shown ? { parts: new Map(look.parts.map((p) => [p.key, { of: p.of, main: p.main, filaments: shown }])), pegs: shown[look.pegs - 1]?.hex ?? null } : null), [on, original, look, shown]);
  useEffect(() => useByHand.setState({ shown: view }), [view]);
  return view;
}
