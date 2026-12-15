import { describe, expect, it } from 'vitest';
import { cutterDefaults, twistLock, stampDefaults } from '@charm-studio/defaults';
import { commands, createProject, DocumentStore, migrations, parseProject, serializeProject, setPartsOf, type ProfileRegion, type StampArtwork } from './index';

const sq = (h: number): ProfileRegion => ({ outer: [[-h, -h], [h, -h], [h, h], [-h, h]], holes: [] });
const art = (): StampArtwork => ({ detail: [{ outer: sq(20).outer, holes: [sq(15).outer.reverse()] }], silhouette: [sq(20)], source: { kind: 'svg', fileName: 'frame.svg' }, text: null });

describe('cookie set nodes', () => {
  it('adds stamp, cutter and handle in one undo step, with every default from @charm-studio/defaults', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Frame', artwork: art() });
    const st = s.project.nodes[ids.stampId]!, cu = s.project.nodes[ids.cutterId!]!, ha = s.project.nodes[ids.handleId!]!;
    expect(st.kind === 'stamp' && st.settings).toMatchObject({ mode: 'deboss', backingMm: 4, detailMm: 3, draftDeg: 5, filletMm: 0.6, backingClearanceMm: 2, mirror: true });
    expect(st.kind === 'stamp' && st.settings.recess).toMatchObject({ enabled: true, widthMm: 15, lengthMm: 15, depthMm: 2.5, marginMm: 2, manual: null });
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

  it('the set toggles: no handle means no recess; without the lock the handle is the R23.3-P1 pin handle (owner 2026-12-15)', () => {
    const s = new DocumentStore(createProject());
    const none = commands.addCookieSet(s, { name: 'None', artwork: art(), handle: false });
    const st = s.project.nodes[none.stampId]!;
    expect(none.handleId).toBeNull();
    expect(st.kind === 'stamp' && st.settings.recess.enabled).toBe(false);
    const pin = commands.addCookieSet(s, { name: 'Pin', artwork: art(), lock: false });
    const ps = s.project.nodes[pin.stampId]!, ph = s.project.nodes[pin.handleId!]!;
    expect(ps.kind === 'stamp' && ps.settings).toMatchObject({ standard: 'R23.3-P1', recess: { enabled: true, pin: { enabled: true } } });
    expect(ph.kind === 'handle' && ph.settings).toMatchObject({ standard: 'R23.3-P1', pinHole: { enabled: true } });
    const lock = commands.addCookieSet(s, { name: 'Lock', artwork: art() });
    const ls = s.project.nodes[lock.stampId]!, lh = s.project.nodes[lock.handleId!]!;
    expect(ls.kind === 'stamp' && ls.settings).toMatchObject({ standard: twistLock.revision, recess: { enabled: true } });
    expect(lh.kind === 'handle' && lh.settings.standard).toBe(twistLock.revision);
    const cutterOnly = commands.addCookieSet(s, { name: 'NoCutter', artwork: art(), cutter: false });
    expect(cutterOnly.cutterId).toBeNull();
  });

  it('an existing set: the cutter, handle and twist lock switch on and off in one undo step each (owner 2026-12-15)', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Set', artwork: art() });
    const stamp = () => { const n = s.project.nodes[ids.stampId]!; if (n.kind !== 'stamp') throw new Error('stamp'); return n; };
    const kinds = () => Object.values(s.project.nodes).map((n) => n.kind).sort();
    // A new set's handle names its stamp.
    const h0 = s.project.nodes[ids.handleId!]!;
    expect(h0.kind === 'handle' && h0.stampId).toBe(ids.stampId);
    expect(setPartsOf(s.project, ids.stampId)).toEqual({ cutterIds: [ids.cutterId], handleIds: [ids.handleId] });

    // Handle off: the handle goes and the stamp has no recess; the user's own backing is kept.
    commands.setStampSettings(s, ids.stampId, { backingMm: 5 });
    const rev = s.revision;
    commands.setSetParts(s, ids.stampId, { handle: false });
    expect(s.revision).toBe(rev + 1);
    expect(kinds()).toEqual(['cutter', 'stamp']);
    expect(stamp().settings.recess.enabled).toBe(false);
    expect(stamp().settings.backingMm).toBe(5);

    // Handle on again with the lock off: the R23.3-P1 pin recess and pin handle.
    commands.setSetParts(s, ids.stampId, { handle: true, lock: false });
    const pin = setPartsOf(s.project, ids.stampId);
    expect(pin.handleIds).toHaveLength(1);
    const ph = s.project.nodes[pin.handleIds[0]!]!;
    expect(ph.kind === 'handle' && ph.settings).toMatchObject({ standard: 'R23.3-P1', pinHole: { enabled: true } });
    expect(ph.kind === 'handle' && ph.stampId).toBe(ids.stampId);
    expect(stamp().settings).toMatchObject({ standard: 'R23.3-P1', recess: { enabled: true, pin: { enabled: true } } });
    // Beside the stamp, not on it: the handle to the left.
    expect(ph.transform.position[0]).toBeLessThan(stamp().transform.position[0] - 20);

    // Lock back on: the same handle becomes the V7 WedgeLock handle; the stamp's recess follows.
    commands.setSetParts(s, ids.stampId, { lock: true });
    const lh = s.project.nodes[pin.handleIds[0]!]!;
    expect(lh.kind === 'handle' && lh.settings.standard).toBe(twistLock.revision);
    expect(stamp().settings).toMatchObject({ standard: twistLock.revision, recess: { enabled: true, pin: { enabled: false } } });

    // Cutter off and on: removed with its stamp link, then a new one follows the stamp again.
    commands.setSetParts(s, ids.stampId, { cutter: false });
    expect(kinds()).toEqual(['handle', 'stamp']);
    commands.setSetParts(s, ids.stampId, { cutter: true });
    const c = setPartsOf(s.project, ids.stampId).cutterIds;
    expect(c).toHaveLength(1);
    const cn = s.project.nodes[c[0]!]!;
    expect(cn.kind === 'cutter' && cn.stampId).toBe(ids.stampId);
    expect(cn.transform.position[0]).toBeGreaterThan(stamp().transform.position[0] + 20);

    // Asking for what is already there changes nothing; one undo reverts one switch.
    const same = s.revision;
    commands.setSetParts(s, ids.stampId, { cutter: true, handle: true, lock: true });
    expect(s.revision).toBe(same);
    s.undo();
    expect(kinds()).toEqual(['handle', 'stamp']);

    // A locked part is not removed behind the user's back.
    commands.setLocked(s, setPartsOf(s.project, ids.stampId).handleIds, true);
    expect(() => commands.setSetParts(s, ids.stampId, { handle: false })).toThrow(/locked/i);

    // A saved project keeps the handle's stamp link.
    const back = parseProject(serializeProject(s.project));
    expect(setPartsOf(back, ids.stampId).handleIds).toEqual(setPartsOf(s.project, ids.stampId).handleIds);
  });

  it('an older handle without a stamp link belongs to the only stamp at its level', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Old', artwork: art() });
    s.transact('drop link', (d) => { const h = d.nodes[ids.handleId!]; if (h?.kind === 'handle') delete h.stampId; });
    expect(setPartsOf(s.project, ids.stampId).handleIds).toEqual([ids.handleId]);
    const other = commands.addCookieSet(s, { name: 'Other', artwork: art(), handle: false });
    // Two stamps at the root: nobody can say whose the old handle is.
    expect(setPartsOf(s.project, ids.stampId).handleIds).toEqual([]);
    expect(setPartsOf(s.project, other.stampId).handleIds).toEqual([]);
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

  it('replaces a stamp\'s artwork in one undo step, keeping the stamp, its settings and its cutter', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Frame', artwork: art() });
    commands.setStampSettings(s, ids.stampId, { backingMm: 5 });
    commands.setCutterSettings(s, ids.cutterId!, { heightMm: 22 });
    const before = s.project.nodes[ids.stampId]!;
    const next = { detail: [sq(8)], silhouette: [sq(12)], source: { kind: 'png' as const, fileName: 'cow.png' } };
    commands.replaceStampArtwork(s, ids.stampId, next);
    const st = s.project.nodes[ids.stampId]!, cu = s.project.nodes[ids.cutterId!]!;
    expect(Object.keys(s.project.nodes)).toHaveLength(3);
    expect(st.kind === 'stamp' && st.artwork).toEqual({ ...next, text: null });
    expect(st.kind === 'stamp' && st.settings).toEqual(before.kind === 'stamp' && before.settings);
    expect(st.transform).toEqual(before.transform);
    expect(st.name).toBe(before.name);
    expect(cu.kind === 'cutter' && cu.stampId).toBe(ids.stampId);
    expect(cu.kind === 'cutter' && cu.settings.heightMm).toBe(22);
    // The stored artwork is a copy: later changes to the caller's arrays do not reach the document.
    next.detail[0]!.outer[0]![0] = 999;
    expect(st.kind === 'stamp' && st.artwork.detail[0]!.outer[0]![0]).toBe(-8);
    s.undo();
    expect(s.project.nodes[ids.stampId]).toEqual(before);
  });

  it('refuses to replace the artwork of a locked stamp, of something that is not a stamp, or with invalid outlines', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Frame', artwork: art() });
    const before = s.project;
    expect(() => commands.replaceStampArtwork(s, ids.cutterId!, art())).toThrow('Not a stamp');
    expect(() => commands.replaceStampArtwork(s, ids.stampId, { detail: [], silhouette: [], source: null })).toThrow();
    expect(s.project).toBe(before);
    commands.setLocked(s, [ids.stampId], true);
    expect(() => commands.replaceStampArtwork(s, ids.stampId, art())).toThrow();
    expect(s.project.nodes[ids.stampId]).toEqual({ ...before.nodes[ids.stampId]!, locked: true });
  });
});
