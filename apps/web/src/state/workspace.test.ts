import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, designFromOutlines, type StampNode } from '@charm-studio/document';
import { workspaceDefaults } from '@charm-studio/defaults';
import { activeStamp, livePieces, parsePrefs, resolveTheme, selectPieces, useWorkspace } from './workspace';

const square = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
const art = () => ({ detail: [square(0, 0, 4, 4), square(6, 0, 9, 3), square(0, 6, 2, 8)], silhouette: [square(-10, -10, 20, 20)], source: null });

describe('workspace preferences', () => {
  it('falls back to defaults for missing or broken storage', () => {
    for (const raw of [null, '', '{', '[]', '"x"']) {
      expect(parsePrefs(raw)).toEqual({ view: '3d', theme: 'system', units: 'mm', flatView: false, cubeCorner: 'top-right', cookieOnHover: false, rulers: true, joined: false, clips: true, leftOpen: true, rightOpen: true, leftWidth: workspaceDefaults.leftWidthPx, rightWidth: workspaceDefaults.rightWidthPx, listHeight: 0, split: workspaceDefaults.split, stepsOpen: false, printOpen: false, snap: { edges: true, points: true, spacing: true, inset: true, insetMm: workspaceDefaults.snapInsetMm } });
    }
  });

  it('keeps valid values and clamps sizes', () => {
    const p = parsePrefs(JSON.stringify({ view: 'split', theme: 'dark', leftOpen: false, leftWidth: 5, rightWidth: 9999, split: 0.9, extra: 1 }));
    expect(p).toMatchObject({ view: 'split', theme: 'dark', leftOpen: false, rightOpen: true });
    expect(p.leftWidth).toBe(workspaceDefaults.panelWidthRangePx[0]);
    expect(p.rightWidth).toBe(workspaceDefaults.panelWidthRangePx[1]);
    expect(p.split).toBe(workspaceDefaults.splitRange[1]);
    for (const [kept, height] of [[0, 0], [undefined, 0], ['tall', 0], [120, 120], [5, workspaceDefaults.listHeightRangePx[0]], [9999, workspaceDefaults.listHeightRangePx[1]]]) expect(parsePrefs(JSON.stringify({ listHeight: kept })).listHeight).toBe(height);
    expect(parsePrefs(JSON.stringify({ view: 'sideways', theme: 'neon', split: 'half' })).view).toBe('3d');
    expect(parsePrefs(JSON.stringify({ printOpen: true })).printOpen).toBe(true);
    expect(parsePrefs(JSON.stringify({ printOpen: 'yes' })).printOpen).toBe(false);
    expect(parsePrefs(JSON.stringify({ snap: { edges: false, points: 'no', insetMm: -3 } })).snap).toEqual({ edges: false, points: true, spacing: true, inset: true, insetMm: workspaceDefaults.snapInsetRangeMm[0] });
    expect(parsePrefs(JSON.stringify({ snap: { insetMm: 1.25 } })).snap.insetMm).toBe(1.25);
    expect(parsePrefs(JSON.stringify({ units: 'in', flatView: true, cubeCorner: 'bottom-left' }))).toMatchObject({ units: 'in', flatView: true, cubeCorner: 'bottom-left' });
    expect(parsePrefs(JSON.stringify({ units: 'ft', flatView: 'yes', cubeCorner: 'middle' }))).toMatchObject({ units: 'mm', flatView: false, cubeCorner: 'top-right' });
    expect(parsePrefs(JSON.stringify({ snap: null })).snap).toEqual(parsePrefs(null).snap);
  });

  it('resolves the system theme', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });
});

describe('active stamp', () => {
  it('reads a selected group as the one stamp inside it, and never borrows a stamp for a cutter without one', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const b = commands.addCookieSet(s, { name: 'B', artwork: art() });
    const g = commands.group(s, [a.stampId, a.cutterId!])!;
    expect(activeStamp(s.project, [g])?.id).toBe(a.stampId);
    const both = commands.group(s, [g, b.stampId])!;
    expect(activeStamp(s.project, [both])).toBeNull();
    // A cutter whose stamp is gone, next to one remaining stamp.
    const lone = new DocumentStore(createProject());
    const c = commands.addCookieSet(lone, { name: 'C', artwork: art() });
    const d = commands.addCookieSet(lone, { name: 'D', artwork: art() });
    const project = { ...lone.project, nodes: { ...lone.project.nodes } };
    delete project.nodes[c.stampId];
    expect(activeStamp(project, [])?.id).toBe(d.stampId);
    expect(activeStamp(project, [c.cutterId!])).toBeNull();
  });

  it('is the selected stamp, the stamp of a selected cutter, or the only stamp', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addCookieSet(s, { name: 'A', artwork: art() });
    expect(activeStamp(s.project, [])?.id).toBe(a.stampId);
    const b = commands.addCookieSet(s, { name: 'B', artwork: art() });
    // Two stamps and nothing selected: not decided for the user.
    expect(activeStamp(s.project, [])).toBeNull();
    expect(activeStamp(s.project, [a.handleId!])).toBeNull();
    expect(activeStamp(s.project, [b.stampId])?.id).toBe(b.stampId);
    expect(activeStamp(s.project, [a.cutterId!])?.id).toBe(a.stampId);
    // A directly selected stamp wins over another set's cutter, whatever the order.
    expect(activeStamp(s.project, [a.cutterId!, b.stampId])?.id).toBe(b.stampId);
    // Two stamps, or cutters of two stamps: ambiguous, so nothing is chosen.
    expect(activeStamp(s.project, [a.stampId, b.stampId])).toBeNull();
    expect(activeStamp(s.project, [a.cutterId!, b.cutterId!])).toBeNull();
    expect(activeStamp(s.project, [a.stampId, a.cutterId!])?.id).toBe(a.stampId);
  });
});

describe('piece selection', () => {
  function stampWithDesign(): StampNode {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'A', artwork: art(), cutter: false, handle: false });
    const n = s.project.nodes[stampId] as StampNode;
    const design = designFromOutlines(n.artwork.detail, { heightMm: 3, draftDeg: 5, crownMm: 0.5, silhouette: n.artwork.silhouette });
    // Pieces 0 and 1 form a group.
    design.entities[0]!.groupId = 'g1';
    design.entities[1]!.groupId = 'g1';
    return { ...n, artwork: { ...n.artwork, design } };
  }

  it('selects whole groups, toggles with add, and drops pieces that no longer exist', () => {
    const n = stampWithDesign();
    const [e0, e1, e2] = n.artwork.design!.entities.map((e) => e.id) as [string, string, string];
    selectPieces(n, [e0]);
    expect(livePieces(n, useWorkspace.getState().pieceSel)).toEqual([e0, e1]);
    selectPieces(n, [e2], true);
    expect(livePieces(n, useWorkspace.getState().pieceSel)).toEqual([e0, e1, e2]);
    selectPieces(n, [e1], true);
    expect(livePieces(n, useWorkspace.getState().pieceSel)).toEqual([e2]);
    const without = { ...n, artwork: { ...n.artwork, design: { ...n.artwork.design!, entities: n.artwork.design!.entities.filter((e) => e.id !== e2) } } };
    expect(livePieces(without, useWorkspace.getState().pieceSel)).toEqual([]);
    // A selection made on one stamp never applies to another.
    expect(livePieces({ ...n, id: 'other' }, useWorkspace.getState().pieceSel)).toEqual([]);
  });
});
