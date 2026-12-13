import { expect, test } from 'vitest';
import { applyRelief, createProject, DocumentStore, parseProject, serializeProject, type ReliefArtwork } from './index';

const artwork: ReliefArtwork = {
  version: 1,
  treatments: [{ id: 'primary', mode: 'raised', heightMm: 4, crownMm: 0.5, draftDeg: 5 }],
  entities: [{ id: 'letter', glyphId: 'g1', treatmentId: 'primary', holes: [], outer: {
    id: 'triangle', segments: [{ id: 'a', start: [0,0] }, { id: 'b', start: [5,0] }, { id: 'c', start: [0,5] }],
  } }],
};

test('v10 migration preserves the document and relief edits use revisioned project history', () => {
  const p = createProject();
  const store = new DocumentStore(parseProject(serializeProject({ ...p, schemaVersion: 10 })));
  expect(store.project).toEqual(p);
  const cmd = { version: 1, op: 'replace', artwork, projectId: p.id, revision: 0 } as const;
  expect(applyRelief(store, cmd).issues).toEqual([]);
  expect(parseProject(serializeProject(store.project)).relief).toEqual(artwork);
  expect(applyRelief(store, cmd).issues[0]?.code).toBe('stale');
  store.undo();
  expect(store.project.relief).toBeUndefined();
  store.redo();
  expect(store.project.relief).toEqual(artwork);
  const bad = structuredClone(artwork);
  bad.entities[0]!.outer.segments[0]!.id = 'g1';
  expect(applyRelief(store, { ...cmd, revision: 3, artwork: bad }).issues).toHaveLength(1);
  expect(store.revision).toBe(3);
  expect(() => parseProject(serializeProject({ ...p, relief: bad }))).toThrow(/relief/);
});