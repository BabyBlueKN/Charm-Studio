// @vitest-environment node
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Readable } from 'node:stream';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { deflateSync } from 'node:zlib';
import { checkPrompt, checkSpec, itemsPrompt, measuredProblems, parseAngle, parseCheck, parseItems, redrawPrompt, styleRules } from './redrawPrompt';
import { chatCommand } from '../../chatServer';
import { askCodex, clearLeft, runOf } from '../../pictureHelper';
import { redrawBridge, redrawProviders } from '../../redrawServer';

const style = readFileSync(new URL('../../../../docs/ARTWORK_STYLE.md', import.meta.url), 'utf8');
const spec = { request: 'the brown bear on the bottom left, smaller tie', longestMm: 75, minLineMm: contourDefaults.minFeatureWidthMm, minGapMm: contourDefaults.minGapMm };

describe('redraw instruction', () => {
  it('sends only the house-style rules, with the owner\'s pose and straightening rules', () => {
    const rules = styleRules(style);
    expect(rules.length).toBeGreaterThanOrEqual(10);
    expect(rules.some((r) => /head tilt/.test(r))).toBe(true);
    expect(rules.some((r) => /^Draw the item in the same orientation as in the photo/.test(r))).toBe(true);
    expect(rules.join(' ')).not.toMatch(/Sources:|@charm-studio/);
  });

  it('states the request and the standard\'s minimums at the chosen size', () => {
    const text = redrawPrompt(spec, styleRules(style));
    expect(text).toContain('"the brown bear on the bottom left, smaller tie"');
    expect(text).toContain('longest side will be 75 mm');
    expect(text).toContain(`Never thinner than ${contourDefaults.minFeatureWidthMm} mm (1/150 of the item's longest side)`);
    expect(text).toContain(`at least ${contourDefaults.minGapMm} mm (1/125 of the item's longest side)`);
    // Codex may write nothing: the server takes the picture and reads the angle in the answer.
    expect(text).toContain('save or write no file');
    expect(text).toContain('answer with that angle alone');
  });

  it('reads the reported angle, and 0 when unusable', () => {
    expect(parseAngle('-12')).toBe(-12);
    expect(parseAngle(' 7.25 deg\n')).toBe(7.3);
    expect(parseAngle('15°')).toBe(15);
    expect(parseAngle('about 10')).toBe(0);
    expect(parseAngle('200')).toBe(0);
    expect(parseAngle(null)).toBe(0);
  });

  it('adds the stamp photo and the previous attempt\'s fixes to the redraw, and builds the check', () => {
    const text = redrawPrompt(spec, styleRules(style), { reference: true, fixes: ['Separate the frame from the wheels'] });
    expect(text).toMatch(/printed stamp of the same design .*, and a previous attempt/);
    expect(text).toContain('make exactly these fixes:\n- Separate the frame from the wheels');
    const check = checkPrompt(spec, { reference: true });
    expect(check).toContain('Do not create, edit or generate any image');
    expect(check).toContain(`closer than ${contourDefaults.minGapMm} mm at the final size`);
    expect(check).toContain('(3) the line drawing to check');
    expect(check).toContain('if the request stresses nothing, this rule does not apply');
    expect(check).toContain('Most differences are soft');
  });

  it('turns the import\'s measurement into hard problems with places, and thin lines into a note', () => {
    const m = { gaps: [{ widthMm: 0.12, x: 0.1, y: 0.1 }, { widthMm: 0.3, x: 0.9, y: 0.9 }], thin: [{ widthMm: 0.4, x: 0.5, y: 0.5 }], longestMm: 60 };
    const p = measuredProblems(m, spec);
    expect(p.hard).toEqual([`Measured at ${spec.longestMm} mm: 2 places where separate parts, or the inside of a small loop, are narrower than ${spec.minGapMm} mm (narrowest 0.12 mm), at the upper left, lower right. They would fill in when printed.`]);
    expect(p.fixes[0]).toContain('At the upper left, lower right of the drawing');
    expect(p.fixes[0]).toContain('as solid dots');
    expect(p.soft).toEqual([`1 line is thinner than ${spec.minLineMm} mm (at the centre); the import thickens it.`]);
    expect(measuredProblems({ gaps: [], thin: [], longestMm: 60 }, spec)).toEqual({ hard: [], soft: [], fixes: [] });
    expect(measuredProblems({ gaps: [], nearJoins: [{ widthMm: 0.1, x: 0.5, y: 0.5 }, { widthMm: 0.2, x: 0.1, y: 0.1 }], thin: [], longestMm: 60 }, spec))
      .toEqual({ hard: [], fixes: [], soft: ['2 places where a line ends just short of the line it meets, or two lines meet at a sharp angle; they join when printed, as drawn.'] });
  });

  it('reads the checker\'s answer, and nothing else', () => {
    const ok = { elements: [{ name: 'a', present: true, matches: false, note: 'n' }], extra: [], hard: ['x'], soft: [], fixes: ['y'] };
    expect(parseCheck(JSON.stringify(ok))).toEqual(ok);
    expect(parseCheck('```json\n' + JSON.stringify(ok) + '\n```')).toEqual(ok);
    expect(parseCheck('{"pass":true}')).toBeNull();
    expect(parseCheck('not json')).toBeNull();
  });

  it('refuses bad sizes and requests', () => {
    expect(checkSpec(spec)).toEqual(spec);
    expect(checkSpec({ ...spec, request: ' ' })).toBeNull();
    expect(checkSpec({ ...spec, request: 'x'.repeat(601) })).toBeNull();
    expect(checkSpec({ ...spec, longestMm: 5 })).toBeNull();
    expect(checkSpec({ ...spec, minLineMm: Number.NaN })).toBeNull();
  });
});

function crc32(b: Buffer): number {
  let c = ~0;
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return ~c >>> 0;
}

describe('redraw server', () => {
  const pairing = 'p'.repeat(40);
  const dir = mkdtempSync(join(tmpdir(), 'charm-redraw-test-'));
  const keep = join(dir, 'kept');
  const log = join(dir, 'calls.log');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==', 'base64');
  const host = '127.0.0.1:4173';
  const handle = redrawBridge(pairing, host, keep);
  // What the stand-in does is in a file: nothing of the surroundings of this server reaches it.
  const fakeFile = join(dir, 'fake.json'), pretend = (how: object) => writeFileSync(fakeFile, JSON.stringify(how));
  const secrets = { CHARM_PAIRING_CODE: 'private-1', CHARM_MCP_TOKEN: 'private-2', OPENAI_API_KEY: 'private-3', ANTHROPIC_API_KEY: 'private-4', NODE_OPTIONS_OF_OURS: 'private-5' };
  const before = Object.fromEntries(['CODEX_HOME', 'CHARM_CODEX', ...Object.keys(secrets)].map((k) => [k, process.env[k]]));
  const calls = () => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { mode: string; imgs: string[]; args: string[]; env: Record<string, string>; fixes: boolean; request?: string });

  beforeAll(() => {
    // A stand-in for Codex. Drawing (no schema): checks the instruction and images, keeps the picture where Codex
    // does and answers with an angle. Checking: the first check finds a hard problem, the second passes.
    const fake = join(dir, 'codex.js');
    writeFileSync(fake, `
      const fs = require('node:fs'), path = require('node:path');
      const a = process.argv, imgs = a.flatMap((v, i) => (a[i - 1] === '-i' ? [v] : []));
      let input = ''; process.stdin.on('data', (d) => { input += d; }).on('end', () => {
        const plan = a.includes('items-schema.json'), how = JSON.parse(fs.readFileSync(${JSON.stringify(fakeFile)}, 'utf8'));
        const draws = !a.includes('--output-schema');
        const keepPicture = (b) => {
          const id = '01a2c4db-04fa-78e0-8263-' + String(process.pid).padStart(12, '0'), folder = path.join(process.env.CODEX_HOME, 'generated_images', id);
          console.log(JSON.stringify({ type: 'thread.started', thread_id: id }));
          fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'exec-1.png'), b);
        };
        fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ mode: plan ? 'plan' : draws ? 'draw' : 'check', args: a.slice(2), env: process.env, imgs, fixes: /make exactly these fixes/.test(input),
          request: (input.match(/request \\(which item, and any changes\\): "([^"]*)"/) || [])[1] }) + '\\n');
        if (!imgs.every((f) => fs.existsSync(f))) process.exit(4);
        // Planning (read-only, items schema): one item, or as many as it is told.
        if (plan) {
          if (!input.includes('separate cookie cutter')) process.exit(6);
          if (how.slowPlan) return setTimeout(() => process.exit(7), 1500);
          const k = how.items || 1;
          fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify({ items: Array.from({ length: k }, (_, i) => ({ name: 'Item ' + (i + 1), request: 'only item ' + (i + 1) })) }));
          return;
        }
        if (!draws) {
          if (!input.includes('hard:') || !fs.existsSync(a[a.indexOf('--output-schema') + 1])) process.exit(5);
          const n = fs.readFileSync(${JSON.stringify(log)}, 'utf8').split('\\n').filter((l) => l.includes('"mode":"check"')).length;
          const hard = n === 1 || how.stuck ? ['The frame touches the wheels'] : [];
          fs.writeFileSync(a[a.indexOf('-o') + 1], JSON.stringify({ elements: [{ name: 'frame', present: true, matches: n > 1, note: '' }], extra: [], hard, soft: ['Curl ends a little tighter'], fixes: hard.map((h) => 'Separate: ' + h) }));
          return;
        }
        if (!input.includes('stands upright as designed')) process.exit(3);
        setTimeout(() => { if (how.noPicture) { fs.writeFileSync('redraw.png', 'x'); return; } keepPicture(how.png ? fs.readFileSync(how.png) : Buffer.from('${png.toString('base64')}', 'base64')); fs.writeFileSync(a[a.indexOf('-o') + 1], '-12.34\\n'); }, 200);
      });`);
    Object.assign(process.env, secrets, { CHARM_CODEX: fake, CODEX_HOME: join(dir, 'codex-home') });
    pretend({});
  });
  afterEach(() => pretend({}));
  afterAll(() => {
    for (const [k, v] of Object.entries(before)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  });

  // Exercise the paired middleware in process, even where loopback connections are denied.
  const post = async (body: unknown, auth = pairing) => {
    const req = Object.assign(Readable.from([JSON.stringify(body)]), {
      method: 'POST', socket: { remoteAddress: '127.0.0.1' },
      headers: { host, origin: 'http://' + host, authorization: 'Bearer ' + auth, 'content-type': 'application/json' },
    });
    let result = '';
    const res = { statusCode: 200, setHeader() {}, end(text: string) { result = text; } };
    await handle(req as never, res as never, () => {});
    return new Response(result, { status: res.statusCode });
  };
  const start = { action: 'start', image: png.toString('base64'), type: 'image/png', ...spec };
  // Each round's measurement starts a tsx process (a few seconds under a loaded full run), so wait
  // up to 50 s; on timeout cancel the job, so the server is free for the next test.
  const finish = async (job: string) => {
    const end = Date.now() + 50_000;
    while (Date.now() < end) {
      const s = await (await post({ action: 'status', job })).json();
      if (s.state !== 'running') return s;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    await post({ action: 'cancel', job });
    for (let i = 0; i < 100; i++) {
      if ((await (await post({ action: 'status', job })).json()).state !== 'running') break;
      await new Promise((ok) => setTimeout(ok, 50));
    }
    throw new Error('timeout');
  };

  /** Two bars too close together, as a picture. */
  const closePng = () => {
    // Two 8 px bars 2 px apart, 300 px long: at the 70 mm test size the gap is about 0.5 mm.
    const W = 340, H = 80, rows: Buffer[] = [];
    for (let y = 0; y < H; y++) {
      const row = Buffer.alloc(W + 1, 255);
      row[0] = 0;
      if ((y >= 20 && y <= 27) || (y >= 30 && y <= 37)) row.fill(0, 21, 321);
      rows.push(row);
    }
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
      const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type), data])));
      return Buffer.concat([len, Buffer.from(type), data, crc]);
    };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
  };

  it('gives Claude one inline photo and no tools', async () => {
    const fake = join(dir, 'claude.js');
    writeFileSync(fake, `
      const args = process.argv;
      let data = '';
      process.stdin.on('data', chunk => data += chunk).on('end', () => {
        const blocks = JSON.parse(data).message.content;
        if (blocks.length !== 2 || blocks[0].source.data !== '${png.toString('base64')}' ||
            !blocks[1].text.includes('smallest gap of ${spec.minGapMm} mm') ||
            !blocks[1].text.includes('smooth mirrored curves') ||
            args[args.indexOf('--tools') + 1] !== '' || !args.includes('dontAsk') ||
            !args.includes('--strict-mcp-config') || !args.includes('stream-json')) process.exit(1);
        console.log(JSON.stringify({ type: 'result', result: '<svg></svg>' }));
      });
    `);
    const prior = process.env.CHARM_CLAUDE;
    process.env.CHARM_CLAUDE = fake;
    try {
      const forClaude = { ...start, provider: 'Claude' };
      expect((await post({ ...forClaude, reference: start.image, referenceType: start.type })).status).toBe(400);
      expect((await post({ ...forClaude, provider: 'other' })).status).toBe(400);
      const { job } = await (await post(forClaude)).json();
      expect(await finish(job)).toEqual({ state: 'done', svg: '<svg></svg>' });
      // The page turns the text into a picture and sends that back: kept like one from ChatGPT, and measured with the same words.
      const ask = (image: string, which = job) => post({ action: 'finish', job: which, image });
      expect((await ask(png.toString('base64'), 'nope')).status).toBe(404);
      expect((await ask(Buffer.from('no picture').toString('base64'))).status).toBe(400);
      const close = closePng();
      const [first, again] = await Promise.all([ask(close.toString('base64')), ask(close.toString('base64'))]);
      const item = await first.json();
      expect(await again.json()).toEqual(item);
      expect(readdirSync(keep).map((f) => readFileSync(join(keep, f)).equals(close))).toEqual([true]);
      // Where it is kept is not told: the path holds the name of the user.
      expect(Object.keys(item).sort()).toEqual(['angle', 'image', 'name', 'report']);
      expect(item.report).toMatchObject({ rounds: 1, checked: false, measured: true, pass: false });
      expect(item.report.hard).toEqual([expect.stringMatching(/^Measured at 75 mm: 1 place where separate parts, or the inside of a small loop, are narrower than 0\.6 mm/)]);
    } finally {
      if (prior) process.env.CHARM_CLAUDE = prior;
      else delete process.env.CHARM_CLAUDE;
    }
  }, 70_000);

  it('answers over a real connection, and only this page with its code', async () => {
    let answer: ReturnType<typeof redrawBridge>;
    const server = createServer((req, res) => { void answer(req, res, () => {}); });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    try {
      const port = (server.address() as AddressInfo).port, here = `127.0.0.1:${port}`;
      answer = redrawBridge(pairing, here, keep);
      const send = (body: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; body: Record<string, unknown> }>((ok, fail) => {
        const req = request({ host: '127.0.0.1', port, method: 'POST', headers: { origin: 'http://' + here, authorization: 'Bearer ' + pairing, 'content-type': 'application/json', ...headers } }, (res) => {
          let text = '';
          res.setEncoding('utf8').on('data', (d) => { text += d; }).on('end', () => ok({ status: res.statusCode!, body: JSON.parse(text) }));
        });
        req.on('error', fail);
        req.end(JSON.stringify(body));
      });
      expect((await send(start, { origin: 'http://elsewhere.example' })).status).toBe(403);
      expect((await send(start, { host: 'elsewhere.example' })).status).toBe(403);
      expect((await send(start, { authorization: 'Bearer wrong' })).status).toBe(403);
      // A photo of some megabytes arrives in many pieces.
      const { status, body } = await send({ ...start, image: Buffer.concat([png, Buffer.alloc(3_000_000, 7)]).toString('base64') });
      expect(status).toBe(200);
      expect((await send({ action: 'status', job: body.job })).body.state).toBe('running');
      await send({ action: 'cancel', job: body.job });
      let state: Record<string, unknown> = {};
      for (let i = 0; i < 200 && (state = (await send({ action: 'status', job: body.job })).body).state === 'running'; i++) await new Promise((ok) => setTimeout(ok, 50));
      expect(state).toEqual({ state: 'error', reason: 'Cancelled.' });
    } finally { await new Promise((ok) => server.close(ok)); }
  }, 70_000);

  it('redraws, checks, redraws with the fixes, and returns the checked picture with its report', async () => {
    writeFileSync(log, '');
    const r = await post({ ...start, reference: png.toString('base64'), referenceType: 'image/png' });
    expect(r.status).toBe(200);
    const s = await finish((await r.json()).job);
    expect(s.state).toBe('done');
    expect(s.items).toHaveLength(1);
    const it0 = s.items[0];
    expect(it0.name).toBe('Item 1');
    expect(Buffer.from(it0.image, 'base64').equals(png)).toBe(true);
    expect(it0.angle).toBe(-12.3);
    expect(it0.report).toEqual({ rounds: 2, checked: true, pass: true, hard: [], soft: ['Curl ends a little tighter'] });
    expect(JSON.stringify(s)).not.toContain(JSON.stringify(dir).slice(1, -1));
    expect(readdirSync(keep).some((f) => readFileSync(join(keep, f)).equals(png))).toBe(true);
    // Taken from where Codex kept it, and nothing of it stays there.
    expect(readdirSync(join(dir, 'codex-home', 'generated_images'))).toEqual([]);
    const seen = calls();
    expect(seen.map((c) => c.mode)).toEqual(['plan', 'draw', 'check', 'draw', 'check']);
    expect(seen[0]!.imgs).toEqual(['photo.png']);
    expect(seen[1]).toMatchObject({ imgs: ['photo.png', 'reference.png'], request: 'only item 1' });
    expect(seen[2]!.imgs).toEqual(['photo.png', 'reference.png', 'attempt-1-1.png']);
    expect(seen[3]).toMatchObject({ imgs: ['photo.png', 'reference.png', 'previous.png'], fixes: true });
    // Words inside a picture can use nothing: each step is as locked as the chat, and no secret of this server goes with it.
    const locked = chatCommand('Codex').args.slice(chatCommand('Codex').args.indexOf('exec'), -1);
    for (const { args, env } of seen) {
      expect(args.slice(0, locked.length)).toEqual(locked);
      expect(args[args.indexOf('--sandbox') + 1]).toBe('read-only');
      expect(args.join(' ')).not.toMatch(/workspace-write|danger|--add-dir/);
      expect(Object.values(env).filter((v) => /private-/.test(v))).toEqual([]);
      expect(Object.keys(env).filter((k) => k.startsWith('CHARM_'))).toEqual([]);
    }
  });

  it('says in words of its own that nothing was drawn, and leaves no photo behind', async () => {
    const ours = () => readdirSync(tmpdir()).filter((f) => f.startsWith(`charm-redraw-${process.pid}-`));
    pretend({ noPicture: true });
    expect(await finish((await (await post(start)).json()).job)).toEqual({ state: 'error', reason: 'The redraw failed. Try again or reword the request.' });
    await expect.poll(ours).toEqual([]);
  });

  it('a broken request does not end the redraw that is being planned', async () => {
    pretend({ slowPlan: true });
    const { job } = await (await post(start)).json();
    expect((await post(null)).status).toBe(400);
    expect((await (await post({ action: 'status', job })).json()).state).toBe('running');
    expect((await post(start)).status).toBe(409);
    await post({ action: 'cancel', job });
    expect(await finish(job)).toEqual({ state: 'error', reason: 'Cancelled.' });
  });

  it('refuses unpaired calls, bad input, unknown jobs and a second run at once', async () => {
    expect((await post(start, 'x'.repeat(40))).status).toBe(403);
    expect((await post({ ...start, type: 'image/gif' })).status).toBe(400);
    expect((await post({ ...start, longestMm: 1 })).status).toBe(400);
    expect((await post({ ...start, reference: 'x', referenceType: 'text/plain' })).status).toBe(400);
    expect((await post({ action: 'status', job: 'nope' })).status).toBe(404);
    const a = await post(start);
    expect((await post(start)).status).toBe(409);
    expect((await finish((await a.json()).job)).state).toBe('done');
  });

  it('counts lines the import measures as too close as a hard problem, and keeps redrawing', async () => {
    const file = join(dir, 'close.png');
    writeFileSync(file, closePng());
    pretend({ png: file });
    {
      writeFileSync(log, '');
      const s = await finish((await (await post({ ...start, longestMm: 70 })).json()).job);
      expect(s.state).toBe('done');
      expect(s.items[0].report.rounds).toBe(3);
      expect(s.items[0].report.pass).toBe(false);
      expect(s.items[0].report.hard).toEqual([expect.stringMatching(/^Measured at 70 mm: 1 place where separate parts, or the inside of a small loop, are narrower than 0\.6 mm/)]);
      expect(calls().filter((c) => c.fixes)).toHaveLength(2);
    }
  }, 70_000);

  it('draws each separate cookie the request asks for', async () => {
    pretend({ items: 2 });
    {
      writeFileSync(log, '');
      const s = await finish((await (await post(start)).json()).job);
      expect(s.state).toBe('done');
      expect(s.items.map((i: { name: string }) => i.name)).toEqual(['Item 1', 'Item 2']);
      const draws = calls().filter((c) => c.mode === 'draw');
      expect(draws.map((c) => c.request)).toEqual(['only item 1', 'only item 1', 'only item 2']);
    }
  }, 70_000);

  it('plans the items read-only, and falls back to the whole request', () => {
    expect(itemsPrompt(spec)).toContain('Do not create, edit or generate any image');
    expect(parseItems(JSON.stringify({ items: [{ name: 'Sleigh', request: 'the sleigh' }, { name: 'Plaque', request: 'the plaque' }] }), 'x')).toEqual([
      { name: 'Sleigh', request: 'the sleigh' }, { name: 'Plaque', request: 'the plaque' }]);
    expect(parseItems(JSON.stringify({ items: Array.from({ length: 9 }, (_, i) => ({ name: 'n', request: 'r' + i })) }), 'x')).toHaveLength(4);
    expect(parseItems('nonsense', 'the whole request')).toEqual([{ name: '', request: 'the whole request' }]);
    expect(parseItems(JSON.stringify({ items: [] }), 'all')).toEqual([{ name: '', request: 'all' }]);
  });

  it('stops when a round does not improve, and returns the best attempt', async () => {
    pretend({ stuck: true });
    {
      writeFileSync(log, '');
      const s = await finish((await (await post(start)).json()).job);
      expect(s.items[0].report).toMatchObject({ rounds: 2, pass: false, hard: ['The frame touches the wheels'] });
      expect(calls().filter((c) => c.mode === 'draw')).toHaveLength(2);
    }
  }, 70_000);

  it('cancels a running redraw', async () => {
    const { job } = await (await post(start)).json();
    await post({ action: 'cancel', job });
    expect(await finish(job)).toEqual({ state: 'error', reason: 'Cancelled.' });
    const again = await (await post(start)).json(); // free again
    expect(again.job).toBeTruthy();
    await post({ action: 'cancel', job: again.job });
  }, 70_000);
});

describe('Codex with pictures', () => {
  const base = mkdtempSync(join(tmpdir(), 'charm-pictures-test-'));
  afterAll(() => rmSync(base, { recursive: true, force: true }));

  it('takes the number of a run only from its first line, in the form it always has', () => {
    const id = '01a2c4db-04fa-78e0-8263-11c82546236e';
    expect(runOf(JSON.stringify({ type: 'thread.started', thread_id: id }))).toBe(id);
    for (const line of ['', 'x', 'null', JSON.stringify({ type: 'item.completed', thread_id: id }), JSON.stringify({ type: 'thread.started', thread_id: '../../sessions' }), JSON.stringify({ type: 'thread.started' })]) expect(runOf(line)).toBeNull();
  });

  it('takes no picture of another run, and says no when Codex cannot be started', async () => {
    const other = join(base, 'home', 'generated_images', '01a2c4db-04fa-78e0-8263-000000000000'), script = join(base, 'codex.js'), prior = process.env.CODEX_HOME;
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'exec-1.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    writeFileSync(script, "console.log(JSON.stringify({ type: 'thread.started', thread_id: '01a2c4db-04fa-78e0-8263-111111111111' })); console.log(JSON.stringify({ type: 'error', message: 'usage limit reached' }));");
    process.env.CODEX_HOME = join(base, 'home');
    try {
      const ask = { dir: base, images: [], prompt: 'x', timeoutMs: 20_000, running: () => undefined };
      expect(await askCodex({ command: process.execPath, args: [script] }, ask)).toMatchObject({ code: 0, picture: null, said: '', err: expect.stringContaining('usage limit') });
      expect(existsSync(join(other, 'exec-1.png'))).toBe(true);
      expect(await askCodex({ command: join(base, 'none.exe'), args: [] }, ask)).toMatchObject({ code: -1, picture: null });
    } finally { if (prior === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = prior; }
  });

  it('clears the photos that a crash left, and nothing of a program that runs or of others', async () => {
    const temp = join(base, 'temp'), old = new Date(Date.now() - 2 * 86_400_000), gone = 2 ** 22 - 3;
    const make = (name: string, aged = false) => { mkdirSync(join(temp, name), { recursive: true }); writeFileSync(join(temp, name, 'photo.png'), 'x'); if (aged) utimesSync(join(temp, name), old, old); };
    // Of a program that has ended, and of the versions before, which had no number.
    make(`charm-redraw-${gone}-aB3xY9`); make(`charm-generate-${gone}-aB3xY9`); make('charm-redraw-aB3xY9', true);
    // Of this one, of one that may still run, and what is not ours.
    const stay = [`charm-redraw-${process.pid}-aB3xY9`, `charm-generate-${process.ppid}-aB3xY9`, 'charm-generate-aB3xY9', 'charm-redraw-test-aB3xY9', 'charm-slicer-4180', 'photos'];
    for (const s of stay) make(s, s === 'photos' || s.includes('test') || s.includes('slicer'));
    await clearLeft(temp);
    expect(readdirSync(temp).sort()).toEqual([...stay].sort());
  });
});

describe('installed redraw programs', () => {
  it('asks Windows once for newest first and checks the actual file', async () => {
    const { codexCommand, storeLookup } = await import('../../codexCommand');
    const latest = join(tmpdir(), 'fake store', '10'), older = join(tmpdir(), 'fake store', '9');
    const exe = (dir: string) => join(dir, 'app', 'resources', 'codex.exe');
    const scripts: string[] = [];
    const lookup = storeLookup(script => { scripts.push(script); return [latest, older].join('\r\n'); });
    expect(codexCommand({}, 'win32', () => true, lookup)?.command).toBe(exe(latest));
    expect(codexCommand({}, 'win32', p => p === exe(older), lookup)?.command).toBe(exe(older));
    expect(codexCommand({}, 'win32', () => false, lookup)).toBeNull();
    expect(codexCommand({ CHARM_CODEX: 'missing.js' }, 'win32', () => false, lookup)).toBeNull();
    expect(codexCommand({ APPDATA: latest }, 'win32', () => true, lookup)?.args[0]).toMatch(/codex\.js$/);
    expect(scripts).toHaveLength(1);
    expect(scripts[0]).toMatch(/Get-AppxPackage -Name OpenAI.Codex.*version.*-Descending.*InstallLocation/);
  });

  it('runs a script that may only be read, but no program that may not be run', async () => {
    const { codexCommand, installed } = await import('../../codexCommand');
    // Mac and Linux: a file may be read, but not run by itself. Node reads a script, so that is enough for one.
    const readOnly = (_path: string, script?: boolean) => !!script;
    const node = process.execPath, js = join(tmpdir(), 'codex.js');
    expect(codexCommand({ CHARM_CODEX: js }, 'linux', readOnly)).toEqual({ command: node, args: [js] });
    expect(installed({ command: node, args: [js] }, {}, 'linux', readOnly)).toEqual({ command: node, args: [js] });
    expect(codexCommand({ APPDATA: tmpdir() }, 'win32', readOnly, () => [])?.args[0]).toMatch(/codex\.js$/);
    expect(codexCommand({ CHARM_CODEX: join(tmpdir(), 'codex') }, 'linux', readOnly)).toBeNull();
    expect(codexCommand({ PATH: tmpdir() }, 'linux', readOnly)).toBeNull();
  });

  it('offers no helper and starts nothing where neither program is installed', async () => {
    const names = ['CHARM_CODEX', 'CHARM_CLAUDE'] as const, before = names.map((n) => process.env[n]);
    for (const n of names) process.env[n] = join(tmpdir(), 'not-installed', n + '.js');
    try {
      expect(redrawProviders()).toEqual([]);
      const host = '127.0.0.1:4173', code = 'c'.repeat(40), handle = redrawBridge(code, host, join(tmpdir(), 'not-installed'));
      for (const provider of ['ChatGPT', 'Claude']) {
        const req = Object.assign(Readable.from([JSON.stringify({ action: 'start', provider })]), { method: 'POST', socket: { remoteAddress: '127.0.0.1' },
          headers: { host, origin: 'http://' + host, authorization: 'Bearer ' + code, 'content-type': 'application/json' } });
        let answer = '';
        const res = { statusCode: 200, setHeader() {}, end(text: string) { answer = text; } };
        await handle(req as never, res as never, () => {});
        expect([res.statusCode, JSON.parse(answer)]).toEqual([503, { reason: 'The selected helper is not installed.' }]);
      }
    } finally {
      names.forEach((n, i) => { if (before[i] === undefined) delete process.env[n]; else process.env[n] = before[i]; });
    }
  });

  it('caches failed queries and requires a real program on PATH', async () => {
    const { codexCommand, storeLookup } = await import('../../codexCommand');
    let tries = 0;
    const lookup = storeLookup(() => { tries++; throw new Error('timeout'); });
    expect(codexCommand({}, 'win32', () => false, lookup)).toBeNull();
    expect(codexCommand({ PATH: tmpdir() }, 'win32', () => true, lookup)?.command).toBe(join(tmpdir(), 'codex.exe'));
    expect(tries).toBe(1);
    expect(codexCommand({}, 'linux', () => false)).toBeNull();
  });
});
