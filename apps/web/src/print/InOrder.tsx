/** The parts that may fall over or come off, the worst two by name and the others folded away: six names in a row are not believed (lead, 2026-12-29). Who is in danger is decided in safe.ts and hold.ts; here they are only put in order. */
import { useContext, useState, type ReactNode } from 'react';
import { dangerDefaults } from '@charm-studio/defaults';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { ShowPart, whyWords, type HeldPart } from './HoldCheck';
import { StandCheck, type WaysOut } from './StandCheck';
import { shakyWords, worstFirst, type ShakyPart } from './standWords';

/** `shaky`: what cannot stand; `weak`: what may come off the plate, said by `children`, which gets the keys that may be named. */
export function InOrder({ shaky, weak = [], ways, disabled, children }: { shaky: readonly ShakyPart[]; weak?: readonly HeldPart[]; ways: WaysOut; disabled: boolean; children?: (named: ReadonlySet<string>) => ReactNode }) {
  const show = useContext(ShowPart), [at, setAt] = useState<string | null>(null);
  const all = worstFirst<ShakyPart | HeldPart>([...shaky, ...weak]), named = new Set(all.slice(0, dangerDefaults.named).map((p) => p.key)), rest = all.slice(dangerDefaults.named);
  // One that was opened from the fold stays open until another is.
  return <>
    <StandCheck parts={shaky.filter((p) => named.has(p.key) || p.key === at)} at={at} onAt={setAt} ways={ways} disabled={disabled} />
    {children?.(named)}
    {rest.length > 0 && <details className="print-also" data-testid="also-slim">
      <summary>Also slim: {rest.length} more</summary>
      <p>The worst comes first. <HelpMark name="Why in this order?" testId="also-why">{helpLines(
        'First come parts like one you said moved or came loose. Then the tallest for the little it stands on, and the one with the thinnest piece that starts in the air and grows by itself.',
        'The order is a guess until more prints are answered: say after a print how it came out, under Inventory.',
      )}</HelpMark></p>
      <ul>{rest.map((p) => <li key={p.key}>
        {'risk' in p ? `${shakyWords(p)}${p.before ? ` ${p.before}` : ''}` : whyWords(p)}{' '}
        {'risk' in p ? <button type="button" className="link-btn" disabled={disabled} data-testid="also-open" onClick={() => { setAt(p.key); show?.(p.part); }}>What to do</button> : show && <button type="button" className="link-btn" data-testid="also-show" onClick={() => show(p.part)}>Show it</button>}
      </li>)}</ul>
    </details>}
  </>;
}
