import { afterEach, expect, it, vi } from 'vitest';
import { madeOutside, madeTo, saveMade, type MadeFile } from '../printing/madeFiles';
import { openedWords, openInStudio, studioThere } from './studio';

const file = (name: string, type?: string): MadeFile => ({ file: name, bytes: new Uint8Array([1, 2, 3]), ...(type && { type }), job: { subject: 's', name, about: false, uses: [] } });
const saved = vi.hoisted(() => vi.fn<(bytes: Uint8Array, name: string) => void>());
vi.mock('@charm-studio/io', () => ({ downloadBytes: saved }));
afterEach(() => { madeTo.take = null; saved.mockClear(); vi.restoreAllMocks(); });

it('each file is sent with its name, one after another', async () => {
  const get = vi.fn((_at: unknown, _how?: RequestInit) => Promise.resolve(Response.json({ opened: true })));
  await openInStudio([file('Hase ä.3mf'), file('B.3mf')], get as typeof fetch);
  expect(get.mock.calls.map(([at, how]) => [at, how!.method, (how!.headers as Record<string, string>)['X-Charm-Name']])).toEqual([['/__charm_studio', 'POST', 'Hase%20%C3%A4.3mf'], ['/__charm_studio', 'POST', 'B.3mf']]);
  expect(openedWords(2)).toContain('in 2 windows');
});
it('what went wrong is said in plain words, never as a word of the server', async () => {
  const of = (r: () => Promise<Response>) => openInStudio([file('A.3mf')], r as typeof fetch).catch((e: Error) => e.message);
  expect(await of(() => Promise.resolve(Response.json({ error: 'busy' }, { status: 429 })))).toBe('The computer is still opening another file. Try again in a moment.');
  expect(await of(() => Promise.resolve(Response.json({ error: 'odd <b>' }, { status: 500 })))).toMatch(/^Bambu Studio could not be opened with this file\. Save the file/);
  expect(await of(() => Promise.reject(new Error('net')))).toBe('The computer does not answer. Is it on, with Charm Studio running?');
  expect(await openInStudio([{ file: 'A.3mf', bytes: { length: 65 * 2 ** 20 } as Uint8Array }], () => { throw new Error('asked'); }).catch((e: Error) => e.message)).toMatch(/^The file is too large/);
});
it('it is there only when the server says so', async () => {
  const says = (r: Response | null) => studioThere((() => (r ? Promise.resolve(r) : Promise.reject(new Error()))) as typeof fetch);
  expect([await says(Response.json({ studio: true })), await says(Response.json({ slicer: true })), await says(new Response('', { status: 404 })), await says(null)]).toEqual([true, false, false, false]);
});
it('a save for the computer leaves the downloads alone, once; one that did not get there is not kept as saved', async () => {
  const told = vi.fn(), kept = vi.spyOn(madeOutside, 'saved'), take = vi.fn(() => Promise.resolve(true));
  madeTo.take = take;
  expect(await saveMade({ files: [file('A.3mf')], told })).toEqual(['A.3mf']);
  expect([take.mock.calls.length, saved.mock.calls.length, told.mock.calls.length, kept.mock.calls.length, madeTo.take]).toEqual([1, 0, 0, 1, null]);
  madeTo.take = () => Promise.resolve(false);
  expect(await saveMade({ files: [file('A.3mf')], told })).toBeNull();
  expect([saved.mock.calls.length, kept.mock.calls.length]).toEqual([0, 1]);
  // The next one is saved as always, and so is a file of another kind.
  await saveMade({ files: [file('A.3mf')], told });
  madeTo.take = take;
  await saveMade({ files: [file('test.3mf', 'application/octet-stream')], told });
  expect([saved.mock.calls.map(([, name]) => name), take.mock.calls.length]).toEqual([['A.3mf', 'test.3mf'], 1]);
});
