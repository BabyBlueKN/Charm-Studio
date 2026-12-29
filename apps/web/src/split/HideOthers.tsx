/** The switch for what else is on the screen while one part is cut (owner, 2026-12-28): the same one beside the tools and in the step Cut. */
import { HelpMark } from '../ui/HelpMark';
import { useCutTool } from './cutTool';
import { useModel } from './model';
import { showOthers, useOnlyPart } from './onlyPart';

export function HideOthers() {
  // Where a tool has just made two parts, there must be a third one to hide.
  const mine = useCutTool((s) => (s.kind !== null && s.step === 'done' ? 2 : 1)), several = useModel((m) => m.now.parts.length > mine), others = useOnlyPart((o) => o.others);
  if (!several) return null;
  return (
    <label className="check hide-others">
      <input type="checkbox" checked={!others} data-testid="hide-others" onChange={(e) => showOthers(!e.target.checked)} /> Hide the other parts while cutting{' '}
      <HelpMark name="What does hiding the other parts do?">While you cut, only the part you are cutting is on the screen. Afterwards all are back, except those you hid yourself.</HelpMark>
    </label>
  );
}
