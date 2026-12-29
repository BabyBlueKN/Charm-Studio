/** Supports of ours that came with a design: said once, with a way to be rid of them, and which small parts keep them. */
import { smallWithOurs, partNamed, stillOurs, useModel } from './model';
import { withoutOurs } from './inkChoice';
import { SMALL_KEPT } from './holdWords';

/** A design from when the app put its own supports under parts by itself. One step to undo. */
export function StillOurs({ disabled }: { disabled: boolean }) {
  const s = useModel();
  if (!stillOurs(s)) return null;
  return (
    <p className="hint print-hint" role="status" data-testid="still-ours">
      This design still has our supports. <button type="button" className="link-btn" disabled={disabled || !!s.busy} data-testid="still-ours-drop" onClick={() => withoutOurs(false)}>Use Bambu Studio’s</button>
    </p>
  );
}
/** The small parts that have ours all the same. */
export function SmallKept() {
  const s = useModel(), names = smallWithOurs(s).map((key) => partNamed(s, s.now.parts.find((p) => p.key === key)!));
  return names.length ? <p className="print-hint" data-testid="small-kept">{names.join(', ')}: {SMALL_KEPT[0]!.toLowerCase() + SMALL_KEPT.slice(1)}</p> : null;
}
