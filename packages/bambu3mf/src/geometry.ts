import { strToU8, zipSync } from 'fflate';
import { charmProcessTargets } from '@charm-studio/defaults';
import type { Project } from '@charm-studio/document';
import { appendTriangles, xmlEscape, type Mesh } from './writer';

const label = 'GEOMETRY ONLY / NATIVE PRESET REQUIRED';

interface Colour { name: string; hex: string }
interface Part { name: string; mesh: Mesh; colour?: Colour | null }

/**
 * The filament the owner picked for a part, as a plain 3MF colour (owner, 2026-12-20). As on screen and in
 * the full export, a part without one of its own uses the first filament. With no filament picked at all,
 * no colour is written.
 */
export function colourOf(project: Project, id: string): Colour | null {
  const n = project.nodes[id];
  const list = project.printing.filaments;
  const slot = (n?.filamentId ? list.find((f) => f.id === n.filamentId) : undefined) ?? list[0];
  if (!slot || !/^#[0-9a-f]{6}$/i.test(slot.hex)) return null;
  return { name: `${slot.name} ${slot.colourName}`.trim(), hex: slot.hex.toUpperCase() };
}

function coreModel(parts: Part[]) {
  const out = ['<?xml version="1.0" encoding="UTF-8"?><model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="millimeter" xml:lang="en-US"><metadata name="Title">', label, '</metadata><resources>'];
  const items: string[] = [];
  // One base material per picked colour, written before the objects that use it.
  const colours: Colour[] = [];
  const indexOf = (c: Colour) => { const i = colours.findIndex((x) => x.hex === c.hex && x.name === c.name); return i >= 0 ? i : colours.push(c) - 1; };
  const pick = parts.map((p) => (p.colour ? indexOf(p.colour) : -1));
  const materials = parts.length + 1;
  if (colours.length) out.push(`<basematerials id="${materials}">`, ...colours.map((c) => `<base name="${xmlEscape(c.name)}" displaycolor="${c.hex}FF"/>`), '</basematerials>');
  for (const [index, { mesh, name }] of parts.entries()) {
    const id = index + 1;
    const { positions, indices } = mesh;
    if (!indices.length || indices.length % 3 || positions.length % 3) throw new Error('Invalid mesh size');
    for (let i = 0; i < positions.length; i++) if (!Number.isFinite(positions[i])) throw new Error('Invalid vertex');
    for (let i = 0; i < indices.length; i++) {
      const v = indices[i]!;
      if (!Number.isInteger(v) || v < 0 || v >= positions.length / 3) throw new Error('Invalid triangle index');
    }
    const own = pick[index]! >= 0 ? ` pid="${materials}" pindex="${pick[index]}"` : '';
    out.push(`<object id="${id}" type="model" name="${xmlEscape(name)}"${own}><mesh><vertices>`);
    appendTriangles(out, mesh);
    out.push('</triangles></mesh></object>');
    items.push(`<item objectid="${id}"/>`);
  }
  out.push('</resources><build>', items.join(''), '</build></model>');
  return zipSync({
    '[Content_Types].xml': strToU8('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(out.join('')),
  });
}

/** The shapes of some parts as one 3MF: exact export coordinates, no print settings. */
export const shapesFile = (project: Project, meshes: readonly [string, Mesh][]): Uint8Array => coreModel(meshes.map(([id, mesh]) => ({ name: project.nodes[id]!.name, mesh, colour: colourOf(project, id) })));

const colourList = (project: Project, meshes: readonly [string, Mesh][]) =>
  meshes.flatMap(([id]) => { const c = colourOf(project, id); return c ? [`${project.nodes[id]!.name}: ${c.name} ${c.hex}`] : []; });

export const HANDLES_FILE = 'A1-Handles.3mf';

/**
 * Preserve exact export coordinates. No plate placement, tool assignment or native settings implied.
 * `handles`: the handles as a project with print settings (handles.ts); they are then left out of the shapes.
 */
export function geometryPackage(project: Project, meshes: [string, Mesh][], handles?: { ids: readonly string[]; bytes: Uint8Array }) {
  const groups = new Map<string, Part[]>();
  const remaining = new Set(project.rootIds.filter((id) => {
    const n = project.nodes[id]!;
    return n.visible && n.role === 'solid';
  }));
  for (const [id, mesh] of meshes) {
    if (!remaining.delete(id)) throw new Error('Unexpected geometry');
    if (handles?.ids.includes(id)) continue;
    const n = project.nodes[id]!;
    const group = n.kind === 'stamp' || n.kind === 'lockPart' ? 'X2D' : n.kind === 'handle' || n.kind === 'cutter' || (n.kind === 'primitive' && n.fitStep !== undefined) ? 'A1' : 'Other';
    const parts = groups.get(group) ?? [];
    parts.push({ name: n.name, mesh, colour: colourOf(project, id) });
    groups.set(group, parts);
  }
  if (remaining.size || (!groups.size && !handles)) throw new Error('Missing geometry');
  const files: Record<string, Uint8Array> = {};
  for (const [name, parts] of groups) files[name + '-GeometryOnly.3mf'] = coreModel(parts);
  if (handles) files[HANDLES_FILE] = handles.bytes;
  files['Targets.json'] = strToU8(JSON.stringify({
    status: label, targets: charmProcessTargets,
    instructions: 'Select complete native presets. Arrange parts on the bed and verify orientation. Stamps are single solids. Material separation, assignments and height ranges are not encoded. Inspect bridges and run all release checks.',
    ...(colourList(project, meshes).length ? { colours: `Each part with a filament of its own carries that colour: ${colourList(project, meshes).join('; ')}. Choose the matching filament in Bambu Studio.` } : {}),
    ...(handles ? { handles: `${HANDLES_FILE} holds print settings: PLA Tough+, 0.4 mm nozzle, fine layers inside the stamp. It has not been sliced; check it in Bambu Studio.` } : {}),
    gates: { geometry: 'NOT RUN', configuration: 'NOT RUN', reimport: 'NOT RUN', slicing: 'NOT RUN', physical: 'NOT RUN' },
  }, null, 2));
  return zipSync(files, { level: 0 });
}
