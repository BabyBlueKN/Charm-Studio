/** Support of our own (W-65): under the faces that are hidden later, for the parts that lean or hang. One row for each part, to turn it on or off, and how it comes off. */
import type { CradleSaid } from '@charm-studio/bambu3mf';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Group } from './parts';
import { EDITOR_NAME } from '../state/uiMode';

export interface AidedPart { key: string; name: string; said: CradleSaid; /** As it is chosen now; `said` follows once the plates are worked out again. */ on: boolean }
/** How it comes off, and what else to know, in one line each. */
export function comesOff({ asked, made, small }: CradleSaid): string {
  if (!asked) return small ? 'So small that support is very hard to take off. Better give it a flat back.' : 'Leans or hangs. Ours could hold it.';
  if (!made) return 'No room for ours without touching what shows.';
  const { necks, touches, sure, slicerToo } = made, tips = `${touches} ${touches === 1 ? 'tip' : 'tips'}`;
  return [
    ...(small ? ['Very hard to take off such a small part.'] : []),
    necks ? `Snap ${necks === 1 ? 'the thin neck' : `${necks} thin necks`}, then lift it off.` : touches ? 'Pull it away sideways.' : 'Lift it off.',
    ...(touches ? [`Touches a face that shows with ${tips}, as it would tip over without.`] : []),
    ...(sure ? [] : ['May let go early: watch this print.']),
    ...(slicerToo ? ['Bambu Studio supports the rest.'] : []),
  ].join(' ');
}
/** For small pieces that need none: one line for all of them. */
const flatWords = (flat: readonly AidedPart[]): string => `${flat.length === 1 ? flat[0]!.name : `${flat.length} small parts`} can lie flat without support. Turn ${flat.length === 1 ? 'it' : 'them'} in ${EDITOR_NAME}, under Prepare.`;
export function OwnSupport({ parts, disabled, onSet, onTest }: { parts: readonly AidedPart[]; disabled: boolean; onSet: (keys: readonly string[], on: boolean) => void; /** Saves the test piece for how support holds. */ onTest: () => void }) {
  const list = parts.filter((p) => p.said.can), off = list.filter((p) => !p.on && !p.said.small);
  const flat = parts.filter((p) => p.said.flat);
  if (!list.length) return flat.length ? <p className="print-hint" data-testid="lies-flat">{flatWords(flat)}</p> : null;
  return (
    <Group title="Our own support" testId="own-support" help={<HelpMark name="What is our own support?">{helpLines(
      'Solid support from the plate up, only under faces that are hidden once the parts are together. It keeps clear of faces that show.',
      'It stands on one wide foot with a brim, and thin necks hold the part. A part that would hold badly stands on it a little above the plate.',
      'Only a part that would tip over is also touched where it shows, by a few tips that are not joined to it.',
      'The test piece has blocks with letters, each held in another way: about 23 g and 70 minutes in PLA. It shows which way comes off cleanly.',
    )}</HelpMark>}>
      {off.length > 1 && <button type="button" className="btn" disabled={disabled} data-testid="own-support-all" onClick={() => onSet(off.map((p) => p.key), true)}>Use it for {list.every((p) => !p.on) && off.length === list.length ? `all ${off.length}` : `${off.length} parts`}</button>}
      <ul className="hold-rows">
        {list.map((p) => (
          <li key={p.key} data-testid="own-support-row" data-on={p.on} data-made={!!p.said.made}>
            <label className="check"><input type="checkbox" checked={p.on} disabled={disabled} data-testid="own-support-on" onChange={(e) => onSet([p.key], e.target.checked)} /> <span>{p.name}<span className="goes-note">{p.on === p.said.asked ? comesOff(p.said) : 'Working it out…'}</span></span></label>
          </li>
        ))}
      </ul>
      {flat.length > 0 && <p className="print-hint" data-testid="lies-flat">{flatWords(flat)}</p>}
      <p className="print-hint">Not yet proven by a print. <button type="button" className="link-btn" disabled={disabled} data-testid="own-support-test" onClick={onTest}>Save a test piece</button></p>
    </Group>
  );
}
