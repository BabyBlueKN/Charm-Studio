import { describe, expect, it } from 'vitest';
import { textDefaults } from '@charm-studio/defaults';
import { commands, createProject, CURRENT_SCHEMA_VERSION, defaultBackingSettings, defaultTextSpec, DocumentStore, migrations, parseProject, serializeProject, type ProfileRegion } from './index';

const sq = (x: number, h: number): ProfileRegion => ({ outer: [[x - h, -h], [x + h, -h], [x + h, h], [x - h, h]], holes: [] });
const letters = [sq(0, 3), sq(10, 3)];

describe('text objects and text stamps (schema 4)', () => {
  it('defaults come from @charm-studio/defaults: Bút Lụa, 10 mm capitals', () => {
    const t = defaultTextSpec('Bánh');
    expect(t.fontId).toBe(textDefaults.defaultFontId);
    expect(t.fontName).toBe('Bút Lụa');
    expect(t.capHeightMm).toBe(10);
    expect(defaultBackingSettings().shape).toBe('auto');
  });

  it('adds a text object, edits it in one undo step each, and round-trips through a file', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addText(s, { text: defaultTextSpec('Chúc mừng'), regions: letters, heightMm: 2.5 });
    const n = s.project.nodes[id]!;
    expect(n.kind).toBe('text');
    expect(n.name).toBe('Chúc mừng');
    commands.setText(s, id, { text: { ...defaultTextSpec('Xin chào'), capHeightMm: 12.5 }, regions: [sq(0, 4)], notes: [{ severity: 'warning', code: 'x', message: 'm' }] });
    const e = s.project.nodes[id]!;
    expect(e.kind === 'text' && e.text.capHeightMm).toBe(12.5);
    s.undo();
    const u = s.project.nodes[id]!;
    expect(u.kind === 'text' && u.text.content).toBe('Chúc mừng');
    const back = parseProject(serializeProject(s.project));
    expect(back.nodes[id]).toEqual(s.project.nodes[id]);
  });

  it('rejects invalid text settings without changing anything; text resize asks for the letter height', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addText(s, { text: defaultTextSpec('A'), regions: letters });
    const before = s.project;
    expect(() => commands.setText(s, id, { text: { ...defaultTextSpec('A'), capHeightMm: 0 }, regions: letters })).toThrow(/Letter height/);
    expect(() => commands.setText(s, id, { text: { ...defaultTextSpec('A'), content: 'x'.repeat(5000) }, regions: letters })).toThrow(/limited/);
    expect(s.project).toBe(before);
    expect(() => commands.resize(s, id, [2, 2, 1])).toThrow(/letter height/);
  });

  it('a text stamp keeps its text, regenerates its detail, and needs letters', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Tên', artwork: { detail: letters, silhouette: letters, source: null, text: defaultTextSpec('Tên') }, backing: { shape: 'pill' } });
    const st = s.project.nodes[ids.stampId]!;
    expect(st.kind === 'stamp' && st.artwork.text?.content).toBe('Tên');
    expect(st.kind === 'stamp' && st.settings.backing.shape).toBe('pill');
    commands.setText(s, ids.stampId, { text: defaultTextSpec('Tên mới'), regions: [sq(0, 5)] });
    const e = s.project.nodes[ids.stampId]!;
    expect(e.kind === 'stamp' && e.artwork.detail).toEqual([sq(0, 5)]);
    expect(e.kind === 'stamp' && e.artwork.silhouette).toEqual([sq(0, 5)]);
    expect(() => commands.setText(s, ids.stampId, { text: defaultTextSpec(' '), regions: [] })).toThrow(/visible letter/);
    expect(() => commands.resize(s, ids.stampId, [2, 2, 1])).toThrow(/backing size/);
    commands.setStampSettings(s, ids.stampId, { backing: { ...defaultBackingSettings(), shape: 'heart', sizing: 'manual', widthMm: 70, heightMm: 60 } });
    const h = s.project.nodes[ids.stampId]!;
    expect(h.kind === 'stamp' && h.settings.backing.widthMm).toBe(70);
    expect(() => commands.setStampSettings(s, ids.stampId, { backing: { ...defaultBackingSettings(), shape: 'star', starPoints: 2 } })).toThrow(/3 to 24/);
    expect(() => commands.setStampSettings(s, ids.stampId, { backing: { ...defaultBackingSettings(), shape: 'custom', custom: null } })).toThrow(/custom/);
  });

  it('migrates schema 3: stamps get the "follows the design" backing and no text', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Old', artwork: { detail: letters, silhouette: letters, source: null } });
    const raw = JSON.parse(serializeProject(s.project)) as { project: Record<string, unknown> };
    const v3 = structuredClone(raw.project) as { schemaVersion: number; nodes: Record<string, { settings?: Record<string, unknown>; artwork?: Record<string, unknown> }> };
    v3.schemaVersion = 3;
    delete (v3 as { printing?: unknown }).printing;
    delete v3.nodes[ids.stampId]!.settings!.backing;
    delete v3.nodes[ids.stampId]!.artwork!.text;
    const m = migrations[3]!(v3 as unknown as Record<string, unknown>) as typeof v3;
    expect(m.schemaVersion).toBe(4);
    // Fixed schema-4 values (review 2026-12-11), equal to today's defaults but independent of them.
    expect(m.nodes[ids.stampId]!.settings!.backing).toEqual({ shape: 'auto', sizing: 'auto', widthMm: 60, heightMm: 40, cornerRadiusMm: 4, starPoints: 5, starInnerRatio: 0.55, custom: null });
    expect(defaultBackingSettings()).toEqual(m.nodes[ids.stampId]!.settings!.backing);
    expect(m.nodes[ids.stampId]!.artwork!.text).toBeNull();
    const file = JSON.stringify({ ...raw, schemaVersion: 3, project: v3 });
    const p = parseProject(file);
    expect(p.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('refuses hostile text in a project file', () => {
    const s = new DocumentStore(createProject());
    const id = commands.addText(s, { text: defaultTextSpec('A'), regions: letters });
    const raw = JSON.parse(serializeProject(s.project)) as { project: { nodes: Record<string, { text: { curve: { mode: string } } }> } };
    raw.project.nodes[id]!.text.curve.mode = 'spiral';
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/curve/);
  });
});
