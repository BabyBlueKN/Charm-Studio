/** What the app can do by itself about a row of "Look at these" (W-65, slice 4). Only what it can keep: where it does not know that it helps, there is no button. */
import { lookDefaults } from '@charm-studio/defaults';
import { commands } from '@charm-studio/document';
import { choosePrintOrder, offersOrder, usePrintOrder } from '../printing/printOrder';
import { requiresGeometryOnly, runPrinting } from '../printing/printing';
import type { ShownPlate } from '../printing/shownLayers';
import { setInks, useInks } from '../split/inkChoice';
import { ownWay } from '../split/holdWords';
import { chooseHold, costNow, holdsNow, liesOtherwise, noSupportNow, partNamed, setPartWay, standsNow, tiltNow, useModel } from '../split/model';
import { chooseOrder, useOrder } from '../split/plates';
import { changeOwn } from '../printing/ownPrint';
import { docStore, useApp } from '../state/app';
import { setSupportOfAll, supportOf } from './designChoices';
import { aboutWords, savedApart } from './fewer';
import type { LookRow } from './looks';

/** `note`: what it takes, beside the button. */
export interface LookFix { label: string; run: () => void; note?: string }
/** For a tip that may stay soft: a thin post, or why there can be none. Null: that is not known yet, or there is one. */
export type PostFix = (part: string) => LookFix | { none: string } | null;
type Find = (row: LookRow, plate: ShownPlate) => LookFix | { none: string } | null;
const AIR = new Set<LookRow['kind']>(['air', 'sags', 'floating', 'leans-out', 'unsupported']), STAND = new Set<LookRow['kind']>(['falls', 'wobbles', 'bare']);

/** Laid the same way it costs the same. Also while one of them is not known, as then nothing can be offered. */
const sameCost = (a: ReturnType<typeof costNow>, b: ReturnType<typeof costNow>): boolean => !a || !b || JSON.stringify(a) === JSON.stringify(b);
/** `subject`: of the layers, "model …" or "design …". `post`: only for the parts of a figure. `ring`: the key of a part that the page knows by this name. */
export function useLookFixes(subject: string, post?: PostFix, ring?: (part: string) => string | undefined): Find {
  const model = useModel(), noSupport = noSupportNow(useInks((s) => s.noSupport), model.lay), splitOrder = useOrder((s) => s.order), project = useApp((s) => s.project), order = usePrintOrder((s) => s.order);
  const apart = (plate: ShownPlate, run: () => void): LookFix | null => {
    const saved = savedApart(plate);
    return saved.grams >= lookDefaults.saveGrams ? { label: `One on each plate: saves ${aboutWords(saved).replace(/ and .*/, '')}`, run } : null;
  };
  if (subject.startsWith('model ')) return (row, plate) => {
    if (row.kind === 'waste') return splitOrder === 'layers' && model.now.parts.length > 1 ? apart(plate, () => chooseOrder('plates')) : null;
    if (row.kind === 'hot') return (row.fault?.part && post?.(row.fault.part.id)) ?? null;
    if (row.fault?.piece && row.fault.small) {
      const it = model.now.parts.find((p) => partNamed(model, p) === row.fault!.part?.name), way = it && (model.lay.hand?.[it.key] ?? (model.lay.on ? model.lay.goal : undefined) ?? 'own');
      // Only where that is not how it lies already.
      if (it && way && (way === 'own' ? !sameCost(costNow(model, it.key, 'own'), costNow(model, it.key, 'simple')) : liesOtherwise(model, it.key, way))) return { label: 'Lay it flat', run: () => setPartWay(it.key, 'simple') };
    }
    if (AIR.has(row.kind)) return noSupport ? { label: 'Add support', run: () => setInks({ noSupport: false }) } : null;
    if (row.kind === 'ring') { const key = row.fault?.part && ring?.(row.fault.part.id); return key ? { label: 'Add a joined foot', run: () => changeOwn(subject, key, 'joined_foot', '1') } : null; }
    const part = model.now.parts.find((p) => partNamed(model, p) === row.fault?.part?.name);
    if (!part) return null;
    if (STAND.has(row.kind)) {
      const h = model.lay.props ? null : standsNow(model, part.key), label = h && { turn: 'Turn it so that it stands', brim: 'Add a brim', prop: 'Hold it with props', own: null, nothing: null, none: null }[h.what];
      return label ? { label, run: () => chooseHold({ on: true, props: true }) } : null;
    }
    if (row.kind === 'skin') {
      const known = holdsNow(model)[part.key], way = !tiltNow(model, part.key) && known ? ownWay(known) : false, made = way === 'brace' ? known?.brace : way === true ? known?.tilt : undefined;
      // Only where it was worked out that ours marks less.
      return way && made?.worth && made.shows.marksMm2 < 0.9 * made.usual.marksMm2 ? { label: 'Use our own support', run: () => chooseHold({ on: true, tilt: { [part.key]: way } }) } : null;
    }
    return null;
  };
  return (row, plate) => {
    if (row.kind === 'waste') return order === 'layers' && offersOrder(project) ? apart(plate, () => choosePrintOrder('plates')) : null;
    if (AIR.has(row.kind)) return supportOf(project) === 'off' ? { label: 'Add support', run: () => void runPrinting('Support', () => setSupportOfAll('tree')) } : null;
    const node = row.fault?.part && project.nodes[row.fault.part.id];
    // Cookie parts keep the settings of the standard.
    if (!node || !STAND.has(row.kind) || !row.fault!.brim || node.brim === 'full' || requiresGeometryOnly(project)) return null;
    return { label: 'Add a brim', run: () => void runPrinting('Brim', () => commands.setPrintExtras(docStore, node.id, { brim: 'full' })) };
  };
}
