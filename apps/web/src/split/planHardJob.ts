/** How much of each part of a plan would catch, as the model's worker finds it (`HardParts`). The ways off are kept with the model, so that another plan of it takes a moment. */
import { HardParts, ownersOf, type HardSizes, type TriMesh } from '@charm-studio/mesh';
import { maskOf } from './planShape';

type Mesh = TriMesh & { source: Int32Array };
const ready = new WeakMap<Mesh, HardParts>();

/** For each part of the plan the share of its skin that is in the way, whichever way it comes off; null without skin. `pause`: called in between, so that other work goes on. */
export async function planHard(mesh: Mesh, objects: readonly string[], sizes: HardSizes, pause: () => Promise<void>): Promise<(number | null)[]> {
  let hard = ready.get(mesh);
  if (!hard) ready.set(mesh, (hard = new HardParts(mesh, sizes)));
  while (hard.step()) await pause();
  return hard.catches(ownersOf(objects.map((o) => (o ? maskOf(mesh, o) : null)), mesh.source.length), objects.length);
}
