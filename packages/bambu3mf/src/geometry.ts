import { strToU8, zipSync } from 'fflate';
import { charmProcessTargets } from '@charm-studio/defaults';
import type { Project } from '@charm-studio/document';
import { appendTriangles, xmlEscape, type Mesh } from './writer';

const label = 'GEOMETRY ONLY / NATIVE PRESET REQUIRED';

function coreModel(parts: { name: string; mesh: Mesh }[]) {
  const out = ['<?xml version="1.0" encoding="UTF-8"?><model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="millimeter" xml:lang="en-US"><metadata name="Title">', label, '</metadata><resources>'];
  const items: string[] = [];
  for (const [index, { mesh, name }] of parts.entries()) {
    const id = index + 1;
    const { positions, indices } = mesh;
    if (!indices.length || indices.length % 3 || positions.length % 3) throw new Error('Invalid mesh size');
    for (let i = 0; i < positions.length; i++) if (!Number.isFinite(positions[i])) throw new Error('Invalid vertex');
    for (let i = 0; i < indices.length; i++) {
      const v = indices[i]!;
      if (!Number.isInteger(v) || v < 0 || v >= positions.length / 3) throw new Error('Invalid triangle index');
    }
    out.push(`<object id="${id}" type="model" name="${xmlEscape(name)}"><mesh><vertices>`);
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

/** Preserve exact export coordinates. No plate placement, tool assignment or native settings implied. */
export interface ReviewedContact {
  id: string;
  longestMm: number;
  registered: boolean;
  cutters: { id: string; boreMm: number; longestMm: number; clearanceMm: number; heightMm: number }[];
}

export function geometryPackage(project: Project, meshes: [string, Mesh][], reviewed: ReviewedContact[] = []) {
  const groups = new Map<string, { name: string; mesh: Mesh }[]>();
  const remaining = new Set(project.rootIds.filter((id) => {
    const n = project.nodes[id]!;
    return n.visible && n.role === 'solid';
  }));
  for (const [id, mesh] of meshes) {
    if (!remaining.delete(id)) throw new Error('Unexpected geometry');
    const n = project.nodes[id]!;
    const group = n.kind === 'stamp' ? 'X2D' : n.kind === 'handle' || n.kind === 'cutter' ? 'A1' : 'Other';
    const parts = groups.get(group) ?? [];
    parts.push({ name: n.name, mesh });
    groups.set(group, parts);
  }
  if (remaining.size || !groups.size) throw new Error('Missing geometry');
  const files: Record<string, Uint8Array> = {};
  for (const [name, parts] of groups) files[name + '-GeometryOnly.3mf'] = coreModel(parts);
  files['Targets.json'] = strToU8(JSON.stringify({
    reviewedContacts: reviewed.map(({ id, longestMm, registered, cutters }) => ({
      stampId: id, stampLongestMm: longestMm, localMirrorVerified: registered,
      cutters: cutters.map(({ id, boreMm, longestMm, clearanceMm, heightMm }) =>
        ({ id, boreMm, outerLongestMm: longestMm, clearanceMm, heightMm })),
    })),
    status: label, manufacturing: project.manufacturing, targets: charmProcessTargets,
    parts: meshes.map(([id]) => {
      const node = project.nodes[id]!;
      const part = { id, name: node.name, kind: node.kind };
      return node.kind === 'stamp' || node.kind === 'cutter' || node.kind === 'handle'
        ? { ...part, ...(node.kind === 'stamp' && node.artwork.sizing ? { sizing: node.artwork.sizing } : {}), settings: node.settings, overrideKeys: node.overrideKeys ?? null }
        : part;
    }),
    instructions: 'Select complete native presets. Arrange parts on the bed and verify orientation. Stamps are single solids. Material separation, assignments and height ranges are not encoded. Inspect bridges and run all release checks.',
    gates: { geometry: 'NOT RUN', configuration: 'NOT RUN', reimport: 'NOT RUN', slicing: 'NOT RUN', physical: 'NOT RUN' },
  }, null, 2));
  return zipSync(files, { level: 0 });
}
