import { describe, expect, it } from 'vitest';
import { commands, createProject, CURRENT_SCHEMA_VERSION, DocumentStore, joinDesigns, migrations, onSide, parseProject, serializeProject, setPartsOf, sideOf, sidesOf, type FilamentSlot, type Project } from './index';

const square = (s: number) => [{ outer: [[-s, -s], [s, -s], [s, s], [-s, s]] as [number, number][], holes: [] }];
const art = () => ({ detail: square(10), silhouette: square(20), source: null, text: null });
const slot = (hex: string): Omit<FilamentSlot, 'id'> => ({ vendor: 'Bambu Lab', name: 'PLA Basic', type: 'PLA', productId: 'GFA00', colourName: 'X', colourCode: null, hex, custom: null, extruder: 'auto' });

function set(name: string, o: { handle?: boolean; filaments?: string[] } = {}): Project {
  const s = new DocumentStore(createProject());
  commands.addCookieSet(s, { name, artwork: art(), cutter: true, handle: !!o.handle });
  for (const hex of o.filaments ?? []) commands.addFilament(s, slot(hex));
  return s.project;
}
const kinds = (p: Project) => p.rootIds.map((id) => p.nodes[id]!.kind);

describe('several designs together', () => {
  it('holds every part of every design, with links inside each set and names told apart', () => {
    const a = set('Cat', { handle: true }), b = set('Cat'), c = set('Dog');
    const before = JSON.stringify([a, b, c]);
    // The same design twice has the same ids both times.
    const p = joinDesigns([a, b, c, a], '4 designs together');
    expect(JSON.stringify([a, b, c])).toBe(before);
    expect(kinds(p).filter((k) => k === 'stamp')).toHaveLength(4);
    expect(new Set(Object.values(p.nodes).map((n) => n.name)).size).toBe(Object.keys(p.nodes).length);
    const stamps = p.rootIds.filter((id) => p.nodes[id]!.kind === 'stamp');
    for (const id of stamps) expect(setPartsOf(p, id).cutterIds).toHaveLength(1);
    expect(stamps.map((id) => setPartsOf(p, id).handleIds.length)).toEqual([1, 0, 0, 1]);
    expect(parseProject(serializeProject(p))).toEqual(p);
  });

  it('keeps the handle of an older set with its stamp, and unlocks parts so that they can be placed', () => {
    const a = structuredClone(set('Cat', { handle: true })) as Project;
    for (const n of Object.values(a.nodes)) {
      n.locked = true;
      if (n.kind === 'handle') { delete n.stampId; n.settings.standard = 'V7'; }
    }
    const p = joinDesigns([a, set('Dog')], 'x');
    expect(setPartsOf(p, p.rootIds.find((id) => p.nodes[id]!.kind === 'stamp')!).handleIds).toHaveLength(1);
    expect(p.rootIds.some((id) => p.nodes[id]!.locked)).toBe(false);
  });

  it('keeps each design’s filament, once for the same one', () => {
    const p = joinDesigns([set('A', { filaments: ['#111111', '#222222'] }), set('B', { filaments: ['#222222'] })], 'x');
    expect(p.printing.filaments.map((f) => f.hex)).toEqual(['#111111', '#222222']);
    const hexOf = (id: string) => p.printing.filaments.find((f) => f.id === p.nodes[id]!.filamentId)?.hex;
    expect(p.rootIds.map(hexOf)).toEqual(['#111111', '#111111', '#222222', '#222222']);
  });

  it('shows and saves each side by itself', () => {
    const p = joinDesigns([set('A', { handle: true }), set('B')], 'x');
    expect(sidesOf(p)).toEqual(['stamps', 'cutters']);
    const seen = (side: 'stamps' | 'cutters') => { const v = onSide(p, side); return v.rootIds.filter((id) => v.nodes[id]!.visible).map((id) => v.nodes[id]!.kind); };
    expect(seen('cutters')).toEqual(['cutter', 'cutter']);
    expect(seen('stamps').sort()).toEqual(['handle', 'stamp', 'stamp']);
    const plain = set('A');
    expect(onSide(plain, 'stamps')).toBe(plain);
    expect(plain.rootIds.map((id) => sideOf(plain, id))).toEqual(['stamps', 'stamps']);
  });

  it('is one undo step to turn on or off, and older files open without it', () => {
    const s = new DocumentStore(set('A'));
    commands.setApart(s, true, s.project.printing.plates, []);
    expect(s.project.printing.apart).toBe(true);
    s.undo();
    expect(s.project.printing.apart).toBeUndefined();
    commands.setApart(s, true, s.project.printing.plates, []);
    commands.setApart(s, false, s.project.printing.plates, []);
    expect('apart' in s.project.printing).toBe(false);
    expect(CURRENT_SCHEMA_VERSION).toBeGreaterThanOrEqual(17);
    const raw = { ...structuredClone(set('A')), schemaVersion: 16 } as unknown as Record<string, unknown>;
    expect(migrations[16]!(raw)).toEqual({ ...raw, schemaVersion: 17 });
    const bad = structuredClone(set('A')) as Project;
    (bad.printing as { apart: unknown }).apart = 'yes';
    expect(() => parseProject(serializeProject(bad))).toThrow(/layout/);
  });

  it('keeps what is joined to a cutter with the cutters, and does not take a joined stamp and cutter', () => {
    const s = new DocumentStore(joinDesigns([set('A'), set('B')], 'x'));
    const of = (kind: string) => s.project.rootIds.filter((id) => s.project.nodes[id]!.kind === kind);
    const g = commands.group(s, of('cutter'));
    expect(sideOf(s.project, g)).toBe('cutters');
    const one = new DocumentStore(set('Cat'));
    commands.group(one, one.project.rootIds);
    expect(() => joinDesigns([one.project], 'x')).toThrow('take them apart first');
  });

  it('lets go of a nozzle that was chosen on another printer', () => {
    const a = set('A'), b = structuredClone(set('B', { filaments: ['#111111'] })) as Project;
    b.printing.filaments[0]!.extruder = 1;
    b.printing.printer = { modelId: 'other' } as Project['printing']['printer'];
    expect(joinDesigns([a, b], 'x').printing.filaments[0]!.extruder).toBe('auto');
    expect(joinDesigns([b], 'x').printing.filaments[0]!.extruder).toBe(1);
  });
});
