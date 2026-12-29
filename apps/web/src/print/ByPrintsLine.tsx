/** One line under the choices of Print: real prints took longer than was worked out, and whether that is counted in (W-72c). Nothing is shown before it makes a difference. */
import type { PrintCost } from '../export/shownPart';
import { useLearning } from '../state/learning';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { wordCode } from '../state/learnedUse';
import { countIn, LEAST_MODELS, offWords, printsSay, useByPrints } from './byPrints';

export function ByPrintsLine({ printer, cost }: { /** Its full name. */ printer: string | undefined; cost: PrintCost | undefined }) {
  const printers = useByPrints((s) => s.printers);
  useLearning((s) => `${s.on} ${s.rev}`);
  if (!printer || !cost || 'problem' in cost || !cost.about || !cost.colours) return null;
  const say = printsSay(printer, cost.colours), words = offWords(say), on = printers.includes(wordCode(printer));
  if (!words) return null;
  const models = Math.max(...[say.minutes, say.grams].filter((f) => f.learned).map((f) => f.cases)), short = printer.replace(/^Bambu Lab /, '');
  return (
    <p className="print-fact" data-testid="by-prints">
      {on ? `Counted in: ${words}.` : `Your ${short} took ${words}.`}{' '}
      <button type="button" className="link-btn" data-testid="by-prints-set" onClick={() => countIn(printer, !on)}>{on ? 'Leave it out' : 'Count that in'}</button>{' '}
      <HelpMark name="Where is that from?">{helpLines(
        `So much more or less than worked out here, on your ${short}.`,
        `From ${models} models with as many colors whose real time or weight is known.`,
        `It is used from ${LEAST_MODELS} models on, and only while it comes nearer to them than what is worked out alone.`,
        'It changes the numbers shown here, not the file. What Bambu Studio works out after slicing stays as it is.',
      )}</HelpMark>
    </p>
  );
}
