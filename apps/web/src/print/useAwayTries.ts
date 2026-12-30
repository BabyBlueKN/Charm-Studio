/** Which colors are worth a full estimate on a plate of their own (W-70d): asked of the worker that holds the parts. */
import { useEffect, useState } from 'react';
import { lessChangingDefaults } from '@charm-studio/defaults';
import { figureColoursInWorker } from '../export/client';
import { awayChoices } from '../printing/colorAway';

/** `parts`: those that have it, by their place among the held ones. */
export interface AwayTry { filament: number; parts: readonly number[] }
const NONE: readonly AwayTry[] = [];
/** `only`: which of the held parts are on the plates. */
export function useAwayTries({ on, key, only }: { on: boolean; key: string | null; only: readonly number[] }): readonly AwayTry[] {
  const [found, setFound] = useState<{ of: string; list: readonly AwayTry[] }>({ of: '', list: NONE }), asked = on && key && only.length > 1 ? `${key} ${only.join()}` : '';
  useEffect(() => {
    if (!asked) return;
    let gone = false;
    void figureColoursInWorker(key!, false).then((all) => {
      if (gone || !all) return;
      const used = only.map((i) => all[i] ?? []);
      setFound({ of: asked, list: awayChoices(used, lessChangingDefaults.aways).map((filament) => ({ filament, parts: only.filter((_, i) => used[i]!.length > 1 && used[i]!.includes(filament)) })) });
    }).catch(() => { /* No hint then; the page says itself when the plates cannot be made. */ });
    return () => { gone = true; };
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  return found.of === asked ? found.list : NONE;
}
