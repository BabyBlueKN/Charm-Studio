/** Keep pieces of a picture together, take them apart again, or make one piece of them. */
import { Group, SquaresUnite, Ungroup } from 'lucide-react';
import type { CookieDesign } from '@charm-studio/document';
import { mergePieces, setPiecesGrouped } from '../state/artwork';
import { groupChoices } from '../state/design';

export function GroupButtons({ stampId, design, ids, disabled, merge = false }: { stampId: string; design: CookieDesign; ids: readonly string[]; disabled: boolean; merge?: boolean }) {
  const can = groupChoices(design, ids);
  return (
    <>
      {can.group && <button type="button" className="btn" disabled={disabled} title="Choose and move them together. They stay separate pieces." data-testid="piece-group" onClick={() => setPiecesGrouped(stampId, ids, true)}><Group aria-hidden /> Group</button>}
      {can.ungroup && <button type="button" className="btn" disabled={disabled} title="Choose each piece by itself again" data-testid="piece-ungroup" onClick={() => setPiecesGrouped(stampId, ids, false)}><Ungroup aria-hidden /> Ungroup</button>}
      {merge && can.merge && <button type="button" className="btn" disabled={disabled} title="Make one piece of them. It gets the depth of the first one." data-testid="piece-merge" onClick={() => mergePieces(stampId, ids)}><SquaresUnite aria-hidden /> Merge</button>}
    </>
  );
}
