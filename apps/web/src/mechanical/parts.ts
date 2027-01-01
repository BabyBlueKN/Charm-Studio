/** Mechanical parts of their own (W-86): put on the plate and changed. */
import { plateIndexOf } from '@charm-studio/catalog';
import { mat4 } from '@charm-studio/core';
import { geometryFor, usePrinting } from '../printing/printing';
import { lengths } from '../state/units';
import { gearMeasures, gearPair, fitMechanical, commands, isMirrored, mechBox, validateMechanical, worldMatrix, type GearPart, type HardwarePart, type MechanicalNode, type MechanicalPart } from '@charm-studio/document';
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
  const pair = gearPair(n.part, part);
  if (typeof pair === 'string') return pair;
  const other = pair.b ?? part;
  const at = besidePlace(pair.a ?? n.part, worldMatrix(docStore.project, n.id), other);
  if (typeof at === 'string') return at;
  // One step for Undo: the collar of the first gear and the second gear.
  setSelection([docStore.oneStep(() => {
    if (pair.a) commands.updateMechanical(docStore, n.id, pair.a);
    return commands.addMechanical(docStore, { part: other, transform: at });
  })]);
  if (pair.note) toast(lengths().text(pair.note), 'info');
  return null;
}

// Remember the requested dimensions only for this edit's immutable result.
// A new project or an unrelated replacement cannot inherit an old request.
const requested = new WeakMap<MechanicalPart, HardwarePart>();
export const hardwareInput = (part: HardwarePart): HardwarePart => requested.get(part) ?? part;

// No persistent pair links. Only compare upright gears at the working distance.
// Refuse the edit rather than silently changing the neighbouring (possibly locked) gear.
function collarConflict(n: MechanicalNode, gear: GearPart): string | null {
  if (gear.form !== 'wheel') return null;
  const project = docStore.project, geometry = geometryFor(project, usePrinting.getState().catalog);
  const center = (id: string) => {
    const m = worldMatrix(project, id);
    const [x, y, z] = mat4.transformPoint(m, [0, 0, 0]);
    const plate = plateIndexOf(geometry, { x0: x, x1: x, y0: y, y1: y }, project.printing.plates.length);
    return { x, y, z, plate, upright: m[10]! > 1 - 1e-8 };
  };
  const a = center(n.id);
  if (!a.upright || a.plate < 0) return null;
  const tip = gearMeasures(gear).tip;
  for (const other of Object.values(project.nodes)) {
    if (other.id === n.id || other.kind !== 'mechanical' || other.part.type !== 'gear') continue;
    const p = other.part;
    if (!p.hubHighMm && (!gear.hubHighMm || p.wideMm <= gear.wideMm)) continue;
    const b = center(other.id);
    if (!b.upright || b.plate !== a.plate || Math.abs(b.z - a.z) > 1e-5) continue;
    const distance = Math.hypot(a.x - b.x, a.y - b.y);
    // Avoid the tooth contact simulation for wheels that cannot reach each other.
    if (p.form === 'wheel' && distance > tip + gearMeasures(p).tip) continue;
    if (p.form === 'rack') {
      const [dx, dy] = mat4.transformDirection(worldMatrix(project, other.id), [0, 1, 0]);
      if (Math.abs((a.x - b.x) * dx + (a.y - b.y) * dy - distance) > 1e-5) continue;
    }
    const pair = gearPair(gear, p);
    if (typeof pair !== 'string' && !pair.note) continue;
    // If the collar cannot be trimmed at all, recover the spacing without collars.
    const spacing = typeof pair === 'string' ? gearPair({ ...gear, hubHighMm: 0 }, { ...p, hubHighMm: 0 }) : pair;
    if (typeof spacing === 'string' || Math.abs(distance - spacing.apartMm) > 1e-5) continue;
    return 'The collar would hit the other gear. Make the collar narrower or move the gears apart.';
  }
  return null;
}

export function changePart(n: MechanicalNode, raw: MechanicalPart, key?: string): string | null {
  const { part, note } = fitMechanical(raw);
  const wrong = validateMechanical(part);
  if (wrong) return wrong;
  if (part.type === 'gear') {
    const conflict = collarConflict(n, part);
    if (conflict) return conflict;
  }
  try {
    commands.updateMechanical(docStore, n.id, part, key);
    if (note) {
      const saved = docStore.project.nodes[n.id] as MechanicalNode;
      if (raw.type === 'bolt' || raw.type === 'nut') requested.set(saved.part, raw);
      toast(lengths().text(note), 'info');
    }
    return null;
  } catch (e) {
    const why = e instanceof Error ? e.message : String(e);
    toast(why, 'error');
    return why;
  }
}
