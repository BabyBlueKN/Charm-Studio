/**
 * Save on the Print page looks at the layers first (W-65): every plate of every file. Nothing found: the very bytes that were looked at are saved, without
 * another press. Something found: that is said first, with what puts it right, and "Save anyway". Where they cannot be looked at, the file is saved
 * and it is said that it was not checked. A result counts only for exactly the same choices.
 */
import { useEffect, useState } from 'react';
import { WandSparkles } from 'lucide-react';
import type { Made } from '../printing/madeFiles';
import type { SliceProblem } from '../printing/sliceClient';
import { sameOf, showLayers, useLayers, type LayersSource } from './layers';
import { useLookFixes, type PostFix } from './lookFixes';
import { holdsUp, type Held } from './looks';

/** Why a file goes out unlooked at: "This file was not checked: …". */
const CANNOT: Partial<Record<SliceProblem, string>> = {
  'too-big': 'it is too large to look at here', 'too-long': 'it took longer than ten minutes', 'too-much': 'it has more lines than can be looked at here',
  'not-a-project': 'it has something that cannot be worked out in the background', 'starts-programs': 'its settings start other programs', failed: 'its layers could not be fetched',
};
/** These wait for a word first: another try may help, or Bambu Studio will not print it either. */
const WAITS: Partial<Record<SliceProblem | 'stopped', string>> = {
  stopped: 'The check was stopped, so nothing is saved yet.', busy: 'Another print is being worked out, so this one was not checked and is not saved yet.', 'not-sliced': 'Bambu Studio could not work out the layers. It will say why when you open the file there.',
};
export interface CheckedSave {
  /** Save was pressed; or a file waits for "Save anyway". */
  press: () => void;
  checking: boolean;
  /** The file waits: for what was found, or why there is no answer. */
  held: { found: Held[]; says: string | null; /** Parts that cannot stand while they print, in words. */ risky?: readonly string[] } | null;
  /** Of the file that was saved last, while nothing has changed since. */
  unchecked: string | null;
}
/** `source`: null where this has no layers. `save`: saves these very files, or makes them. `onFound`: with the worst. */
export function useCheckedSave({ source, plates, own, save, risky = [], onFound }: { /** What cannot stand while it prints, known without any layers: said first, on every computer. */ risky?: readonly string[] | undefined; source: LayersSource | null; plates: readonly { key: string; name: string }[]; own: boolean | undefined; save: (made: Made | null) => void; onFound: (worst: Held) => void }): CheckedSave {
  const { there, run, kept, ask, unchecked } = useLayers(), of = source?.of ?? null, fresh = !!kept && !!of && sameOf(of, kept.of), mine = !!ask && !!of && sameOf(of, ask.of);
  const found = fresh ? holdsUp(plates.flatMap((p) => { const sliced = kept.plates.get(p.key); return sliced ? [{ ...p, sliced }] : []; }), own) : [], missing = fresh && plates.some((p) => !kept.plates.has(p.key));
  const finish = (made: Made | null, why: string | null): void => { useLayers.setState({ ask: null, unchecked: why === null ? null : { of, why } }); save(made); };
  const decide = (): void => {
    if (found.length) { useLayers.setState({ ask: { of: of!, phase: 'held' } }); onFound(found[0]!); } else finish(kept!.made, missing ? 'a plate of it has no layers' : null);
  };
  useEffect(() => {
    // Once for each press, also when this runs twice.
    if (!ask || run || useLayers.getState().ask !== ask) return;
    if (!mine) useLayers.setState({ ask: null });
    else if (ask.phase === 'done') { if (fresh) decide(); else useLayers.setState({ ask: null }); }
    else if (ask.phase === 'cannot') finish(null, ask.why ?? CANNOT.failed!);
  }, [ask, run, mine, fresh]); // eslint-disable-line react-hooks/exhaustive-deps
  // Said once for the same parts: "Save anyway" goes on to the layers.
  const [asked, setAsked] = useState<{ key: string; passed: boolean } | null>(null), key = risky.join('\n'), shaky = !!key && asked?.key === key && !asked.passed;
  const held = shaky ? { found: [], says: null, risky } : mine && !run && ask.phase === 'held' ? { found, says: ask.why ?? null } : null;
  const press = (): void => {
    if (key && asked?.key !== key) return setAsked({ key, passed: false });
    if (shaky) setAsked({ key, passed: true });
    if (held && !shaky) return finish(fresh ? kept.made : null, held.says && 'the check did not finish');
    if (fresh) return decide();
    if (!source) return finish(null, 'there are no layers to look at');
    if (there === false) return finish(null, 'that needs the computer with Bambu Studio');
    const now = { of: source.of, phase: 'checking' as const };
    useLayers.setState({ ask: now, unchecked: null });
    void showLayers(source, {}, true).then((end) => useLayers.setState((s) => {
      if (s.ask !== now) return s;
      const waits = WAITS[end as SliceProblem];
      return { ask: end === 'nothing' ? null : { of: now.of, ...(end === 'done' ? { phase: 'done' } : waits ? { phase: 'held', why: waits } : { phase: 'cannot', why: end === 'not-there' ? 'that needs the computer with Bambu Studio' : CANNOT[end as SliceProblem] ?? CANNOT.failed! }) }, ...(end !== 'done' && { problem: null }) };
    }));
  };
  return { press, checking: mine && !held, held, unchecked: unchecked && sameOf(of ?? [], unchecked.of ?? []) && (!!of || !unchecked.of) ? unchecked.why : null };
}

const FEW = 2;
/** Over the button, instead of saving. `subject`, `post`, `keyOf`: as in the list of a plate. */
export function SaveHeld({ held, several, subject, post, keyOf, onLay }: { /** Lays every part for the best print; missing where that was done already. */ onLay?: (() => void) | undefined; held: NonNullable<CheckedSave['held']>; several: boolean; subject: string; post?: PostFix | undefined; keyOf?: ((part: string) => string | undefined) | undefined }) {
  const fixes = useLookFixes(subject, post, keyOf), { found, says, risky = [] } = held;
  return (
    <section className="save-held" role="alert" aria-label="Before it is saved" data-testid="save-held">
      <strong>{says ?? 'Not saved yet: look at this first'}</strong>
      {risky.length > 0 && <ul>{risky.slice(0, FEW).map((t) => <li key={t} data-testid="save-risky"><span>{t}</span></li>)}</ul>}
      {risky.length > FEW && <p>And {risky.length - FEW} more.</p>}
      {risky.length > 0 && onLay && <button type="button" className="btn" data-testid="save-lay" onClick={onLay}><WandSparkles aria-hidden /> Position for me</button>}
      {found.length > 0 && <ul>{found.slice(0, FEW).map(({ row, plate, name, key }) => { const fix = fixes(row, plate); return (
        <li key={`${key} ${row.key}`} data-testid="save-found" data-kind={row.kind}><span>{several ? `${name}: ` : ''}{row.line}</span>{fix && 'run' in fix && <button type="button" className="btn" data-testid="save-fix" onClick={fix.run}>{fix.label}</button>}</li>
      ); })}</ul>}
      {found.length > FEW && <p>And {found.length - FEW} more in the lists above.</p>}
    </section>
  );
}
