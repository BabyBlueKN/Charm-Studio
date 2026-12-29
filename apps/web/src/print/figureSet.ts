/** Figures whose parts are printed together with those of the figure in view, so that a filament they share is one object on the plates (owner, 2026-12-28). As long as the page is open: their parts wait in the export worker. */
import { create } from 'zustand';
import { keepFigureInWorker, loseFigureInWorker } from '../export/client';
import type { SetAsk } from '../export/figureSet';

export interface KeptFigure { subject: string; name: string; parts: number }
export const useFigureSet = create<{ list: readonly KeptFigure[] }>(() => ({ list: [] }));
/** The others: a figure in view is there with its parts as they are now. */
export const othersOf = (list: readonly KeptFigure[], subject: string): readonly KeptFigure[] => list.filter((f) => f.subject !== subject);
export const askSet = (list: readonly KeptFigure[], subject: string, which: SetAsk['which'] = 'all'): { set?: SetAsk } => (othersOf(list, subject).length ? { set: { not: subject, which } } : {});
export async function keepFigure(job: Parameters<typeof keepFigureInWorker>[0]): Promise<boolean> {
  const parts = await keepFigureInWorker(job);
  if (!parts) return false;
  useFigureSet.setState((s) => ({ list: [...othersOf(s.list, job.subject), { subject: job.subject, name: job.name, parts }] }));
  return true;
}
export function loseFigure(subject: string): void {
  useFigureSet.setState((s) => ({ list: othersOf(s.list, subject) }));
  void loseFigureInWorker(subject);
}
