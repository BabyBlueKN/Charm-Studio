/** A large design is written in pieces, beside the page: the same to the last byte, never an earlier state over a later one, and quick when a part only moved (brief 73, fault 6). */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { commands, createProject, DocumentStore, makePrimitiveNode, packed, parseProject, projectPieces, serializeProject, type MeshNode, type Project } from '@charm-studio/document';
import { isLong, longText, projectBlob, ProjectStorage, sameProject } from '../src/index';

const write = longText.write;
let written = 0;
beforeEach(() => { written = 0; longText.write = (t) => { written++; return write(t); }; vi.stubGlobal('localStorage', undefined); vi.stubGlobal('sessionStorage', undefined); });
afterEach(() => { longText.write = write; vi.unstubAllGlobals(); });

const mesh = (points: number, more: Partial<MeshNode> = {}): MeshNode => ({ ...makePrimitiveNode('box', 'Größe 熊', '#abcdef'), kind: 'mesh', positions: packed(new Float32Array(points * 3).map((_, i) => i % 977)), indices: packed(Uint32Array.of(0, 1, 2)), ...more }) as MeshNode;
function project(...nodes: MeshNode[]): Project {
  const s = new DocumentStore(createProject('Bär 🐻 "x"'));
  commands.addPrimitive(s, 'box', { params: { width: 7, depth: 5, height: 5 } });
  return { ...s.project, nodes: { ...s.project.nodes, ...Object.fromEntries(nodes.map((n) => [n.id, n])) }, rootIds: [...s.project.rootIds, ...nodes.map((n) => n.id)] };
}
const moved = (p: Project, id: string, name: string): Project => ({ ...p, nodes: { ...p.nodes, [id]: { ...p.nodes[id]!, name } } });

it('is the same to the last byte as in one text, also with colors, lines in the text and a part twice', async () => {
  const a = mesh(500_000, { paint: { of: '01'.repeat(600_000), colours: [{ hex: '#ff0000', filamentId: null }, { hex: '#00ff00', filamentId: null }] } }), b = mesh(400_000);
  b.positions = `${b.positions.slice(0, 16)}\n${b.positions.slice(16)}`; // as another program may break lines
  const p = project(a, b, { ...a, id: 'n_copy', name: 'Copy' }), text = serializeProject(p);
  expect(projectPieces(p).filter((x) => typeof x !== 'string')).toHaveLength(5);
  expect((await (await projectBlob(p)).text()) === text).toBe(true);
  // The copy has the same texts: they are written once.
  expect(written).toBe(3);
  expect(sameProject(p, JSON.parse(JSON.stringify(p)) as Project)).toBe(true);
  expect(sameProject(p, moved(p, b.id, 'Other'))).toBe(false);
  expect(sameProject(p, { ...p, nodes: { ...p.nodes, [b.id]: { ...b, positions: packed(new Float32Array(1_200_000)) } } })).toBe(false);
});

it('a part that was moved or named is not written again', async () => {
  const a = mesh(1_100_000), p = project(a);
  expect(isLong(p)).toBe(true);
  await projectBlob(p);
  expect(written).toBe(1);
  const next = moved(p, a.id, 'Head');
  expect((await (await projectBlob(next)).text()) === serializeProject(next)).toBe(true);
  expect(written).toBe(1);
});

it('never writes an earlier state over a later one, however long the first takes', async () => {
  const a = mesh(1_150_000), p = project(a), s = new ProjectStorage({ sessionId: 'A', dbName: 'long-1' }), waits: (() => void)[] = [];
  await s.beginSession();
  longText.write = (t) => new Promise((done) => { waits.push(() => void write(t).then(done)); });
  const first = s.saveNow(p);
  await vi.waitFor(() => expect(waits).toHaveLength(1));
  // Changed while the first is being written, and stored before it.
  longText.write = write;
  const next = moved(p, a.id, 'Head');
  expect(await s.saveNow(next)).toBeTruthy();
  waits[0]!();
  expect(await first).toBeTruthy();
  expect((await s.loadAutosave())!.project.nodes[a.id]!.name).toBe('Head');
  expect(s.unsaved).toBe(false);
  // The page closes right after a change: what is known already is put together at once.
  const last = moved(p, a.id, 'Tail');
  s.scheduleAutosave(last, 60_000);
  s.endSession(last);
  s.dispose();
  const again = new ProjectStorage({ sessionId: 'A', dbName: 'long-1' });
  await vi.waitFor(async () => expect((await again.loadAutosave())!.project.nodes[a.id]!.name).toBe('Tail'));
  again.dispose();
  expect(parseProject(serializeProject(last)).rootIds).toHaveLength(2);
});
