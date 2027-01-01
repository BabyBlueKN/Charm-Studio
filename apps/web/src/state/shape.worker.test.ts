/** What is said of the parts of a 3D file when it is opened. */
import { expect, it, vi } from 'vitest';
import type { Preview, Reply } from './shape.worker';

vi.mock('@charm-studio/mesh', async (real) => { const m = await real<typeof import('@charm-studio/mesh')>(); return { ...m, loadEngine: () => m.loadEngine() }; });
const told: Reply[] = [], page = { postMessage: (r: Reply) => void told.push(r), onmessage: null as ((e: { data: unknown }) => void) | null };
vi.stubGlobal('self', page);
await import('./shape.worker');

const C = [0, 1, 2, 3, 4, 5, 6, 7], F = [[1, 3, 4], [1, 4, 2], [5, 6, 8], [5, 8, 7], [1, 2, 6], [1, 6, 5], [3, 7, 8], [3, 8, 4], [1, 5, 7], [1, 7, 3], [2, 4, 8], [2, 8, 6]];
/** Boxes beside each other, each with some faces more than it needs. */
const file = (...parts: [string, number[][]][]): File => new File([parts.map(([name, more], k) => [`o ${name}`, ...C.map((i) => `v ${(i & 1 ? 10 : 0) + 20 * k} ${i & 2 ? 10 : 0} ${i & 4 ? 10 : 0}`), ...[...F, ...more].map((f) => `f ${f.map((v) => v + 8 * k).join(' ')}`)].join('\n')).join('\n')], 'parts.obj');
async function look(f: File): Promise<Preview> {
  told.length = 0;
  page.onmessage!({ data: { file: f, companions: [], list: [] } });
  await vi.waitFor(() => expect(told).toHaveLength(1), 20_000);
  const [r] = told;
  if (!r || !('preview' in r)) throw new Error(JSON.stringify(r));
  return r.preview;
}

it('names the part that was repaired, and does not call a part repaired that only lost triangles without any area', async () => {
  // A face that is there twice, and one between a corner and itself.
  const twice = F[11]!, flat = [1, 2, 2];
  expect(await look(file(['Foot', []], ['Top', [twice]], ['Post', [flat]]))).toMatchObject({ count: 3, repairs: 1, broken: 0, mended: ['Top'] });
  expect(await look(file(['Foot', []], ['Post', [flat]]))).toMatchObject({ count: 2, repairs: 0, broken: 0, mended: [] });
}, 60_000);
