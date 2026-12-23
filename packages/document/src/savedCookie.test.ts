import { describe, expect, it } from 'vitest';
import { addSavedCookie, commands, createProject, DocumentStore, readSavedCookie, savedCookie, savedCookieProblem, serializeProject, setPartsOf, type NodeId, type Project, type StampNode } from './index';

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
const artwork = () => ({ detail: [square(5), { outer: square(18).outer, holes: [[...square(16).outer].reverse()] }], silhouette: [square(20)], source: null });
function made(name = 'Goat') {
  const s = new DocumentStore(createProject('From'));
  const ids = commands.addCookieSet(s, { name, handle: true, artwork: artwork(), stampSettings: { detailMm: 2.2 }, cutterSettings: { clearanceMm: 0.7 } });
  return { s, ...ids };
}
const node = <K extends string>(p: Project, id: NodeId | null) => p.nodes[id!] as Extract<Project['nodes'][string], { kind: K }>;
const only = (p: Project, kind: string) => Object.values(p.nodes).find((n) => n.kind === kind)!;

describe('a cookie on its own', () => {
  it('keeps artwork and settings, and is added as a set of its own in one undo step', () => {
    const { s, stampId, cutterId, handleId } = made();
    commands.setLocked(s, [stampId], true);
    const kept = readSavedCookie(serializeProject(savedCookie(s.project, stampId, 'Goat')));
    const other = made('Goat').s, before = other.project;
    const ids = addSavedCookie(other, kept, 'Goat');
    const p = other.project;
    expect(node<'stamp'>(p, ids.stampId).artwork).toEqual(node<'stamp'>(s.project, stampId).artwork);
    expect(node<'stamp'>(p, ids.stampId).settings).toEqual(node<'stamp'>(s.project, stampId).settings);
    expect(node<'cutter'>(p, ids.cutterId).settings).toEqual(node<'cutter'>(s.project, cutterId).settings);
    expect(node<'handle'>(p, ids.handleId).settings).toEqual(node<'handle'>(s.project, handleId).settings);
    expect(setPartsOf(p, ids.stampId)).toEqual({ cutterIds: [ids.cutterId], handleIds: [ids.handleId] });
    expect(p.nodes[ids.stampId]).toMatchObject({ name: 'Goat stamp 2', locked: false, parentId: null });
    other.undo();
    expect(other.project.rootIds).toEqual(before.rootIds);
  });

  it('takes the cutter and handle it borrows from another cookie along, and leaves nothing out when it has none', () => {
    const s = new DocumentStore(createProject('Names'));
    const backing = { shape: 'heart' as const, sizing: 'manual' as const, widthMm: 70, heightMm: 70 };
    const [, second] = commands.addCookieSets(s, ['Ann', 'Bo'].map((name) => ({ name, artwork: artwork(), backing })), { cutter: true });
    expect(second!.cutterId).toBeNull();
    const kept = savedCookie(s.project, second!.stampId, 'Bo');
    expect(only(kept, 'cutter')).toMatchObject({ stampId: only(kept, 'stamp').id });
    const bare = new DocumentStore(createProject('Bare'));
    const { stampId } = commands.addCookieSet(bare, { name: 'Bare', artwork: artwork(), cutter: false, handle: false });
    expect(Object.values(savedCookie(bare.project, stampId, 'Bare').nodes).map((n) => n.kind)).toEqual(['stamp']);
  });

  it('keeps left and right hand, also of a mirrored group, but not the place or the turn', () => {
    const { s, stampId, cutterId, handleId } = made();
    const group = commands.group(s, [stampId, cutterId!, handleId!]);
    commands.setTransform(s, group, { position: [90, 10, 0], rotation: [0, 0, 45], mirror: [false, true, false] });
    commands.setTransform(s, cutterId!, { mirror: [true, false, false] });
    const kept = savedCookie(s.project, stampId, 'Goat');
    expect(only(kept, 'stamp')).toMatchObject({ parentId: null, transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [true, false, false] } });
    expect(only(kept, 'cutter').transform.mirror).toEqual([false, false, false]);
    const other = new DocumentStore(createProject('Other'));
    const ids = addSavedCookie(other, readSavedCookie(serializeProject(kept)), 'Goat');
    expect(other.project.nodes[ids.stampId]!.transform.mirror).toEqual([true, false, false]);
    expect(other.project.nodes[ids.cutterId!]!.transform.mirror).toEqual([false, false, false]);
  });

  it('is refused while a part is cut in two', () => {
    const { s, stampId } = made();
    commands.cutStraight(s, stampId, 0, 0, { min: [-30, -30, 0], max: [30, 30, 10] });
    expect(savedCookieProblem(s.project, stampId)).toContain('cut in two');
    expect(() => savedCookie(s.project, stampId, 'x')).toThrow('cut in two');
  });
});

describe('a cookie from a file', () => {
  const text = (change: (p: Project) => void) => {
    const { s, stampId } = made();
    const p = structuredClone(savedCookie(s.project, stampId, 'Goat'));
    change(p);
    return serializeProject(p);
  };
  it('must be one stamp with at most one cutter and one handle, that belong to it', () => {
    expect(() => readSavedCookie('{"format":"something"}')).toThrow();
    expect(() => readSavedCookie(serializeProject(createProject('Empty')))).toThrow('not one cookie');
    expect(() => readSavedCookie(text((p) => { (only(p, 'cutter') as { stampId: string }).stampId = 'elsewhere'; }))).toThrow('not one cookie');
    expect(() => readSavedCookie(text((p) => { const n = { ...structuredClone(only(p, 'stamp')), id: 'two' }; p.nodes.two = n; p.rootIds.push('two'); }))).toThrow('not one cookie');
    expect(() => readSavedCookie(text((p) => { (only(p, 'stamp') as StampNode).artwork.detail[0]!.outer[0]![0] = 1e9; }))).toThrow('too far');
    expect(() => readSavedCookie(text((p) => { (only(p, 'stamp') as StampNode).settings.backingMm = -4; }))).toThrow();
  });
  it('brings only what a cookie has: new ids, no unknown fields, no hidden or locked parts', () => {
    const p = readSavedCookie(text((q) => Object.assign(only(q, 'stamp'), { onload: 'x', visible: false, locked: true, role: 'hole', transform: { position: [5000, 0, 900], rotation: [90, 0, 0], mirror: [false, false, false] } })));
    const n = only(p, 'stamp');
    expect(n).toMatchObject({ visible: true, locked: false, role: 'solid', transform: { position: [0, 0, 0], rotation: [0, 0, 0] } });
    expect(n).not.toHaveProperty('onload');
  });
});
