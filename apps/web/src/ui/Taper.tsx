/** How much the sides of a stamp's lines slope: with the other settings of the lines (owner, 2026-12-24). One value for the whole stamp. */
import { commands, type StampNode } from '@charm-studio/document';
import { docStore } from '../state/app';
import { NumberField } from './NumberField';

/** `all`: shown where pieces are chosen, so it says that it goes for all lines. */
export function Taper({ stamp, locked, all = false }: { stamp: StampNode; locked: boolean; all?: boolean }) {
  return (
    <NumberField label="Taper" description={`How much the sides of the lines slope, so that the dough lets go. More makes the lines wider at the foot; the tops stay as drawn.${all ? ' It is the same for all lines of this stamp.' : ''}`}
      value={stamp.settings.draftDeg} unit="deg" min={0} max={30} step={0.5} slider={[0, 15]} disabled={locked} testId="stamp-draftDeg"
      onCommit={(v) => { try { commands.setStampSettings(docStore, stamp.id, { draftDeg: v }); } catch (e) { return e instanceof Error ? e.message : String(e); } }} />
  );
}
