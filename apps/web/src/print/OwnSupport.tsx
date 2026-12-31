/** Support of our own (W-65): a smooth block below what hangs, made by itself, with one empty layer between it and the part. One row for each part, to turn it on or off. The thin ribs of before are under More options. */
import type { CradleSaid } from '@charm-studio/bambu3mf';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { comesOff, cost, ribWords } from './ownSupportWords';
import { Group } from './parts';
import { EDITOR_NAME } from '../state/uiMode';

export interface AidedPart { key: string; name: string; said: CradleSaid; /** As it is chosen now; `said` follows once the plates are worked out again. Null: nothing is chosen, and it is made by itself where the slicer makes none. */ on: boolean | null; /** The thin ribs are chosen. */ ribs: boolean }
/** For small pieces that need none: one line for all of them. */
const flatWords = (flat: readonly AidedPart[]): string => `${flat.length === 1 ? flat[0]!.name : `${flat.length} small parts`} can lie flat without support. Turn ${flat.length === 1 ? 'it' : 'them'} in ${EDITOR_NAME}, under Prepare.`;
export function OwnSupport({ parts, better, disabled, onSet, onRibs, onTest }: { parts: readonly AidedPart[]; /** What the test print said of the thin ribs, null without one. */ better: boolean | null; disabled: boolean; onRibs: (key: string, on: boolean) => void; onSet: (keys: readonly string[], on: boolean) => void; /** Saves the test piece for how support holds. */ onTest: () => void }) {
  const made = (p: AidedPart): boolean => !!p.said.made || (!!p.said.lid && !p.said.lid.not), isOn = (p: AidedPart): boolean => p.on ?? (!!p.said.lid && !p.ribs);
  const list = parts.filter((p) => p.said.can), off = list.filter((p) => !isOn(p) && !p.ribs && !p.said.only), used = list.flatMap((p) => (p.said.fan && !p.said.fan.not ? [p.said.fan] : [])), sum = (of: (f: (typeof used)[number]) => { grams: number; minutes: number }): { grams: number; minutes: number } => used.reduce((s, f) => ({ grams: s.grams + of(f).grams, minutes: s.minutes + of(f).minutes }), { grams: 0, minutes: 0 });
  const flat = parts.filter((p) => p.said.flat), lids = list.flatMap((p) => (p.said.lid && !p.said.lid.not ? [p.said.lid] : [])), ribbed = list.filter((p) => !p.said.small);
  if (!list.length) return flat.length ? <p className="print-hint" data-testid="lies-flat">{flatWords(flat)}</p> : null;
  return (
    <Group title="Smooth support" testId="own-support" help={<HelpMark name="What is smooth support?">{helpLines(
      'A block from the plate up, below everything that hangs. Its top is ironed, and one empty layer stays between it and the part, so it touches the part nowhere: lift the part off.',
      'It is made by itself where a part needs it, unless Bambu Studio makes the support. It does not hold a part that would tip over: such a part still gets its brim or foot.',
      'In one test print it came off easily and left a clean underside, also where it shows: 4.3 and 4.5 of 5.',
      'What hangs over the part itself has nothing below it. The page says so, and no other support is made for it.',
      'More options has the thin ribs of before. They were hard to take off and left a rough underside in that print.',
    )}</HelpMark>}>
      {off.length > 1 && <button type="button" className="btn" disabled={disabled} data-testid="own-support-all" onClick={() => onSet(off.map((p) => p.key), true)}>Use it for {off.length === list.length ? `all ${off.length}` : `${off.length} parts`}</button>}
      <ul className="hold-rows">
        {list.map((p) => (
          <li key={p.key} data-testid="own-support-row" data-on={isOn(p)} data-made={made(p)}>
            {p.said.only ? <span>{p.name}<span className="goes-note">{comesOff(p.said)}</span></span> : <label className="check"><input type="checkbox" checked={isOn(p)} disabled={disabled} data-testid="own-support-on" onChange={(e) => onSet([p.key], e.target.checked)} /> <span>{p.name}<span className="goes-note" data-testid="own-support-says">{p.ribs ? 'Thin ribs are chosen.' : isOn(p) === (!!p.said.lid || !!p.said.made || (p.said.asked && !p.said.fan && !p.said.stay)) ? comesOff(p.said.fan || p.said.stay ? { ...p.said, asked: false } : p.said) : 'Working it out…'}</span></span></label>}
          </li>
        ))}
      </ul>
      {lids.length > 1 && <p className="print-hint" data-testid="lids-all">All of it: {cost({ grams: lids.reduce((n, l) => n + l.grams, 0), minutes: lids.reduce((n, l) => n + l.minutes, 0) })}.</p>}
      {flat.length > 0 && <p className="print-hint" data-testid="lies-flat">{flatWords(flat)}</p>}
      {ribbed.length > 0 && (
        <details className="print-more" data-testid="own-support-more" open={ribbed.some((p) => p.ribs)}>
          <summary>More options</summary>
          <ul className="hold-rows">
            {ribbed.map((p) => (
              <li key={p.key}><label className="check"><input type="checkbox" checked={p.ribs} disabled={disabled} data-testid="ribs-on" onChange={(e) => onRibs(p.key, e.target.checked)} /> <span>{p.name}: thin ribs<span className="goes-note" data-testid="ribs-says">{p.ribs === !!(p.said.fan ?? p.said.stay) ? ribWords(p.said, better) : 'Working it out…'}</span></span></label></li>
            ))}
          </ul>
          {used.length > 1 && <p className="print-hint" data-testid="ribs-all">All thin ribs: {cost(sum((f) => f))}. Bambu Studio would take at least {cost(sum((f) => f.slicer)).slice(6)}.</p>}
        </details>
      )}
      <p className="print-hint"><button type="button" className="link-btn" disabled={disabled} data-testid="own-support-test" onClick={onTest}>Save a test piece</button></p>
    </Group>
  );
}
