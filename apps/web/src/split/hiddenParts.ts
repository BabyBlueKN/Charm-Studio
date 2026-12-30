/** Which parts are not on the screen now: for the view, and for the small pictures of it from six sides. */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useCutTool } from './cutTool';
import { useModel } from './model';
import { outOfTheWay, useOnlyPart } from './onlyPart';

/** `away`: out of the way while another part is cut. `hidden`: those, and the ones hidden by hand. */
export function useHiddenParts(): { away: string[]; hidden: string[] } {
  const { now, byHand, part } = useModel(useShallow((s) => ({ now: s.now, byHand: s.hidden, part: s.dots?.part ?? s.plan?.part ?? s.choice?.part ?? (s.drawing || s.dividing || s.plane ? s.selected : null) })));
  const tool = useCutTool(useShallow((s) => ({ kind: s.kind, step: s.step, part: s.part, made: s.made }))), others = useOnlyPart((s) => s.others);
  const away = useMemo(() => outOfTheWay(now.parts.map((p) => p.key), { tool, part, others }), [now, tool, part, others]), hidden = useMemo(() => [...new Set([...byHand, ...away])], [byHand, away]);
  return { away, hidden };
}
