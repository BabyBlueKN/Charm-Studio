import { describe, expect, it } from 'vitest';
import { cutterDefaults, handleDefaults, stampDefaults } from '@webcad/defaults';
import { commands, createProject, DocumentStore, migrations, parseProject, serializeProject, type ProfileRegion, type StampArtwork } from './index';

const sq = (h: number): ProfileRegion => ({ outer: [[-h, -h], [h, -h], [h, h], [-h, h]], holes: [] });
const art = (): StampArtwork => ({ detail: [{ outer: sq(20).outer, holes: [sq(15).outer.reverse()] }], silhouette: [sq(20)], source: { kind: 'svg', fileName: 'frame.svg' }, text: null });

describe('cookie set nodes', () => {
  it('adds stamp, cutter and handle in one undo step, with every default from @webcad/defaults', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Frame', artwork: art() });
    const st = s.project.nodes[ids.stampId]!, cu = s.project.nodes[ids.cutterId!]!, ha = s.project.nodes[ids.handleId!]!;
    expect(st.kind === 'stamp' && st.settings).toMatchObject({ mode: 'deboss', backingMm: 4, detailMm: 3, draftDeg: 3, filletMm: 0.6, backingClearanceMm: 2, mirror: true });
    expect(st.kind === 'stamp' && st.settings.recess).toMatchObject({ enabled: true, widthMm: 15.5, lengthMm: 15.5, depthMm: 1.6, marginMm: 2, manual: null });
    expect(cu.kind === 'cutter' && cu.stampId).toBe(ids.stampId);
    expect(cu.kind === 'cutter' && cu.settings).toMatchObject({ clearanceMm: cutterDefaults.clearancePerSideMm, heightMm: 20, baseWallMm: 3, cuttingEdgeMm: 1, lipExtensionMm: 4, lipHeightMm: 3 });
    expect(ha.kind === 'handle' && ha.settings).toMatchObject({ baseWidthMm: 15, baseLengthMm: 15, baseThicknessMm: handleDefaults.base.thicknessMm });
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

  it('a project file with a broken stamp is rejected', () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const raw = JSON.parse(serializeProject(s.project));
    raw.project.nodes[stampId].settings.backingMm = -1;
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/Backing thickness/);
  });
});
