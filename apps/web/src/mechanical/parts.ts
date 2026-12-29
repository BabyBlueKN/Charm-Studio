/** Mechanical parts of their own (W-86): put on the plate and changed. */
import { commands, isMirrored, mechBox, validateMechanical, worldMatrix, type GearPart, type MechanicalNode, type MechanicalPart } from '@charm-studio/document';
import { freePlace, setSelection } from '../state/actions';
import { docStore, toast } from '../state/app';
import { besidePlace } from './choices';

export async function addPart(part: MechanicalPart, mirrored = false): Promise<void> {
  const { size, middle } = mechBox(part), place = await freePlace(size);
  if (!place) return;
  setSelection([commands.addMechanical(docStore, { part, transform: { position: [place[0] - middle[0], place[1] - (mirrored ? -middle[1] : middle[1]), place[2]], rotation: [0, 0, 0], mirror: [false, mirrored, false] } })]);
}

/** A second gear with room round it, to print. The teeth of a mirrored gear lean the other way, so its second one is mirrored too. */
export const addApart = (n: MechanicalNode, part: GearPart): Promise<void> => addPart(part, part.slant !== 'straight' && isMirrored(docStore.project.nodes, n.id));

/** A second gear where it runs with the first. */
export function addBeside(n: MechanicalNode, part: GearPart): string | null {
  if (n.part.type !== 'gear') return null;
  const at = besidePlace(n.part, worldMatrix(docStore.project, n.id), part);
  if (typeof at === 'string') return at;
  setSelection([commands.addMechanical(docStore, { part, transform: at })]);
  return null;
}

export function changePart(n: MechanicalNode, part: MechanicalPart, key?: string): string | null {
  const wrong = validateMechanical(part);
  if (wrong) return wrong;
  try { commands.updateMechanical(docStore, n.id, part, key); return null; } catch (e) { const why = e instanceof Error ? e.message : String(e); toast(why, 'error'); return why; }
}
