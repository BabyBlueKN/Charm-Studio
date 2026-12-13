export const fields = {
  artwork: ['boreMm', 'stampMm', 'extraOutlineMm'],
  region: ['centerXMm', 'centerYMm'],
  stamp: ['backingMm', 'detailMm', 'draftDeg', 'backingClearanceMm'],
  cutter: ['heightMm', 'cuttingEdgeMm', 'clearanceMm'],
} as const;
export type Kind = keyof typeof fields;
export const toolName = 'set_dimensions';
export const units = 'For artwork imports use boreMm for an explicit cutter size (longest inside span before baking), stampMm only for an explicit backing size. Never specify both. extraOutlineMm adds an outward artwork offset. Leave all unspecified values unchanged. Region center is the bounding box midpoint on the readable impression, X right and Y up. Lengths in mm, draftDeg in degrees per side. detailMm is relief height for deboss, engraving depth for emboss.';

export function schema(kind: Kind) {
  return { type: 'object', additionalProperties: false, required: ['changes'], properties: {
    changes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['field', 'value'],
      properties: { field: { type: 'string', enum: fields[kind] }, value: { type: 'number' } } } },
  } };
}

export function parseChanges(kind: Kind, input: unknown) {
  if (!input || typeof input !== 'object' || !('changes' in input) || Object.keys(input).length !== 1 ||
      !Array.isArray(input.changes) || !input.changes.length || input.changes.length > fields[kind].length)
    throw new Error('Invalid CAD transaction');
  const patch: Record<string, number> = {};
  for (const change of input.changes) {
    if (!change || typeof change !== 'object' || Object.keys(change).length !== 2 ||
        !(fields[kind] as readonly string[]).includes(change.field) || !Number.isFinite(change.value) || change.field in patch)
      throw new Error('Invalid or duplicate CAD field');
    patch[change.field] = change.value;
  }
  if (kind === 'artwork') {
    if (patch.boreMm !== undefined && patch.stampMm !== undefined) throw new Error('Choose a single sizing basis.');
    const size = patch.boreMm ?? patch.stampMm;
    if (size !== undefined && (size < 1 || size > 2000)) throw new Error('Invalid artwork size.');
    if (patch.extraOutlineMm !== undefined && (patch.extraOutlineMm < 0 || patch.extraOutlineMm > 10))
      throw new Error('Invalid outline offset.');
  }
  return patch;
}

