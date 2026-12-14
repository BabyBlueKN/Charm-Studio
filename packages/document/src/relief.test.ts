import { expect, test } from 'vitest';
import { defaultTextSpec, validateRelief, applyRelief, createProject, DocumentStore, parseProject, serializeProject, type ReliefArtwork } from './index';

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
  expect(store.project).toEqual({ ...p, manufacturing: null });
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
test('schema 11 draft migrates verbatim and glyph islands can share a protected treatment', () => {
  const p = createProject();
  expect(parseProject(serializeProject({ ...p, schemaVersion: 11, relief: artwork })).relief).toEqual(artwork);
  const store = new DocumentStore(p);
  const draft = structuredClone(artwork);
  const glyph = draft.entities[0]!;
  glyph.locked = true;
  glyph.source = { origin: 'text', label: 'ế', confidence: 1 };
  draft.entities.push({ ...glyph, id: 'accent', locked: false, outer: {
    id: 'accentContour', segments: glyph.outer.segments.map(s => ({ id: 'accent'+s.id, start: [s.start[0],s.start[1]+6] })),
  } });
  const base = () => ({ version: 1 as const, revision: store.revision, projectId: p.id });
  const replace = () => applyRelief(store, { ...base(), op: 'replace', artwork: draft }).issues;
  expect(replace()).toEqual([]);
  expect(applyRelief(store, { ...base(), op: 'clear' }).issues[0]?.code).toBe('locked');
  draft.treatments[0]!.heightMm = 2;
  glyph.locked = false;
  expect(replace()[0]?.code).toBe('locked');
  draft.treatments[0]!.heightMm = 4;
  expect(replace()).toEqual([]);
  glyph.excluded = true;
  expect(replace()).toEqual([]);
  glyph.source.confidence = 1.1;
  expect(replace()[0]?.code).toBe('invalid');
  expect(store.revision).toBe(3);
});

test('transfer intent persists across sources and does not follow decorative colour alone', () => {
  for (const origin of ['trace','svg','text','shape','ai'] as const) {
    const draft = structuredClone(artwork);
    draft.entities[0]!.source = { origin, colour: 'yellow' };
    const t = draft.treatments[0]!;
    t.mode = 'hollow';
    const store = new DocumentStore(createProject());
    const replace = () => applyRelief(store, { version: 1, projectId: store.project.id,
      revision: store.revision, op: 'replace', artwork: draft });
    expect(replace().issues).toEqual([]);
    expect(store.project.relief!.treatments[0]!.transfer).toBeUndefined();
    t.transfer = { floorMm: 0, fillThicknessMm: 1.75, colour: 'pink' };
    expect(replace().issues).toEqual([]);
    expect(parseProject(serializeProject(store.project)).relief).toEqual(draft);
    t.transfer.fillThicknessMm = -1;
    expect(replace().issues[0]?.code).toBe('invalid');
    expect(store.revision).toBe(2);
  }
});

test('schema 16 preserves editable text across save, replacement and undo without guessing old fonts', () => {
  const p = createProject();
  const a = structuredClone(artwork);
  const e = a.entities[0]!;
  e.source = {origin:'text',label:'Bánh'};
  const migrated = parseProject(serializeProject({...p,schemaVersion:15,relief:a}));
  expect(migrated.relief).toEqual(a);
  expect(migrated.relief!.entities[0]!.text).toBeUndefined();
  e.text = {version:1,runId:'word',spec:defaultTextSpec('Bánh'),originMm:[2,-3],rotationDeg:12,scale:0.8};
  const store = new DocumentStore(parseProject(serializeProject({...p,relief:a})));
  const cmd = {version:1,projectId:p.id,revision:0,op:'replace',artwork:a} as const;
  e.text.spec.content = 'Mai';
  e.outer.segments[1]!.start[0] = 7;
  expect(applyRelief(store,cmd).issues).toEqual([]);
  expect(parseProject(serializeProject(store.project)).relief).toEqual(a);
  store.undo();
  expect(store.project.relief!.entities[0]!.text!.spec.content).toBe('Bánh');
  const island = structuredClone(e);
  island.id = 'dot';
  island.outer.id = 'dotContour';
  island.outer.segments.forEach(s=>s.id += 'dot');
  a.entities.push(island);
  expect(validateRelief(a)).toEqual([]);
  island.text!.spec.content = 'Other';
  expect(validateRelief(a)).toHaveLength(1);
  a.entities.pop();
  e.text.spec.capHeightMm = 0;
  expect(validateRelief(a)).toHaveLength(1);
});
