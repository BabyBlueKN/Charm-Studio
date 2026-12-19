import { describe, expect, it } from 'vitest';
import { commands, createProject, CURRENT_SCHEMA_VERSION, DocumentStore, migrations, parseProject, serializeProject, validateDesign, type CookieDesign, type ProfileRegion, type StampArtwork } from './index';

const sq = (h: number): ProfileRegion => ({ outer: [[-h, -h], [h, -h], [h, h], [-h, h]], holes: [] });
const art = (): StampArtwork => ({ detail: [sq(20)], silhouette: [sq(20)], source: { kind: 'svg', fileName: 'suit.svg' }, text: null });

const gen = { detail: [sq(20)], silhouette: [sq(20)], detailHeights: [4] };
const contour = (id: string, pts: [number, number][]) => ({ id, segments: pts.map((start, i) => ({ id: `${id}-s${i}`, start })) });

/** A jumpsuit-like design: an outline at 4 mm, a hollow button at 2.5 mm, and the pouch line as a 1.5 mm stroke. */
function design(): CookieDesign {
  return {
    version: 1,
    treatments: [
      { id: 'outline', mode: 'raised', heightMm: 4, draftDeg: 5, crownMm: 0.5 },
      { id: 'button', mode: 'hollow', heightMm: 2.5, draftDeg: 5, crownMm: 0.6 },
      { id: 'detail', mode: 'raised', heightMm: 1.5, draftDeg: 5, crownMm: 0.5 },
    ],
    entities: [
      { id: 'suit', name: 'outline', treatmentId: 'outline', outer: contour('suit-o', [[-20, -20], [20, -20], [20, 20], [-20, 20]]), holes: [contour('suit-h', [[-19, -19], [-19, 19], [19, 19], [19, -19]])] },
      { id: 'btn1', name: 'button 1', groupId: 'buttons', treatmentId: 'button', source: { origin: 'trace', label: 'button' }, outer: contour('btn1-o', [[-2, 8], [2, 8], [2, 12], [-2, 12]]), holes: [] },
      { id: 'pouch', kind: 'stroke', name: 'pouch line', treatmentId: 'detail', widthMm: 0.8, cap: 'round', path: { id: 'pouch-p', closed: false, points: [{ id: 'p0', at: [-10, -5] }, { id: 'p1', at: [10, -5] }] } },
    ],
  };
}

describe('cookie design validation', () => {
  it('accepts regions and strokes with per-entity heights', () => {
    expect(validateDesign(design())).toEqual([]);
  });

  it.each([
    ['duplicate IDs', (d: CookieDesign) => { d.entities[1]!.id = 'suit'; }],
    ['missing treatment', (d: CookieDesign) => { d.entities[0]!.treatmentId = 'nope'; }],
    ['zero height', (d: CookieDesign) => { d.treatments[0]!.heightMm = 0; }],
    ['one-point stroke', (d: CookieDesign) => { const e = d.entities[2]!; if (e.kind === 'stroke') e.path.points.pop(); }],
    ['non-finite point', (d: CookieDesign) => { const e = d.entities[2]!; if (e.kind === 'stroke') e.path.points[0]!.at = [Number.NaN, 0]; }],
    ['bad ID characters', (d: CookieDesign) => { d.entities[0]!.id = 'a b'; }],
  ])('rejects %s', (_name, mutate) => {
    const d = design();
    mutate(d);
    expect(validateDesign(d)[0]?.code).toBe('invalid');
  });
});

describe('setStampDesign', () => {
  const setup = () => {
    const s = new DocumentStore(createProject());
    const { stampId } = commands.addCookieSet(s, { name: 'Suit', artwork: art(), cutter: false, handle: false });
    return { s, stampId };
  };
  const designOf = (s: DocumentStore, id: string) => { const n = s.project.nodes[id]; return n?.kind === 'stamp' ? n.artwork.design : undefined; };

  it('stores the design in one undo step and leaves the generated outlines alone', () => {
    const { s, stampId } = setup();
    expect(commands.setStampDesign(s, stampId, design(), { generated: gen })).toEqual([]);
    expect(designOf(s, stampId)?.entities).toHaveLength(3);
    const n = s.project.nodes[stampId]!;
    expect(n.kind === 'stamp' && n.artwork.detailHeights).toEqual([4]);
    s.undo();
    expect(designOf(s, stampId)).toBeUndefined();
    s.redo();
    expect(designOf(s, stampId)?.treatments.map((t) => t.heightMm)).toEqual([4, 2.5, 1.5]);
  });

  it('can fold into the previous undo step, so a new set and its pieces undo together', () => {
    const { s, stampId } = setup();
    const steps = s.stepsSince(undefined);
    expect(commands.setStampDesign(s, stampId, design(), { generated: gen, amendLast: true })).toEqual([]);
    expect(s.stepsSince(undefined)).toBe(steps);
    s.undo();
    expect(s.project.nodes[stampId]).toBeUndefined();
  });

  it('refuses a design without generated outlines, or with misaligned heights', () => {
    const { s, stampId } = setup();
    expect(commands.setStampDesign(s, stampId, design())[0]?.code).toBe('invalid');
    expect(commands.setStampDesign(s, stampId, design(), { generated: { ...gen, detailHeights: [4, 2] } })[0]?.code).toBe('geometry');
    expect(designOf(s, stampId)).toBeUndefined();
  });

  it('refuses moving a single outline of a stamp that has a design', () => {
    const { s, stampId } = setup();
    commands.setStampDesign(s, stampId, design(), { generated: gen });
    expect(() => commands.moveStampRegion(s, stampId, 0, 1, 1)).toThrow(/design/);
  });

  it('changes nothing for invalid or stale edits', () => {
    const { s, stampId } = setup();
    const bad = design();
    bad.treatments[0]!.heightMm = -1;
    const rev = s.revision;
    expect(commands.setStampDesign(s, stampId, bad, { generated: gen })[0]?.code).toBe('invalid');
    expect(commands.setStampDesign(s, stampId, design(), { expectRevision: rev - 1, generated: gen })[0]?.code).toBe('stale');
    expect(s.revision).toBe(rev);
    expect(designOf(s, stampId)).toBeUndefined();
  });

  it('protects locked entities and their treatments', () => {
    const { s, stampId } = setup();
    const d = design();
    d.entities[1]!.locked = true;
    expect(commands.setStampDesign(s, stampId, d, { generated: gen })).toEqual([]);
    const moved = structuredClone(d);
    moved.treatments[1]!.heightMm = 3; // the locked button's treatment
    expect(commands.setStampDesign(s, stampId, moved, { generated: gen })[0]?.code).toBe('locked');
    const removed = structuredClone(d);
    removed.entities.splice(1, 1);
    expect(commands.setStampDesign(s, stampId, removed, { generated: gen })[0]?.code).toBe('locked');
    // Unrelated entities stay editable.
    const other = structuredClone(d);
    other.treatments[2]!.heightMm = 2;
    expect(commands.setStampDesign(s, stampId, other, { generated: gen })).toEqual([]);
  });

  it('survives save and reopen exactly, and old files open without a design', () => {
    const { s, stampId } = setup();
    commands.setStampDesign(s, stampId, design(), { generated: gen });
    const reopened = parseProject(serializeProject(s.project));
    const n = reopened.nodes[stampId]!;
    expect(n.kind === 'stamp' && n.artwork.design).toEqual(design());

    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(14);
    const raw = JSON.parse(serializeProject(setup().s.project)) as { project: Record<string, unknown> };
    const v13 = { ...structuredClone(raw.project), schemaVersion: 13 };
    expect(migrations[13]!(v13)).toEqual({ ...v13, schemaVersion: 14 });
    const p = parseProject(JSON.stringify({ ...raw, schemaVersion: 13, project: v13 }));
    expect(p.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(Object.values(p.nodes).every((x) => x.kind !== 'stamp' || x.artwork.design === undefined)).toBe(true);
  });

  it('rejects a file whose design is malformed', () => {
    const { s, stampId } = setup();
    commands.setStampDesign(s, stampId, design(), { generated: gen });
    const raw = JSON.parse(serializeProject(s.project));
    raw.project.nodes[stampId].artwork.design.entities[0].treatmentId = 'missing';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/design/i);
  });
});
