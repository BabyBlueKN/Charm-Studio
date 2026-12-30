// @vitest-environment node
/** The app's own server against a stand-in for the graphics computer and one for Codex: nothing leaves this computer. */
import { createServer, type Server } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { chatCommand } from '../../chatServer';
import { generateBridge } from '../../generateServer';
import { standIn, type StandIn } from '../../../../tools/fixtures/image-to-3d-stand-in.mjs';

const dir = mkdtempSync(join(tmpdir(), 'charm-generate-test-')), settings = join(dir, 'computer.json'), log = join(dir, 'codex.log'), secret = 's'.repeat(40);
const box = readFileSync(new URL('../../../../tools/fixtures/image-to-3d-box.glb', import.meta.url));
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==', front = { data: png, type: 'image/png' };
const changed = { CHARM_I23D_SETTINGS: settings, CHARM_CODEX: join(dir, 'codex.js'), CODEX_HOME: join(dir, 'codex-home'), CHARM_MCP_TOKEN: 'private-1', OPENAI_API_KEY: 'private-2' };
const env = Object.fromEntries(Object.keys(changed).map((k) => [k, process.env[k]]));
/** What the stand-in for Codex answers. In a file: nothing of the surroundings of this server reaches it. */
const answers = join(dir, 'answers.txt'), pretend = (said: string) => writeFileSync(answers, said);
const calls = () => readFileSync(log, 'utf8').trim().split('\n').map((l) => { const { mode, pictures } = JSON.parse(l); return { mode, pictures }; });
let server: Server, url = '', computer: StandIn | null = null;

beforeAll(async () => {
  // Draws by copying the picture; the check answers what was told with `pretend`.
  writeFileSync(join(dir, 'codex.js'), `
    const fs = require('node:fs'), path = require('node:path'), a = process.argv; let input = '';
    process.stdin.on('data', (d) => { input += d; }).on('end', () => {
      const pictures = a.flatMap((v, i) => (a[i - 1] === '-i' ? [v] : [])), how = fs.readFileSync(${JSON.stringify(answers)}, 'utf8');
      const draws = !a.includes('--output-schema');
      const keepPicture = (b) => {
        const id = '01a2c4db-04fa-78e0-8263-' + String(process.pid).padStart(12, '0'), folder = path.join(process.env.CODEX_HOME, 'generated_images', id);
        console.log(JSON.stringify({ type: 'thread.started', thread_id: id }));
        fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'exec-1.png'), b);
      };
      fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ mode: draws ? 'draw' : 'check', pictures, args: a.slice(2), env: process.env }) + '\\n');
      if (!pictures.every((p) => fs.existsSync(p))) process.exit(4);
      if (how === 'slow') return setTimeout(() => undefined, 60000);
      if (how === 'limit') { process.stderr.write('usage limit reached'); process.exit(1); }
      if (draws) keepPicture(fs.readFileSync(pictures[0])); else fs.writeFileSync(a[a.indexOf('-o') + 1], how);
    });`);
  Object.assign(process.env, changed);
  const bridge = generateBridge(secret, () => true);
  server = createServer((req, res) => void bridge(req as never, res as never, () => undefined));
  await new Promise<void>((go) => server.listen(0, '127.0.0.1', go));
  url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
});
afterEach(async () => { await computer?.end(); computer = null; rmSync(settings, { force: true }); rmSync(log, { force: true }); });
afterAll(() => {
  server.close();
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  rmSync(dir, { recursive: true, force: true });
});
const rent = async (o: Partial<Parameters<typeof standIn>[0]> = {}, change: object = {}): Promise<StandIn> => {
  computer = await standIn({ model: box, ...o });
  writeFileSync(settings, JSON.stringify({ ...computer.settings, run: 'gen_a', ...change }));
  return computer;
};
const send = (action: string, data: object = {}, auth = secret): Promise<Response> => fetch(url, { method: 'POST', body: JSON.stringify({ action, run: 'gen_a', ...data }), headers: { Authorization: 'Bearer ' + auth, 'Content-Type': 'application/json' } });
const ask = async (action: string, data: object = {}) => { const r = await send(action, data); return { code: r.status, ...(await r.json()) }; };

it('takes the pictures to a model and has the computer removed, without telling the page its address', async () => {
  const c = await rent();
  const status = await ask('status');
  expect(status).toMatchObject({ code: 200, wishes: true, computer: { state: 'ready', gpu: 'Stand-in', pricePerHour: 0.59 } });
  expect(JSON.stringify(status)).not.toContain(c.settings.token);
  expect(JSON.stringify(status)).not.toContain(c.settings.url);
  expect((await ask('limit', { limitUsd: 0.5 })).code).toBe(200);
  // 0.50 dollars at 0.59 an hour are 50 minutes, less the time that removing takes.
  expect(c.how.until).toBeGreaterThan(2900);
  expect(c.how.until).toBeLessThan(2962);
  const { job } = await ask('start', { pictures: { front, back: front }, heightMm: 90 });
  expect(c.seen.at(-1)).toMatchObject({ url: '/jobs', sent: { image: png, options: { heightMm: 90 }, views: { back: png } } });
  expect(await ask('check', { job })).toMatchObject({ state: 'done' });
  expect(Buffer.from(await (await send('model', { job })).arrayBuffer()).equals(box)).toBe(true);
  expect(await ask('drop', { job })).toMatchObject({ dropped: true });
  expect(await ask('check', { job })).toMatchObject({ state: 'gone' });
  expect(await ask('remove')).toMatchObject({ gone: true, computer: { pricePerHour: 0.59 } });
  expect(c.how.gone).toBe(true);
  expect(existsSync(settings)).toBe(false);
  expect(await ask('status')).toMatchObject({ computer: null });
  expect(await ask('remove')).toMatchObject({ gone: true, computer: null });
});

it('gives the request of a run a number, which does not count any more once that run was stopped', async () => {
  const asked = () => readdirSync(settings.replace(/\.json$/, '-asked')).map((f) => f.slice(0, -5));
  const { approval } = await ask('request', { limitUsd: 0.5 });
  expect(approval).toMatch(/^[a-z0-9]{12}$/);
  expect(await ask('request', { limitUsd: 0.5 })).toMatchObject({ approval });
  const { approval: less } = await ask('request', { limitUsd: 0.2 });
  expect([less === approval, asked()]).toEqual([false, [less]]);
  // The stop of another run leaves it.
  await ask('remove', { run: 'gen_b' });
  expect(asked()).toEqual([less]);
  expect(await ask('remove')).toMatchObject({ gone: true, computer: null });
  expect(asked()).toEqual([]);
  // Nor when the next run takes over from it, or it is deleted.
  await ask('request', { limitUsd: 0.5 });
  await ask('give', { from: ['gen_a'], to: 'gen_b' });
  expect(asked()).toEqual([]);
  await ask('request', { limitUsd: 0.5 });
  await ask('withdraw');
  expect(asked()).toEqual([]);
  await rent();
  expect(await ask('request', { limitUsd: 0.5 })).toMatchObject({ approval: null });
});

it('a computer that is only being started when its run is stopped is not wanted, until that goes on', async () => {
  const wanted = () => JSON.parse(readFileSync(settings, 'utf8')) as { unwanted?: boolean };
  await rent({}, { url: undefined });
  expect(await ask('remove')).toMatchObject({ gone: false, computer: { connected: false } });
  expect(wanted().unwanted).toBe(true);
  expect(await ask('status')).toMatchObject({ computer: { connected: false } });
  expect(wanted().unwanted).toBe(false);
});

it('removes a computer that is there also while another program is at the records, but does not say then that there is none', async () => {
  const lock = settings.replace(/\.json$/, '-lock'), c = await rent();
  mkdirSync(lock);
  try {
    expect(await ask('remove', { run: 'gen_b' })).toMatchObject({ code: 502 });
    expect(await ask('request', { run: 'gen_b', limitUsd: 0.5 })).toMatchObject({ code: 502 });
    expect(await ask('remove')).toMatchObject({ gone: true });
    expect(c.how.gone).toBe(true);
  } finally { rmdirSync(lock); }
});

it('says that the computer is gone only after RunPod said so', async () => {
  // RunPod refuses: the computer is still there and says it.
  const c = await rent();
  c.how.refuse = true;
  expect(await ask('remove')).toMatchObject({ gone: false, computer: { pricePerHour: 0.59 } });
  expect(await ask('status')).toMatchObject({ computer: { state: 'ready' } });
  // Silent: it may be gone or not. Its address is kept, so that it can be asked again.
  c.how.silent = true;
  expect(await ask('remove')).toMatchObject({ gone: false });
  expect(existsSync(settings)).toBe(true);
  // One lost answer on the way to a yes is no yes either, and the next one is.
  c.how.silent = c.how.refuse = false;
  expect(await ask('remove')).toMatchObject({ gone: true });
  expect(existsSync(settings)).toBe(false);
});

it('lets only the run that rented a computer use it, tell it a limit and remove it', async () => {
  const c = await rent(), other = { run: 'gen_b' }, { computer: own } = await ask('status');
  expect(own).toMatchObject({ run: 'gen_a', state: 'ready' });
  // Another run is told that there is one, and nothing more.
  expect(await ask('status', other)).toMatchObject({ computer: null, other: { run: 'gen_a', state: 'ready' } });
  expect(await ask('on', { ...other, limitUsd: 0.1 })).toMatchObject({ computer: null });
  for (const by of [other, { ...other, id: own.id }]) {
    expect((await ask('limit', { ...by, limitUsd: 0.1 })).code).toBe(409);
    expect((await ask('start', { ...by, pictures: { front } })).code).toBe(409);
    expect(await ask('remove', by)).toMatchObject({ gone: true, computer: null });
  }
  // Nobody's page may show it, but not tell it a limit; nothing said removes nothing.
  expect(await ask('on', { run: undefined, limitUsd: 0.1 })).toMatchObject({ computer: { state: 'on', told: false } });
  expect(await ask('remove', { run: undefined })).toMatchObject({ computer: null });
  expect(c.how).toMatchObject({ gone: false, until: null });
  // Given on by the device that has both runs.
  await ask('give', { from: ['gen_z'], to: 'gen_b' });
  expect(await ask('status', other)).toMatchObject({ computer: null });
  await ask('give', { from: ['gen_z', 'gen_a'], to: 'gen_b' });
  expect(await ask('status')).toMatchObject({ computer: null });
  expect(await ask('remove', other)).toMatchObject({ gone: true, computer: { run: 'gen_b' } });
  expect(c.how.gone).toBe(true);
});

it('gives one without a number to no run, unless that knows it by name, and the person can remove it', async () => {
  const c = await rent({}, { run: undefined });
  expect(await ask('status')).toMatchObject({ computer: null, other: { run: null } });
  expect(await ask('remove')).toMatchObject({ computer: null });
  expect(c.how.gone).toBe(false);
  const { computer: seen } = await ask('on', { run: undefined });
  expect(await ask('limit', { id: seen.id, limitUsd: 0.5 })).toMatchObject({ code: 200 });
  expect(await ask('remove', { run: undefined, id: seen.id })).toMatchObject({ gone: true, computer: { id: seen.id } });
});

it('says while a run waits that a record cannot be read, which is not "none"', async () => {
  writeFileSync(settings, '{');
  expect(await ask('status')).toMatchObject({ computer: null, unsure: true });
});

it('removes only the computer that is meant, also when another one is connected while it goes', async () => {
  const a = await rent(), { computer: first } = await ask('on'), b = await standIn({ model: box });
  try {
    a.how.meanwhile = () => writeFileSync(settings, JSON.stringify({ ...b.settings, run: 'gen_a' }));
    expect(await ask('remove', { id: first.id, startedAt: first.startedAt })).toMatchObject({ gone: true, computer: { startedAt: a.settings.startedAt } });
    // The record of the second one is still there, and it is still on.
    expect(JSON.parse(readFileSync(settings, 'utf8'))).toMatchObject({ url: b.settings.url });
    expect(await ask('on')).toMatchObject({ computer: { state: 'on', startedAt: b.settings.startedAt } });
    // Asked for the first one again, it does not take the second one instead.
    expect(await ask('remove', { id: first.id })).toMatchObject({ gone: true, computer: null });
    expect(b.how.gone).toBe(false);
  } finally { await b.end(); }
});

it('keeps two rentals apart, names the older one, and knows one whose answer was lost', async () => {
  const folder = join(dir, 'computer-rentals'), a = await rent(), later = new Date(Date.now() + 1000).toISOString();
  mkdirSync(folder);
  try {
    // Kept before it was created: nobody knows its Pod yet.
    writeFileSync(join(folder, 'charm-3d-abc123.json'), JSON.stringify({ id: 'charm-3d-abc123', run: 'gen_a', token: 'b'.repeat(48), pricePerHour: 0.6, limitUsd: 0.5, startedAt: later }));
    expect(await ask('on', { run: undefined })).toMatchObject({ computer: { id: 'charm-3d-abc123', connected: false, state: 'away', older: a.settings.startedAt } });
    expect(await ask('remove', { id: 'charm-3d-abc123' })).toMatchObject({ gone: false });
    expect((await ask('forget', { startedAt: later })).code).toBe(200);
    expect(await ask('on')).toMatchObject({ computer: { state: 'on', older: null, startedAt: a.settings.startedAt } });
  } finally { rmSync(folder, { recursive: true }); }
});

it('leaves its run a word of one that is gone, until that has counted it, and no other run', async () => {
  const over = join(dir, 'computer-over'), record = { id: 'charm-3d-abc123', run: 'gen_a', token: 'b'.repeat(48), pricePerHour: 0.6, limitUsd: 0.5, startedAt: '2026-12-29T10:00:00.000Z' }, { startedAt } = record;
  try {
    for (const ran of [true, false, undefined]) {
      writeFileSync(settings, JSON.stringify(record));
      expect(await ask('forget', { startedAt, ran })).toMatchObject({ code: 200 });
      const word = { id: record.id, startedAt, pricePerHour: 0.6, ran: ran !== false };
      for (const action of ['on', 'status', 'remove']) expect(await ask(action)).toMatchObject({ computer: null, over: [word] });
      expect(await ask('on', { run: 'gen_b' })).not.toHaveProperty('over');
      expect(readFileSync(join(over, `${record.id}.json`), 'utf8')).not.toContain(record.token);
      await ask('counted', { id: record.id, run: 'gen_b' });
      expect(await ask('on')).toMatchObject({ over: [word] });
      await ask('counted', { id: record.id });
      expect(await ask('on')).not.toHaveProperty('over');
    }
    // Removed by a person on another device: its own run did not hear the answer. One that its run removes needs no word.
    const c = await rent({}, { id: record.id });
    expect(await ask('remove', { run: undefined, id: record.id })).toMatchObject({ gone: true });
    expect(await ask('on')).toMatchObject({ over: [{ startedAt: c.settings.startedAt, ran: true }] });
    await ask('counted', { id: record.id });
    await c.end();
    await rent({}, { id: record.id });
    expect(await ask('remove')).toMatchObject({ gone: true });
    expect(await ask('on')).not.toHaveProperty('over');
    // A word that cannot be read is not "none".
    writeFileSync(join(over, 'charm-3d-xxxxxx.json'), '{');
    expect(await ask('status')).toMatchObject({ computer: null, unsure: true });
  } finally { rmSync(over, { recursive: true, force: true }); }
});

it('moves a limit only earlier, unless a new amount was named, and never beyond what the computer was rented for', async () => {
  const c = await rent();
  await ask('limit', { limitUsd: 0.3 });
  const first = c.how.until!;
  // Another window with a larger allowance.
  await ask('on', { limitUsd: 3 });
  await ask('limit', { limitUsd: 3 });
  expect(c.how.until).toBe(first);
  await ask('limit', { limitUsd: 0.5, more: true });
  expect(c.how.until).toBeGreaterThan(first + 600);
  writeFileSync(settings, JSON.stringify({ ...c.settings, run: 'gen_a', stopAt: new Date(Date.now() + 600_000).toISOString() }));
  await ask('limit', { limitUsd: 3, more: true });
  expect(c.how.until).toBeLessThanOrEqual(510);
  writeFileSync(settings, JSON.stringify({ ...c.settings, run: 'gen_a', limitUsd: 0.1 }));
  await ask('limit', { limitUsd: 3, more: true });
  expect(c.how.until).toBeLessThanOrEqual(521);
});

it('forgets a computer that somebody has seen to be gone, but none that answers, and no other one', async () => {
  const c = await rent(), { startedAt } = c.settings;
  expect(await ask('forget', { startedAt })).toMatchObject({ code: 409, error: expect.stringContaining('still running') });
  c.how.silent = true;
  await ask('forget', { startedAt: '2026-01-01T00:00:00.000Z' });
  expect(existsSync(settings)).toBe(true);
  expect((await ask('forget', { startedAt })).code).toBe(200);
  expect(existsSync(settings)).toBe(false);
});

it('sees a computer that is on without using it, so that it still removes itself, and tells it the limit', async () => {
  expect(await ask('on', { limitUsd: 0.5 })).toMatchObject({ computer: null, unsure: false });
  const c = await rent({ loadMs: 60_000 });
  expect(await ask('on', { limitUsd: null })).toMatchObject({ computer: { state: 'on', told: false, pricePerHour: 0.59 } });
  expect(c.how.until).toBeNull();
  // Also while it is still getting ready.
  expect(await ask('on', { limitUsd: 0.5 })).toMatchObject({ computer: { state: 'on', told: true } });
  expect(c.how.until).toBeGreaterThan(2900);
  // Each answer of /health counts as use there.
  expect(c.seen.filter((s) => s.url === '/health')).toEqual([]);
  c.how.silent = true;
  expect(await ask('on', { limitUsd: 0.5 })).toMatchObject({ computer: { state: 'away', told: false } });
  // Where one is cannot be read: that is not "none".
  writeFileSync(settings, '{');
  expect(await ask('on', { limitUsd: 0.5 })).toMatchObject({ computer: null, unsure: true });
});

it('gives the same model for the same key, when the answer was lost', async () => {
  await rent();
  const send = (key: string) => ask('start', { pictures: { front }, key: key.repeat(32) });
  const first = await send('a');
  expect((await send('a')).job).toBe(first.job);
  expect((await send('b')).job).not.toBe(first.job);
});

it('uses no computer that cannot keep a limit', async () => {
  await rent({ old: true });
  expect(await ask('limit', { limitUsd: 0.5 })).toMatchObject({ code: 409, error: expect.stringContaining('older version') });
  // It still answers after it was asked to go: that is said, and it stays known.
  expect(await ask('remove')).toMatchObject({ gone: false });
  expect(existsSync(settings)).toBe(true);
  await computer!.end();
  await rent({}, { pricePerHour: undefined });
  expect(await ask('limit', { limitUsd: 0.5 })).toMatchObject({ code: 409, error: expect.stringContaining('price') });
  await computer!.end();
  await rent({}, { startedAt: new Date(Date.now() - 3_600_000).toISOString() });
  expect(await ask('limit', { limitUsd: 0.5 })).toMatchObject({ code: 409, error: 'The limit is reached.' });
});

it('says what went wrong on the computer, and that it does not answer', async () => {
  const c = await rent({ fail: 'no figure in the picture' }), { job } = await ask('start', { pictures: { front } });
  expect(await ask('check', { job })).toMatchObject({ state: 'failed', error: 'no figure in the picture' });
  c.how.silent = true;
  expect(await ask('check', { job })).toMatchObject({ state: 'away', pricePerHour: 0.59 });
  expect(await ask('status')).toMatchObject({ computer: { state: 'away' } });
  expect(await ask('remove')).toMatchObject({ gone: false });
});

it('refuses who is not paired, and what is no picture', async () => {
  expect((await send('status', {}, 'x'.repeat(40))).status).toBe(403);
  expect((await ask('nothing')).code).toBe(400);
  expect((await ask('constructor')).code).toBe(400);
  for (const pictures of [{}, { back: front }, { front, top: front }, { front: { data: png, type: 'image/svg+xml' } }]) expect((await ask('wishes', { drawing: number(), pictures, wishes: ['no hat'] })).code).toBe(400);
  for (const wishes of [[], [' '], Array(9).fill('x'), ['x'.repeat(201)]]) expect((await ask('wishes', { drawing: number(), pictures: { front }, wishes })).code).toBe(400);
});

let numbers = 0;
const number = (): string => (++numbers).toString(16).padStart(32, '0');
const drawn = async (drawing: string) => { for (;;) { const d = await ask('drawn', { drawing }); if (d.state !== 'working') return d; await new Promise((go) => setTimeout(go, 50)); } };
it('has the pictures changed by the wishes and looked at, and uses only those that fit', async () => {
  pretend(JSON.stringify({ fits: ['front'], done: [true, false], unsure: ['The back of the shoes'] }));
  const { drawing } = await ask('wishes', { drawing: number(), pictures: { front, back: front }, wishes: ['white shoes', 'no hat'] });
  expect(await drawn(drawing)).toMatchObject({ state: 'done', pictures: { front: png }, wishes: [true, false], unsure: ['The back of the shoes'] });
  // The back is drawn beside the new front, so that both show the same figure; the check may write nothing.
  expect(calls()).toEqual([
    { mode: 'draw', pictures: ['front.png'] }, { mode: 'draw', pictures: ['back.png', 'new-front.png'] }, { mode: 'check', pictures: ['front.png', 'new-front.png', 'back.png', 'new-back.png'] },
  ]);
  // Words inside a picture can use nothing: each step is as locked as the chat, and no secret of this server goes with it.
  const locked = chatCommand('Codex').args.slice(chatCommand('Codex').args.indexOf('exec'), -1);
  for (const l of readFileSync(log, 'utf8').trim().split('\n')) {
    const { args, env: around } = JSON.parse(l) as { args: string[]; env: Record<string, string> };
    expect(args.slice(0, locked.length)).toEqual(locked);
    expect(args.join(' ')).not.toMatch(/workspace-write|danger|--add-dir/);
    expect(Object.entries(around).filter(([k, v]) => k.startsWith('CHARM_') || /private-/.test(v))).toEqual([]);
  }
  expect(readdirSync(join(dir, 'codex-home', 'generated_images'))).toEqual([]);
  // Its folder goes a moment after the pictures are ready.
  await vi.waitFor(() => expect(readdirSync(tmpdir()).filter((f) => f.startsWith(`charm-generate-${process.pid}-`))).toEqual([]), { timeout: 5000 });
  // Another figure at the front: none is used, and no wish counts.
  pretend(JSON.stringify({ fits: ['back'], done: [true, true], unsure: [] }));
  const other = await ask('wishes', { drawing: number(), pictures: { front, back: front }, wishes: ['white shoes', 'no hat'] });
  expect(await drawn(other.drawing)).toMatchObject({ state: 'done', pictures: {}, wishes: [false, false] });
});

it('says that it did not work when no folder for the pictures can be made, and the server goes on', async () => {
  const names = ['TEMP', 'TMP', 'TMPDIR'] as const, before = names.map((n) => process.env[n]);
  for (const n of names) process.env[n] = join(dir, 'not', 'there');
  try {
    const { drawing } = await ask('figure', { drawing: number(), pictures: { front } });
    expect(await drawn(drawing)).toMatchObject({ state: 'failed', error: 'They could not be looked at.' });
  } finally { names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; }); }
});

it('has the pictures looked at before anything is rented, and draws nothing for it', async () => {
  const answer = { pictures: [{ from: 'front', figures: 1, whole: true }, { from: 'front', figures: 1, whole: true }], same: true, about: 'A bear.', parts: [{ name: 'body', color: 'brown' }], hidden: [] };
  pretend(JSON.stringify(answer));
  const { drawing } = await ask('figure', { drawing: number(), pictures: { front, back: front } });
  expect(await drawn(drawing)).toMatchObject({ state: 'done', figure: { about: 'A bear.', parts: [{ name: 'body', color: 'brown' }], trouble: 'The picture of the back seems to show it from the front.' } });
  expect(calls()).toEqual([{ mode: 'check', pictures: ['front.png', 'back.png'] }]);
  pretend('a bear');
  expect(await drawn((await ask('figure', { drawing: number(), pictures: { front } })).drawing)).toMatchObject({ state: 'failed' });
  expect((await ask('figure', { drawing: number(), pictures: { back: front } })).code).toBe(400);
});

it('looks for the parts on the finished model, also without wishes', async () => {
  const seen = { data: png, type: 'image/jpeg' };
  pretend(JSON.stringify({ done: [], parts: ['yes', 'no'], unsure: [] }));
  const { drawing } = await ask('look', { drawing: number(), pictures: { front }, model: { front: seen }, wishes: [], parts: ['brown body', 'red scarf'] });
  expect(await drawn(drawing)).toMatchObject({ state: 'done', wishes: [], parts: [true, false] });
  for (const parts of [Array(13).fill('arm'), ['x'.repeat(200)], [7]]) expect((await ask('look', { drawing: number(), pictures: { front }, model: { front: seen }, wishes: [], parts })).code).toBe(400);
});

it('has the finished model looked at beside the pictures, and draws nothing for it', async () => {
  const seen = { data: png, type: 'image/jpeg' }, wishes = ['white shoes', 'no hat'];
  pretend(JSON.stringify({ done: [true, false], unsure: ['One hand is missing'] }));
  const { drawing } = await ask('look', { drawing: number(), pictures: { front }, model: { front: seen, back: seen }, wishes });
  const answer = await drawn(drawing);
  expect(answer).toMatchObject({ state: 'done', wishes: [true, false], unsure: ['One hand is missing'] });
  expect(answer).not.toHaveProperty('pictures');
  expect(calls()).toEqual([{ mode: 'check', pictures: ['front.png', 'model-front.jpg', 'model-back.jpg'] }]);
  // No answer in the form that was asked for is said, and never counts as done.
  pretend('looks good');
  expect(await drawn((await ask('look', { drawing: number(), pictures: { front }, model: { front: seen }, wishes })).drawing)).toMatchObject({ state: 'failed' });
  expect((await ask('look', { drawing: number(), pictures: { front }, model: {}, wishes })).code).toBe(400);
});

it('says when the allowance is used up, and can be stopped', async () => {
  pretend('limit');
  expect(await drawn((await ask('wishes', { drawing: number(), pictures: { front }, wishes: ['no hat'] })).drawing)).toMatchObject({ state: 'failed', error: 'The ChatGPT allowance is used up for now.' });
  pretend('slow');
  const { drawing } = await ask('wishes', { drawing: number(), pictures: { front }, wishes: ['no hat'] });
  expect((await ask('wishes', { drawing: number(), pictures: { front }, wishes: ['no hat'] })).code).toBe(409);
  expect(await ask('drawn', { drawing, stop: true })).toMatchObject({ state: 'gone' });
  // Stopped before it was asked for, as when the request was still on its way: it never begins.
  const late = number(), before = readFileSync(log, 'utf8');
  await ask('drawn', { drawing: late, stop: true });
  await ask('wishes', { drawing: late, pictures: { front }, wishes: ['no hat'] });
  expect(await ask('drawn', { drawing: late })).toMatchObject({ state: 'gone' });
  expect(readFileSync(log, 'utf8')).toBe(before);
  // The next one can begin as soon as that one has ended.
  pretend(JSON.stringify({ fits: ['front'], done: [true], unsure: [] }));
  for (let i = 0; ; i++) {
    const next = await ask('wishes', { drawing: number(), pictures: { front }, wishes: ['no hat'] });
    if (next.code === 200) { expect(await drawn(next.drawing)).toMatchObject({ state: 'done' }); break; }
    expect(i).toBeLessThan(100);
    await new Promise((go) => setTimeout(go, 50));
  }
});
