import { regionCenter, commands, DocumentStore, type Project } from '@charm-studio/document';

import { fields, parseChanges } from './contract';

export function context(p: Project, id: string, region?: number) {
  const n = p.nodes[id];
  if (!n || (n.kind !== 'stamp' && n.kind !== 'cutter')) throw new Error('Select a stamp or cutter');
  if (region !== undefined) {
    if (n.kind !== 'stamp' || n.artwork.text || !Number.isSafeInteger(region) || !n.artwork.detail[region])
      throw new Error('Select an imported artwork region');
    const [centerXMm, centerYMm] = regionCenter(n.artwork.detail[region]);
    return { manufacturing: p.manufacturing, kind: 'region' as const, ordinal: region + 1, standard: n.settings.standard, mode: n.settings.mode,
      dimensions: { centerXMm, centerYMm } as Record<string, number> };
  }
  const dimensions = Object.fromEntries(fields[n.kind].map((k) => [k, Reflect.get(n.settings, k) as number]));
  return { manufacturing: p.manufacturing, kind: n.kind, standard: n.settings.standard, mode: n.kind === 'stamp' ? n.settings.mode : null, dimensions };
}

export function draftEdit(store: DocumentStore, revision: number, id: string, input: unknown, region?: number) {
  const check = () => {
    if (store.revision !== revision) throw new Error('Design changed. Request a new edit.');
  };
  check();
  const before = context(store.project, id, region);
  const patch = parseChanges(before.kind, input);
  const apply = (target: DocumentStore) => {
    check();
    if (before.kind === 'region') commands.moveStampRegion(target, id, region!,
      patch.centerXMm ?? before.dimensions.centerXMm!, patch.centerYMm ?? before.dimensions.centerYMm!);
    else if (before.kind === 'stamp') commands.setStampSettings(target, id, patch);
    else commands.setCutterSettings(target, id, patch);
  };
  const draft = new DocumentStore(store.project);
  apply(draft);
  if (!draft.revision) throw new Error('No dimensions changed');
  return { project: draft.project, before, patch, commit: () => apply(store) };
}
