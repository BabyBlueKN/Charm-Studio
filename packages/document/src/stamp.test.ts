import { describe, expect, it } from 'vitest';
import { cutterDefaults, twistLock, stampDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, migrations, parseProject, serializeProject, type ProfileRegion, type StampArtwork } from './index';

const sq = (h: number): ProfileRegion => ({ outer: [[-h, -h], [h, -h], [h, h], [-h, h]], holes: [] });
const art = (): StampArtwork => ({ detail: [{ outer: sq(20).outer, holes: [sq(15).outer.reverse()] }], silhouette: [sq(20)], source: { kind: 'svg', fileName: 'frame.svg' }, text: null });

describe('cookie set nodes', () => {
  it('adds stamp, cutter and handle in one undo step, with every default from @charm-studio/defaults', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Frame', artwork: art() });
    const st = s.project.nodes[ids.stampId]!, cu = s.project.nodes[ids.cutterId!]!, ha = s.project.nodes[ids.handleId!]!;
    expect(st.kind === 'stamp' && st.settings).toMatchObject({ mode: 'deboss', backingMm: 4, detailMm: 3, draftDeg: 5, filletMm: 0.6, backingClearanceMm: 2, mirror: true });
    expect(st.kind === 'stamp' && st.settings.recess).toMatchObject({ enabled: true, widthMm: 29.6, lengthMm: 29.6, depthMm: 2.5, marginMm: 2, manual: null });
    expect(cu.kind === 'cutter' && cu.stampId).toBe(ids.stampId);
    expect(cu.kind === 'cutter' && cu.settings).toMatchObject({ clearanceMm: cutterDefaults.clearancePerSideMm, standard: 'R23.5', heightMm: 17, baseWallMm: 2, cuttingEdgeMm: 0.5, lipExtensionMm: 4, lipHeightMm: 4 });
    expect(ha.kind === 'handle' && ha.settings).toMatchObject({ style: 'fin', baseWidthMm: twistLock.diameter, baseLengthMm: twistLock.diameter, baseThicknessMm: twistLock.base });
    expect(new Set([st.name, cu.name, ha.name]).size).toBe(3);
    // Side by side, not overlapping: cutter to the right, handle to the left.
    expect(cu.transform.position[0]).toBeGreaterThan(20 + 2 + 3 + 1 + 3 + 4);
    expect(ha.transform.position[0]).toBeLessThan(-20);
    s.undo();
    expect(Object.keys(s.project.nodes)).toHaveLength(0);
  });

  it('switching to embossing moves defaults to 6.5 mm backing but keeps values the user changed', () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'A', artwork: art(), cutter: false, handle: false });
    commands.setStampSettings(s, stampId, { mode: 'emboss' });
    let n = s.project.nodes[stampId]!;
    expect(n.kind === 'stamp' && n.settings.backingMm).toBe(stampDefaults.embossing.backingThicknessMm);
    expect(n.kind === 'stamp' && n.settings.detailMm).toBe(3);
    commands.setStampSettings(s, stampId, { mode: 'deboss' });
    commands.setStampSettings(s, stampId, { backingMm: 5 });
    commands.setStampSettings(s, stampId, { mode: 'emboss' });
    n = s.project.nodes[stampId]!;
    expect(n.kind === 'stamp' && n.settings.backingMm).toBe(5);
  });

  it('rejects invalid settings with a readable message and changes nothing', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const rev = s.revision;
    expect(() => commands.setStampSettings(s, ids.stampId, { mode: 'emboss', detailMm: 7 })).toThrow(/shallower than the backing/);
    expect(() => commands.setStampSettings(s, ids.stampId, { recess: { depthMm: 4 } as never })).toThrow(/recess must be shallower/);
    expect(() => commands.setCutterSettings(s, ids.cutterId!, { cuttingEdgeMm: 4 })).toThrow(/at least as thick/);
    expect(() => commands.setHandleSettings(s, ids.handleId!, { stemDiameterMm: 16 })).toThrow(/stem/);
    expect(() => commands.resize(s, ids.cutterId!, [2, 2, 1])).toThrow(/follows its stamp/);
    expect(s.revision).toBe(rev);
  });

  it('resizing a stamp scales its artwork in XY only; a Z-only resize is refused', () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'A', artwork: art(), cutter: false, handle: false });
    commands.resize(s, stampId, [0.5, 0.5, 1]);
    const n = s.project.nodes[stampId]!;
    expect(n.kind === 'stamp' && n.artwork.silhouette[0]!.outer[2]).toEqual([10, 10]);
    expect(n.kind === 'stamp' && n.artwork.detail[0]!.holes[0]![0]).toEqual([-7.5, 7.5]);
    expect(() => commands.resize(s, stampId, [1, 1, 2])).toThrow(/height comes from/);
  });

  it('round-trips through the project file; schema 2 projects migrate to 3 unchanged', () => {
    const s = new DocumentStore(createProject());
    commands.addCookieSet(s, { name: 'A', artwork: art() });
    const back = parseProject(serializeProject(s.project));
    expect(back.nodes).toEqual(s.project.nodes);
    const v2 = { schemaVersion: 2, nodes: {}, rootIds: [] };
    expect(migrations[2]!(v2 as never)).toEqual({ ...v2, schemaVersion: 3 });
  });

  it('schema 7 (1.0) cookie sets open with exactly their old socket and knob handle (regression for the V3 defaults)', () => {
    const s = new DocumentStore(createProject());
    const { stampId, handleId } = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const raw = JSON.parse(serializeProject(s.project));
    // Write the file as 1.0 did: no socket chamfer, pin, handle style, base chamfer, pin hole or fin.
    raw.schemaVersion = 7;
    raw.project.schemaVersion = 7;
    const st = raw.project.nodes[stampId].settings;
    Object.assign(st.recess, { widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6 });
    delete st.recess.straightMm;
    delete st.recess.chamferDeg;
    delete st.recess.pin;
    const h = raw.project.nodes[handleId!].settings;
    Object.assign(h, { baseWidthMm: 15, baseLengthMm: 15, baseThicknessMm: 1.5 });
    for (const k of ['style', 'baseStraightMm', 'baseChamferDeg', 'pinHole', 'fin']) delete h[k];
    const p = parseProject(JSON.stringify(raw));
    const ps = p.nodes[stampId]!, ph = p.nodes[handleId!]!;
    if (ps.kind !== 'stamp' || ph.kind !== 'handle') throw new Error('kinds');
    expect(ps.settings.recess).toMatchObject({ widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6, straightMm: 1.6, chamferDeg: 0, pin: { enabled: false } });
    expect(ph.settings).toMatchObject({ style: 'knob', baseWidthMm: 15, baseLengthMm: 15, baseThicknessMm: 1.5, baseStraightMm: 1.5, baseChamferDeg: 0, pinHole: { enabled: false } });
    expect(ph.settings.stemDiameterMm).toBe(10);
  });

  it('keeps schema 9 P1 cutter dimensions when opened alongside a new cutter', () => {
    const store = new DocumentStore(createProject());
    const ids = commands.addCookieSet(store, { name: 'P1', artwork: art(), standard: 'R23.3-P1' });
    const raw = JSON.parse(serializeProject(store.project));
    raw.schemaVersion = raw.project.schemaVersion = 9;
    const loaded = new DocumentStore(parseProject(JSON.stringify(raw)));
    const next = commands.addCookieSet(loaded, { name: 'New', artwork: art() });
    expect(loaded.project.nodes[ids.cutterId!]).toMatchObject({ settings: { standard: 'R23.3-P1', heightMm: 15, cuttingEdgeMm: 0.75 } });
    expect(loaded.project.nodes[next.cutterId!]).toMatchObject({ settings: { standard: 'R23.5', heightMm: 17, cuttingEdgeMm: 0.5 } });
  });

  it('retains schema 8 custom settings without opting into new geometry', () => {
    const store = new DocumentStore(createProject());
    const ids = commands.addCookieSet(store, { name: 'Legacy', artwork: art(), cutterSettings: { clearanceMm: 1.37 } });
    const raw = JSON.parse(serializeProject(store.project));
    raw.schemaVersion = raw.project.schemaVersion = 8;
    const settings = raw.project.nodes[ids.cutterId!].settings;
    delete settings.standard;
    const loaded = parseProject(JSON.stringify(raw));
    expect(loaded.nodes[ids.cutterId!]).toMatchObject({ settings: { ...settings, standard: 'legacy' } });
    expect(loaded.nodes[ids.stampId]).toMatchObject({ artwork: art() });
    raw.schemaVersion = raw.project.schemaVersion = 9;
    settings.standard = 'future';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/standard/);
  });

  it('schema 10 retains the P1 socket and fin handle', () => {
    const s = new DocumentStore(createProject());
    const { stampId, handleId } = commands.addCookieSet(s, { name: 'A', artwork: art(), standard: 'R23.3-P1', stampSettings: { backingMm: 4.3 } });
    const raw = JSON.parse(serializeProject(s.project));
    raw.schemaVersion = raw.project.schemaVersion = 10;
    expect(parseProject(JSON.stringify(raw)).nodes).toEqual(s.project.nodes);
    const st = s.project.nodes[stampId]!, h = s.project.nodes[handleId!]!;
    if (st.kind !== 'stamp' || h.kind !== 'handle') throw new Error('kinds');
    expect(st.settings.recess).toMatchObject({ widthMm: 15, lengthMm: 15, depthMm: 2, straightMm: 2, chamferDeg: 0, pin: { enabled: true, rootDiameterMm: 2.2, tipDiameterMm: 2.2 } });
    expect(h.settings).toMatchObject({ style: 'fin', baseWidthMm: 14.8, baseLengthMm: 14.8, baseThicknessMm: 1.9, baseChamferDeg: 0, pinHole: { enabled: true, diameterMm: 2.25, bottomDiameterMm: 2.25 } });
  });

  it('a cookie set can start from non-default stamp and cutter settings, with the stamp hidden, in one undo step', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Star', artwork: art(), stampSettings: { backingClearanceMm: 0 }, cutterSettings: { heightMm: 15, cuttingEdgeMm: 0.8 }, hideStamp: true, handle: false });
    const st = s.project.nodes[ids.stampId]!, cu = s.project.nodes[ids.cutterId!]!;
    expect(st.visible).toBe(false);
    expect(st.kind === 'stamp' && st.settings.backingClearanceMm).toBe(0);
    expect(cu.kind === 'cutter' && cu.settings).toMatchObject({ heightMm: 15, cuttingEdgeMm: 0.8 });
    expect(ids.handleId).toBeNull();
    s.undo();
    expect(s.project.rootIds).toHaveLength(0);
    expect(() => commands.addCookieSet(s, { name: 'Bad', artwork: art(), cutterSettings: { heightMm: -1 } })).toThrow();
  });

  it('a project file with a broken stamp is rejected', () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const raw = JSON.parse(serializeProject(s.project));
    raw.project.nodes[stampId].settings.backingMm = -1;
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Backing thickness/);
  });
});

describe('minimum raised top width (1.1.4: 0.5 mm, owner decision)', () => {
  it('defaults to 0.5 mm everywhere it is checked, and stays adjustable', async () => {
    const { contourDefaults } = await import('@charm-studio/defaults');
    expect(stampDefaults.debossing.minTopWidthMm).toBe(0.5);
    expect(contourDefaults.minFeatureWidthMm).toBe(stampDefaults.debossing.minTopWidthMm);
    // New text starts from the same minimum stroke, and another value is accepted.
    const { defaultTextSpec, validateTextSpec } = await import('./text');
    const t = defaultTextSpec();
    expect(t.thicken.minStrokeMm).toBe(0.5);
    expect(validateTextSpec({ ...t, thicken: { ...t.thicken, minStrokeMm: 0.8 } })).toBeNull();
  });
});

describe('default draft per mode (1.1.4)', () => {
  it('switching to embossing takes 3° from an untouched 5°, and back', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Frame', artwork: art() });
    commands.setStampSettings(s, ids.stampId, { mode: 'emboss' });
    let st = s.project.nodes[ids.stampId]!;
    expect(st.kind === 'stamp' && st.settings.draftDeg).toBe(3);
    commands.setStampSettings(s, ids.stampId, { mode: 'deboss' });
    st = s.project.nodes[ids.stampId]!;
    expect(st.kind === 'stamp' && st.settings.draftDeg).toBe(5);
  });
});

// Regression (2026-12-11, owner report): deleting a stamp left its cutter behind with the error
// "This cutter has no stamp to fit: its stamp was deleted."
describe('deleting a stamp', () => {
  it('also deletes the cutter that follows it, in one undo step; the handle stays', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const other = commands.addCookieSet(s, { name: 'B', artwork: art() });
    const followers = commands.delete(s, [ids.stampId]);
    expect(followers).toEqual([ids.cutterId]);
    expect(s.project.nodes[ids.cutterId!]).toBeUndefined();
    expect(s.project.nodes[ids.handleId!]).toBeDefined();
    expect(s.project.nodes[other.cutterId!]).toBeDefined();
    s.undo();
    expect(s.project.nodes[ids.stampId]).toBeDefined();
    expect(s.project.nodes[ids.cutterId!]).toBeDefined();
    expect(s.project.rootIds).toHaveLength(6);
  });

  it('is refused while its cutter is locked; deleting only the cutter keeps the stamp', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'A', artwork: art() });
    commands.setLocked(s, [ids.cutterId!], true);
    expect(() => commands.delete(s, [ids.stampId])).toThrow(/follows this stamp and is locked/);
    expect(s.project.nodes[ids.stampId]).toBeDefined();
    commands.setLocked(s, [ids.cutterId!], false);
    expect(commands.delete(s, [ids.cutterId!])).toEqual([]);
    expect(s.project.nodes[ids.stampId]).toBeDefined();
  });
});

describe('readable region edits', () => {
  it('preserves nested contours, identity and the source silhouette across save and undo', () => {
    const store = new DocumentStore(createProject());
    const artwork = art();
    artwork.detail.push(sq(2));
    const { stampId } = commands.addCookieSet(store, { name: 'Frame', artwork });
    commands.moveStampRegion(store, stampId, 0, 1.25, -3);
    const moved = parseProject(serializeProject(store.project)).nodes[stampId]!;
    if (moved.kind !== 'stamp') throw new Error('Missing stamp');
    expect(moved.artwork.detail[0]!.outer[0]).toEqual([-18.75, -23]);
    expect(moved.artwork.detail[0]!.holes[0]![0]).toEqual([-13.75, 12]);
    expect(moved.artwork.detail[1]).toEqual(sq(2));
    expect(moved.artwork.silhouette).toEqual(artwork.silhouette);
    store.undo();
    expect(store.project.nodes[stampId]).toMatchObject({ artwork });
    store.redo();
    expect(store.project.nodes[stampId]).toEqual(moved);
  });

  it('rejects out-of-bounds and locked edits without adding undo steps', () => {
    const store = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(store, { name: 'Frame', artwork: art() });
    const revision = store.revision;
    for (const x of [NaN, Infinity, 9999]) expect(() => commands.moveStampRegion(store, stampId, 0, x, 0)).toThrow();
    expect(() => commands.moveStampRegion(store, stampId, 1, 0, 0)).toThrow();
    expect(store.revision).toBe(revision);
    commands.setLocked(store, [stampId], true);
    expect(() => commands.moveStampRegion(store, stampId, 0, 1, 1)).toThrow(/locked/i);
  });
});

it('pins effective part revisions and explicit settings through edits, history and reload', () => {
  const s = new DocumentStore(createProject());
  const { stampId, cutterId } = commands.addCookieSet(s, { name: 'A', artwork: art(),
    stampSettings: { draftDeg: 5 }, cutterSettings: { heightMm: 19 } });
  commands.setStampSettings(s, stampId, { detailMm: 3.25 });
  s.undo();
  expect(s.project.nodes[stampId]).toMatchObject({ overrideKeys: ['draftDeg'] });
  s.redo();
  const p = parseProject(serializeProject(s.project));
  expect(p.manufacturing).toMatchObject({ revision: 'R23.5', profileVersion: 3 });
  expect(p.nodes[stampId]).toMatchObject({ settings: { standard: 'V6.1', detailMm: 3.25 },
    overrideKeys: ['draftDeg','detailMm'] });
  expect(p.nodes[cutterId!]).toMatchObject({ settings: { standard: 'R23.5', heightMm: 19 }, overrideKeys: ['heightMm'] });
  const old = JSON.parse(serializeProject(p));
  old.schemaVersion = old.project.schemaVersion = 12;
  delete old.project.manufacturing;
  const migrated = parseProject(JSON.stringify(old));
  expect(migrated.manufacturing).toBeNull();
  expect(migrated.nodes).toEqual(p.nodes);
  p.manufacturing!.revision = 'R24.0';
  expect(() => parseProject(serializeProject(p))).toThrow(/manufacturing/);
});

it('keeps explicitly selected draft on a mode change even at the old default', () => {
  const s = new DocumentStore(createProject());
  const { stampId } = commands.addCookieSet(s, { name: 'A', artwork: art(), stampSettings: { draftDeg: 5 } });
  commands.setStampSettings(s, stampId, { mode: 'emboss' });
  expect(s.project.nodes[stampId]).toMatchObject({ settings: { mode: 'emboss', draftDeg: 5, backingMm: 7 } });
});

it('migrates schema 13 without guessing intent and preserves explicit bore overrides', () => {
  const s = new DocumentStore(createProject());
  const sizing = { basis: 'bore', longestMm: 82, explicit: true } as const;
  const { stampId } = commands.addCookieSet(s,{ name: 'Job', artwork: { ...art(), sizing } });
  const p = parseProject(serializeProject(s.project));
  expect(p.nodes[stampId]).toMatchObject({ artwork: { sizing } });
  const old = JSON.parse(serializeProject(p));
  old.schemaVersion = old.project.schemaVersion = 13;
  delete old.project.nodes[stampId].artwork.sizing;
  expect(parseProject(JSON.stringify(old)).nodes).toEqual(old.project.nodes);
  old.project.nodes[stampId].artwork.sizing = { ...sizing, longestMm: -1 };
  expect(() => parseProject(JSON.stringify(old))).toThrow();
});

it('opens schema 14 with the original profile pin and preserves pre-V6 geometry', () => {
  const s = new DocumentStore(createProject());
  commands.addCookieSet(s,{name:'Pre-V6', artwork:art(), standard:'R23.3-P1'});
  const raw = JSON.parse(serializeProject(s.project));
  raw.schemaVersion = raw.project.schemaVersion = 14;
  raw.project.manufacturing = {revision:'R23.5',profileVersion:1,sourceCommit:'b5ad53c4aba6183cbddc5fd51bcfc454dbcf5c41'};
  const migrated = parseProject(JSON.stringify(raw));
  expect(migrated.nodes).toEqual(s.project.nodes);
  expect(migrated.manufacturing).toEqual(raw.project.manufacturing);
  raw.project.manufacturing.sourceCommit='bad';
  expect(()=>parseProject(JSON.stringify(raw))).toThrow(/manufacturing profile/);
});

it('retains schema 15 V6.0 profile and matched parts when V6.1 is installed', () => {
  const s = new DocumentStore(createProject());
  commands.addCookieSet(s,{name:'Original', artwork:art(), standard:'V6.0'});
  const raw = JSON.parse(serializeProject(s.project));
  raw.schemaVersion = raw.project.schemaVersion = 15;
  raw.project.manufacturing = {revision:'R23.5',profileVersion:2,sourceCommit:'eabb3f250c3b50b35477ad36df5f5523f69c172f'};
  const migrated = parseProject(JSON.stringify(raw));
  expect(migrated.nodes).toEqual(s.project.nodes);
  expect(migrated.manufacturing).toEqual(raw.project.manufacturing);
});
