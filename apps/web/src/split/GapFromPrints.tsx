/** A gap that the person's own prints ask for (W-72b), beside the usual one: how many prints said so, one press to take it, and one to go back. Nothing changes by itself. */
import { splitterDefaults } from '@charm-studio/defaults';
import { filamentById, printerById } from '@charm-studio/catalog';
import { usePrinting } from '../printing/printing';
import { fitMaterial, gapFromPrints, wordCode } from '../state/learnedUse';
import { useLearning } from '../state/learning';
import { useLengths } from '../state/units';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { productName, useFitNow } from './fitTest';
import type { FitKind } from '../printing/fitResults';

/** `start`: the gap without the prints, of the fit test or the usual one. `onChoose`: null goes back to that. */
export function GapFromPrints({ kind, lying, value, start, disabled, onChoose }: { kind: FitKind; lying: boolean; value: number; start: number; disabled: boolean; onChoose: (gapMm: number | null) => void }) {
  const catalog = usePrinting((p) => p.catalog), now = useFitNow(), L = useLengths();
  useLearning((s) => `${s.on} ${s.rev}`);
  const printer = catalog && now.printerId ? printerById(catalog, now.printerId)?.name : undefined;
  if (!catalog || !printer) return null;
  // With several filaments nobody knows which of them this connector will be. Before one is chosen it is that of the prints, and it is said which.
  const told = now.productIds ? null : fitMaterial({ printer: wordCode(printer), nozzle: now.nozzleMm, connector: kind }), product = now.productIds?.length === 1 ? filamentById(catalog, now.productIds[0]!) : told ? catalog.filaments.find((f) => wordCode(f.name) === told) : undefined, material = product?.name;
  if (!product || !material) return null;
  const said = gapFromPrints({ printer: wordCode(printer), material: wordCode(material), nozzle: now.nozzleMm, connector: kind, lying }, start, splitterDefaults.pegs.gapRangeMm), { gapMm, why } = said;
  if (gapMm === null || !why) return null;
  const on = Math.abs(value - gapMm) < 0.0005, prints = `${said.says} of your prints${told ? ` in ${productName(catalog, product.id)}` : ''}`;
  return (
    <p className="hint gap-which" data-testid="gap-prints">
      <span>{on ? `Gap ${L.len(gapMm, 2)}, from ${prints}` : `Too ${why === 'too-tight' ? 'tight' : 'loose'} in ${prints}`}</span>
      <button type="button" className="link-btn" disabled={disabled} data-testid="gap-prints-set" onClick={() => onChoose(on ? null : gapMm)}>{on ? `Back to a gap of ${L.len(start, 2)}` : `Try a gap of ${L.len(gapMm, 2)}`}</button>
      <HelpMark name="Why this gap?">{helpLines(
        `${said.says} prints on this printer in ${productName(catalog, product.id)} came out too ${why === 'too-tight' ? 'tight' : 'loose'} with ${L.len(start, 2)} or a gap ${why === 'too-tight' ? 'smaller' : 'larger'} than that.${said.against ? ` ${said.against} said otherwise.` : ''}`,
        'It goes one small step at a time. Say after the next print how it fits, and it goes on from there.',
      )}</HelpMark>
    </p>
  );
}
