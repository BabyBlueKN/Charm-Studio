/** Nothing that was saved may be a file that is refused when it is opened: both look at the same limit (brief 73, fault 1). */
import { expect, it } from 'vitest';
import { createProject, makePrimitiveNode, MAX_PROJECT_CHARS, packed, parseProject, serializeProject, type Project } from './index';

/** Many points and one triangle: as long a text as a large model, quick to read. The parts share their text in memory. */
function heavy(parts: number, points = 8_000_000): Project {
  const p = createProject('Heavy'), positions = packed(new Float32Array(points * 3).fill(1)), indices = packed(Uint32Array.of(0, 1, 2));
  for (let i = 0; i < parts; i++) {
    const n = { ...makePrimitiveNode('box', `Part ${i}`, '#abcdef'), kind: 'mesh' as const, positions, indices };
    p.nodes[n.id] = n;
    p.rootIds.push(n.id);
  }
  return p;
}

it('a project of more than 256 million characters is saved and opens again', { timeout: 120_000 }, () => {
  const p = heavy(3), text = serializeProject(p);
  expect(text.length).toBeGreaterThan(256 * 1024 * 1024);
  const back = parseProject(text), id = p.rootIds[2]!;
  expect(back.rootIds).toEqual(p.rootIds);
  const was = p.nodes[id], now = back.nodes[id];
  expect(now?.kind === 'mesh' && was?.kind === 'mesh' && now.positions === was.positions).toBe(true);
});

it('one that could not be opened again is not saved, and it says what to do', { timeout: 120_000 }, () => {
  // Longer than a browser can hold in one text, and one that it could still hold.
  for (const parts of [6, 4]) expect(() => serializeProject(heavy(parts, parts === 4 ? 8_250_000 : undefined))).toThrow(/^This design is too large to save: about \d+ MB, and the most is 500 MB\. Take out/);
  expect(MAX_PROJECT_CHARS).toBeLessThan(2 ** 29 - 24);
});
