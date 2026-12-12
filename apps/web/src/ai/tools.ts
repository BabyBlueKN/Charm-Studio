import { commands, DocumentStore, type Project } from '@webcad/document';

import { fields, parseChanges } from './contract';

export function context(p: Project, id: string) {
  const n = p.nodes[id];
  if (!n || (n.kind !== 'stamp' && n.kind !== 'cutter')) throw new Error('Select a stamp or cutter');
  const dimensions = Object.fromEntries(fields[n.kind].map((k) => [k, Reflect.get(n.settings, k) as number]));
  return { kind: n.kind, standard: n.settings.standard, mode: n.kind === 'stamp' ? n.settings.mode : null, dimensions };
}

export function draftEdit(store: DocumentStore, revision: number, id: string, input: unknown) {
  const check = () => {
    if (store.revision !== revision) throw new Error('Design changed. Request a new edit.');
  };
  check();
  const before = context(store.project, id);
  const patch = parseChanges(before.kind, input);
  const apply = (target: DocumentStore) => {
    check();
    if (before.kind === 'stamp') commands.setStampSettings(target, id, patch);
    else commands.setCutterSettings(target, id, patch);
  };
  const draft = new DocumentStore(store.project);
  apply(draft);
  if (!draft.revision) throw new Error('No dimensions changed');
  return { project: draft.project, before, patch, commit: () => apply(store) };
}
