/** "Will it hold on the plate?" (W-65): each part's first layer against its height, and one button that gives the weak ones what they need. */
import type { Hold } from '@charm-studio/bambu3mf';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { Problem } from '../ui/Problem';
import { Group } from './parts';

/** `feet`: whether a joined foot can be made for it: only a figure's parts have a place for one. */
export interface HeldPart { key: string; name: string; hold: Hold; feet: boolean }
export const weakOf = (parts: readonly HeldPart[]): HeldPart[] => parts.filter((p) => !p.hold.fine);
/** Those that something can still be added to. */
export const helpable = (weak: readonly HeldPart[]): HeldPart[] => weak.filter((p) => !p.hold.has.brimMm || (p.feet && p.hold.need === 'foot' && !p.hold.has.foot));
const listed = (names: readonly string[]): string => (names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? '');
export const weakWords = (weak: readonly HeldPart[]): string => `${listed(weak.map((p) => p.name))} may come off the plate while printing.`;
/** What the button does, in its own words. */
export const fixWords = (weak: readonly HeldPart[]): string => (weak.some((p) => p.hold.need === 'foot' && p.feet) ? (weak.some((p) => p.hold.need === 'brim' || !p.feet) ? 'Add brims and joined feet' : `Add a brim and a joined foot${weak.length > 1 ? ' to each' : ''}`) : weak.length > 1 ? 'Add a brim to each' : 'Add a brim');
const size = ({ areaMm2, heightMm }: Hold): string => `${Math.round(areaMm2)} mm² for ${Math.round(heightMm)} mm of height`;
const has = ({ has: { brimMm, foot } }: Hold): string => (foot && brimMm ? `a joined foot and a brim of ${brimMm} mm` : foot ? 'a joined foot' : brimMm ? `a brim of ${brimMm} mm` : '');

export function HoldCheck({ parts, disabled, onFix, onRemove }: { parts: readonly HeldPart[]; disabled: boolean; onFix: (weak: readonly HeldPart[]) => void; /** Takes brim and foot of a part away. */ onRemove?: (key: string) => void }) {
  const weak = weakOf(parts), can = helpable(weak), helped = parts.filter((p) => p.hold.fine && p.hold.need !== 'ok');
  if (!parts.length) return null;
  return (
    <Group title="Will it hold on the plate?" testId="hold-check" help={<HelpMark name="Will it hold on the plate? How is that worked out?">{helpLines(
      'We measure what each part has on the plate in its first layer, and how tall it is. A tall part on little is pulled off by the nozzle.',
      'A brim is one thin layer round the part. A joined foot is a sheet of two layers round all places where it stands. Peel or cut both off after printing.',
      'The limits come from one real print that came off and are careful guesses. Not yet proven by a print.',
    )}</HelpMark>}>
      {weak.length > 0 ? <Problem severity="warning" testId="hold-weak" message={weakWords(weak)}>{can.length > 0 ? <button type="button" className="btn" disabled={disabled} data-testid="hold-fix" onClick={() => onFix(can)}>{fixWords(can)}</button> : 'A brim alone may not be enough. Lay it on a wider side.'}</Problem>
        : <p className="print-hint" data-testid="hold-fine">{helped.length ? 'Every part has what it needs.' : parts.length > 1 ? 'Every part stands on enough.' : 'It stands on enough.'}</p>}
      {(weak.length > 0 || helped.length > 0) && (
        <ul className="hold-rows">
          {[...weak, ...helped].map((p) => (
            <li key={p.key} data-testid="hold-row" data-need={p.hold.need} data-fine={p.hold.fine}>
              <span>{p.name}<span className="goes-note">{size(p.hold)}{has(p.hold) && `, has ${has(p.hold)}`}</span></span>
              {onRemove && has(p.hold) && <button type="button" className="link-btn" disabled={disabled} aria-label={`Remove what holds ${p.name}`} data-testid="hold-remove" onClick={() => onRemove(p.key)}>Remove</button>}
            </li>
          ))}
        </ul>
      )}
    </Group>
  );
}

/** Colours of a part in many tiny loops: better as pieces of their own. */
export function TinyWarning({ parts }: { parts: readonly { name: string; colours: readonly string[] }[] }) {
  if (!parts.length) return null;
  return <Problem severity="warning" testId="tiny-colours" message={`${listed(parts.map((p) => `${p.colours.join(' and ')} on ${p.name}`))}: thin stripes or spots like this may print with holes and blobs.`}>Cut them out as parts of their own in 3D Splitter, and press them in.</Problem>;
}
