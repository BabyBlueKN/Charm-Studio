/** Only the part that is being cut is on the screen (owner, 2026-12-28; W-76). Only the view: what was hidden by hand is neither shown nor forgotten. */
import { create } from 'zustand';
import type { ToolKind, ToolStep } from './cutTool';

const KEY = 'charm-studio:splitter-hide-others';
/** As it was chosen last in this browser: they are hidden until somebody says otherwise. */
function usualOthers(): boolean {
  try { return localStorage.getItem(KEY) === 'off'; } catch { return false; }
}
/** The switch "Hide the other parts while cutting", beside a tool and in the step Cut. `others`: they stay on the screen. */
export const useOnlyPart = create<{ others: boolean }>(() => ({ others: usualOthers() }));
export function showOthers(others: boolean): void {
  useOnlyPart.setState({ others });
  try { localStorage.setItem(KEY, others ? 'off' : 'on'); } catch { /* kept until the page is closed */ }
}

export interface AtWork {
  tool: { kind: ToolKind | null; step: ToolStep; part: string | null; made: { piece: string; body: string } | null };
  /** The part that an object is chosen on, or that dots, a line across it, a straight cut or a plan are on. In the first step of a tool it goes before the tool's own: dots can be begun on another part. */
  part: string | null;
  others: boolean;
}
/** The parts that are out of the way for now. Once it is cut, both pieces are there, so that the joint is seen. */
export function outOfTheWay(parts: readonly string[], { tool, part, others }: AtWork): string[] {
  if (others) return [];
  const at = tool.kind === null ? [part] : tool.step === 'done' && tool.made ? [tool.made.piece, tool.made.body] : [(tool.step === 'choose' && part) || tool.part], here = parts.filter((k) => at.includes(k));
  return here.length ? parts.filter((k) => !here.includes(k)) : [];
}
