/** Gloves that were turned at their seam by Part two hands: nobody may print them and think that they fit. Light, as the print check reads it too. */
import { create } from 'zustand';
import type { NodeId, Project } from '@charm-studio/document';

/** The figure, with the shape it had before. */
export const useSeam = create<{ turned: { id: NodeId; was: string } | null }>(() => ({ turned: null }));
export const SEAM = 'The gloves were turned to part the hands, so their seam does not fit the arms any more. Do not print them like this: the joint has to be made again.';
/** Whether that figure is in the design and its seam is off. After Undo it has its old shape, and fits again. */
export const seamOff = (p: Project, turned = useSeam.getState().turned): boolean => { const n = turned && p.nodes[turned.id]; return n?.kind === 'mesh' && n.positions !== turned!.was; };
