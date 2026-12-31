/** The tiny parts of a figure in a file of their own, for a fine nozzle: one colour after another, or layer by layer where a part has several. On by itself (owner, 2026-12-28). */
import type { Spool } from '@charm-studio/catalog';
import { tinyFileDefaults } from '@charm-studio/defaults';
import type { MoreFilament } from '../export/shownPart';
import { HelpMark, helpLines } from '../ui/HelpMark';
import { costTime } from './costs';
import { GoesWhere, type Loaded } from './GoesWhere';
import { listed } from './HoldCheck';
import type { Part, Sharing } from './TwoPrinters';

/** At the save button: why there are two files, and the way back to one. The choice itself is further up, where one may not have been yet. */
export function TinyNote({ sharing: s, parts, disabled }: { sharing: Sharing; parts: readonly Part[]; disabled: boolean }) {
  const tiny = parts.filter((p) => p.tiny);
  if (!s.fine || s.files < 2 || !tiny.length) return null;
  return (
    <p className="print-hint" data-testid="tiny-note">
      {tiny.length > 2 ? `${tiny.length} tiny parts print` : `${listed(tiny.map((p) => p.name))} ${tiny.length > 1 ? 'print' : 'prints'}`} from a second file, with a {tinyFileDefaults.nozzleMm} mm nozzle.{' '}
      <button type="button" className="link-btn" disabled={disabled} data-testid="tiny-one" onClick={() => s.choose({ fine: false })}>Use one file</button>
    </p>
  );
}

export function TinyFile({ sharing: s, parts, can, printer, loadedOf, disabled }: { sharing: Sharing; parts: readonly Part[]; /** There are tiny parts and others, and the printer has the nozzle. */ can: boolean; printer: string; loadedOf: (given: readonly number[], more?: readonly MoreFilament[], contact?: Spool | null) => Loaded[]; disabled: boolean }) {
  if (!can) return null;
  const tiny = parts.filter((p) => p.tiny);
  return (
    <div className="tiny-file" data-testid="tiny-file">
      <label className="check"><input type="checkbox" checked={s.fine} disabled={disabled} data-testid="tiny-on" onChange={(e) => s.choose({ fine: e.target.checked })} /> Tiny parts in their own file, {tinyFileDefaults.nozzleMm} mm nozzle <HelpMark name="Why a file of their own?">{helpLines(
        `${listed(tiny.map((p) => p.name))}: a fine nozzle draws small colors more cleanly.`,
        'A plate can only be printed with one size of nozzle. Print the other file first or last, and change the nozzle in between.',
        'Each color is one object, and one is printed after another.',
      )}</HelpMark></label>
      {s.fine && (s.problem ? <p className="print-hint" role="alert">{s.problem}</p> : !s.now ? <p className="print-hint" role="status">Making both files ready…</p> : ([0, 1] as const).map((k) => {
        const share = s.now![k], cost = share?.cost;
        return share && cost && (
          <section key={k} className="two-side" aria-label={s.label(k)} data-testid="tiny-side">
            <h3>{s.label(k)}<span className="goes-note">{'problem' in cost ? cost.problem : costTime(cost)}</span></h3>
            {!('problem' in cost) && <GoesWhere printer={printer} plates={share.plates} filaments={loadedOf(share.given, share.more, s.contacts[k]?.roll ?? null)} outside={share.outside} disabled={disabled} inside />}
          </section>
        );
      }))}
    </div>
  );
}
