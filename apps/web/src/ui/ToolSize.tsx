/** The size of the Eraser and of Push in the 2D view: one slider at the top, with the size itself beside it (owner, 2026-12-23). */
import { useId } from 'react';
import { workspaceDefaults } from '@charm-studio/defaults';
import { useLengths } from '../state/units';

export type SizedTool = 'erase' | 'push';
/** Widths in mm, as last chosen: they stay when the picture is closed and opened again. */
const last: Record<SizedTool, number> = { erase: workspaceDefaults.eraserMm.start, push: workspaceDefaults.pushMm.start };
export const lastSizes = (): Record<SizedTool, number> => ({ ...last });

/** Keys that move the slider; all others belong to the picture. */
const MINE = /^(Arrow|Page|Home$|End$)/;

export function ToolSize({ tool, mm, onSize, onHold, onDone }: {
  tool: SizedTool; mm: number; onSize: (mm: number) => void;
  /** While the slider is held or has the keyboard, the picture shows how large that is. */
  onHold: (on: boolean) => void;
  /** Let go with the pointer: the picture gets the keyboard back. */
  onDone: () => void;
}) {
  const id = useId(), L = useLengths(), { min, max, step } = tool === 'erase' ? workspaceDefaults.eraserMm : workspaceDefaults.pushMm;
  return (
    <span className="art-tool-size">
      <label htmlFor={id}>{tool === 'erase' ? 'Eraser size' : 'Push size'}</label>
      <input id={id} type="range" min={min} max={max} step={step} value={mm} aria-valuetext={L.len(mm)} data-testid={`artwork-${tool}-size`}
        onKeyDown={(e) => { if (MINE.test(e.key)) e.stopPropagation(); }}
        onFocus={() => onHold(true)} onBlur={() => onHold(false)} onPointerDown={() => onHold(true)}
        onChange={(e) => { last[tool] = e.target.valueAsNumber; onSize(last[tool]); }}
        onPointerUp={() => { onHold(false); onDone(); }} />
      <output htmlFor={id}>{L.len(mm)}</output>
    </span>
  );
}
