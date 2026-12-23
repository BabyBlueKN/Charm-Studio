import type { PartMesh } from '@charm-studio/bambu3mf';
import type { Project } from '@charm-studio/document';

/** Puts the filament of every painted triangle on the meshes that are saved. */
export function paintMeshes(project: Project, meshes: Iterable<readonly [string, PartMesh]>): void {
  for (const [id, mesh] of meshes) {
    const node = project.nodes[id];
    if (node?.kind !== 'mesh' || !node.paint) continue;
    const slots = node.paint.colours.map(c => project.printing.filaments.findIndex(f => f.id === c.filamentId) + 1);
    if (slots.some(n => !n)) throw Error('Choose a filament for each colour on ' + node.name + '.');
    if (slots.some(n => n > 16)) throw Error('Choose one of the first 16 filaments for each colour on ' + node.name + '.');
    if (node.paint.of.length !== mesh.indices.length / 3) throw Error('The triangles changed on ' + node.name + '.');
    const paint = new Uint8Array(node.paint.of.length);
    for (let t = 0; t < paint.length; t++) paint[t] = slots[parseInt(node.paint.of[t]!, 16)]!;
    mesh.paint = paint;
  }
}
