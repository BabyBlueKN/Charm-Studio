/** Support of our own (W-65): under the faces that are hidden later, for the parts that lean or hang. One row for each part, to turn it on or off, and how it comes off. */
import type { CradleSaid } from '@charm-studio/bambu3mf';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { HARD_TO_CLEAN } from '../split/holdWords';
import { comesOff, cost, ribWords } from './ownSupportWords';
import { Group } from './parts';
import { EDITOR_NAME } from '../state/uiMode';

export interface AidedPart { key: string; name: string; said: CradleSaid; /** As it is chosen now; `said` follows once the plates are worked out again. */ on: boolean; /** The thin ribs are chosen. */ ribs: boolean }
/** For small pieces that need none: one line for all of them. */
const flatWords = (flat: readonly AidedPart[]): string => `${flat.length === 1 ? flat[0]!.name : `${flat.length} small parts`} can lie flat without support. Turn ${flat.length === 1 ? 'it' : 'them'} in ${EDITOR_NAME}, under Prepare.`;
export function OwnSupport({ parts, better, disabled, onSet, onRibs, onTest }: { parts: readonly AidedPart[]; /** What the test print said of the thin ribs, null without one. */ better: boolean | null; disabled: boolean; onRibs: (key: string, on: boolean) => void; onSet: (keys: readonly string[], on: boolean) => void; /** Saves the test piece for how support holds. */ onTest: () => void }) {
  const list = parts.filter((p) => p.said.can), off = list.filter((p) => !p.on && !p.ribs && !p.said.small && !p.said.only), used = list.flatMap((p) => (p.said.fan && !p.said.fan.not ? [p.said.fan] : [])), sum = (of: (f: (typeof used)[number]) => { grams: number; minutes: number }): { grams: number; minutes: number } => used.reduce((s, f) => ({ grams: s.grams + of(f).grams, minutes: s.minutes + of(f).minutes }), { grams: 0, minutes: 0 });
  const flat = parts.filter((p) => p.said.flat);
  if (!list.length) return flat.length ? <p className="print-hint" data-testid="lies-flat">{flatWords(flat)}</p> : null;
  return (
    <Group title="Our own support" testId="own-support" help={<HelpMark name="What is our own support?">{helpLines(
      'Support from the plate up, only under faces that are hidden once the parts are together. It keeps clear of faces that show.',
      'It is hollow with a thin skin, stands on one wide foot with a brim, and only touches the part at a few small places. The part itself stands on the plate.',
      'Only a part that would tip over is also touched where it shows, by a few tips that are not joined to it.',
      'Thin ribs are another way: one line wide, they stop one empty layer below the part and have a tab to pull. A part that leans gets one more beside it. They are used only where they take less filament than the support of Bambu Studio.',
      'The test piece has blocks with letters, each held in another way: about 23 g and 70 minutes in PLA. It shows which way comes off cleanly.',
    )}</HelpMark>}>
      {off.length > 1 && <button type="button" className="btn" disabled={disabled} data-testid="own-support-all" onClick={() => onSet(off.map((p) => p.key), true)}>Use it for {list.every((p) => !p.on) && off.length === list.length ? `all ${off.length}` : `${off.length} parts`}</button>}
      <ul className="hold-rows">
        {list.map((p) => (
          <li key={p.key} data-testid="own-support-row" data-on={p.on} data-made={!!p.said.made}>
            {p.said.only ? <span>{p.name}<span className="goes-note">{comesOff(p.said)}</span></span> : <label className="check"><input type="checkbox" checked={p.on} disabled={disabled} data-testid="own-support-on" onChange={(e) => onSet([p.key], e.target.checked)} /> <span>{p.name}<span className="goes-note">{p.on === (p.said.asked && !p.said.fan && !p.said.stay) ? comesOff(p.said.fan || p.said.stay ? { ...p.said, asked: false } : p.said) : 'Working it out…'}</span></span></label>}
            {!p.said.small && <label className="check"><input type="checkbox" checked={p.ribs} disabled={disabled} data-testid="ribs-on" onChange={(e) => onRibs(p.key, e.target.checked)} /> <span>Thin ribs<span className="goes-note" data-testid="ribs-says">{p.ribs === !!(p.said.fan ?? p.said.stay) ? ribWords(p.said, better) : 'Working it out…'}</span></span></label>}
          </li>
        ))}
      </ul>
      {used.length > 1 && <p className="print-hint" data-testid="ribs-all">All thin ribs: {cost(sum((f) => f))}. Bambu Studio would take at least {cost(sum((f) => f.slicer)).slice(6)}.</p>}
      {flat.length > 0 && <p className="print-hint" data-testid="lies-flat">{flatWords(flat)}</p>}
      <p className="print-hint">{HARD_TO_CLEAN} <button type="button" className="link-btn" disabled={disabled} data-testid="own-support-test" onClick={onTest}>Save a test piece</button></p>
    </Group>
  );
}
