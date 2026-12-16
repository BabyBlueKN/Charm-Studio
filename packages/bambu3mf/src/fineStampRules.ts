/** Which stamps the two-nozzle recipe (fineStamps.ts) fits. Apart from the writer, so a page can ask without loading it. */
import { fineStampDefaults as F } from '@charm-studio/defaults';
import type { Project } from '@charm-studio/document';

export const TOL = 0.01;

/** The visible stamps of a project, the only parts this job prints. */
export const stampsOf = (project: Project): string[] =>
  project.rootIds.filter((id) => {
    const n = project.nodes[id];
    return !!n && n.visible && n.kind === 'stamp';
  });

/** Why a stamp cannot use this recipe, or null. It is proven for one shape only: 4 mm backing with 3 mm raised details. */
export function fineStampProblem(project: Project, id: string): string | null {
  const n = project.nodes[id];
  if (!n || n.kind !== 'stamp') return 'This part is not a stamp.';
  const s = n.settings;
  if (s.mode !== 'deboss') return `"${n.name}" has its picture cut in. This file needs a raised picture.`;
  if (Math.abs(s.backingMm - F.backingMm) > TOL || Math.abs(s.detailMm - F.detailMm) > TOL)
    return `"${n.name}" is ${s.backingMm} mm thick under a ${s.detailMm} mm picture. This file needs ${F.backingMm} mm and ${F.detailMm} mm.`;
  const [rx, ry] = n.transform.rotation;
  if (Math.abs(rx % 360) > 1e-6 || Math.abs(ry % 360) > 1e-6 || n.transform.mirror[2]) return `"${n.name}" must lie flat, with the picture up.`;
  if (n.features?.some((f) => !f.suppressed && (f.kind === 'shell' || (f.kind === 'linearPattern' && f.axis === 'z')))) return `"${n.name}" has a change that alters its height.`;
  return null;
}
