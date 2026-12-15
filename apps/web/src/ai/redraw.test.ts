// @vitest-environment node
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contourDefaults } from '@charm-studio/defaults';
import { checkSpec, parseAngle, redrawPrompt, styleRules } from './redrawPrompt';
import { redrawBridge } from '../../redrawServer';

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
    expect(text).toContain('as redraw.png');
  });

  it('reads the reported angle, and 0 when unusable', () => {
    expect(parseAngle('-12')).toBe(-12);
    expect(parseAngle(' 7.25 deg\n')).toBe(7.3);
    expect(parseAngle('15°')).toBe(15);
    expect(parseAngle('about 10')).toBe(0);
    expect(parseAngle('200')).toBe(0);
    expect(parseAngle(null)).toBe(0);
  });

  it('refuses bad sizes and requests', () => {
    expect(checkSpec(spec)).toEqual(spec);
    expect(checkSpec({ ...spec, request: ' ' })).toBeNull();
    expect(checkSpec({ ...spec, request: 'x'.repeat(601) })).toBeNull();
    expect(checkSpec({ ...spec, longestMm: 5 })).toBeNull();
    expect(checkSpec({ ...spec, minLineMm: Number.NaN })).toBeNull();
  });
});

describe('redraw server', () => {
  const pairing = 'p'.repeat(40);
  const dir = mkdtempSync(join(tmpdir(), 'charm-redraw-test-'));
  const keep = join(dir, 'kept');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==', 'base64');
  let server: Server;
  let host = '';

  beforeAll(async () => {
    // A stand-in for Codex: checks it got the instruction and the photo, then writes the picture.
    const fake = join(dir, 'codex.js');
    writeFileSync(fake, `
      const fs = require('node:fs');
      let input = ''; process.stdin.on('data', (d) => { input += d; }).on('end', () => {
        const i = process.argv.indexOf('-i');
        if (!input.includes('stands upright as designed') || !fs.existsSync(process.argv[i + 1])) process.exit(3);
        setTimeout(() => { fs.writeFileSync('redraw.png', Buffer.from('${png.toString('base64')}', 'base64')); fs.writeFileSync('angle.txt', '-12.34\\n'); }, 400);
      });`);
    process.env.CHARM_CODEX = fake;
    let handle: ReturnType<typeof redrawBridge> | undefined;
    server = createServer((req, res) => (handle ??= redrawBridge(pairing, host, keep))(req as never, res as never, () => {}));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    host = '127.0.0.1:' + (server.address() as { port: number }).port;
  });
  afterAll(() => { server.close(); delete process.env.CHARM_CODEX; rmSync(dir, { recursive: true, force: true }); });

  const post = (body: unknown, auth = pairing) => fetch(`http://${host}/`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { Origin: 'http://' + host, Authorization: 'Bearer ' + auth, 'Content-Type': 'application/json' },
  });
  const photo = { image: png.toString('base64'), type: 'image/png', ...spec };

  it('returns the redraw and keeps a copy', async () => {
    const r = await post(photo);
    expect(r.status).toBe(200);
    const data = await r.json();
    expect(Buffer.from(data.image, 'base64').equals(png)).toBe(true);
    expect(data.angle).toBe(-12.3);
    expect(readdirSync(keep)).toHaveLength(1);
    expect(readFileSync(data.saved).equals(png)).toBe(true);
  });

  it('refuses unpaired calls, bad input and a second run at once', async () => {
    expect((await post(photo, 'x'.repeat(40))).status).toBe(403);
    expect((await post({ ...photo, type: 'image/gif' })).status).toBe(400);
    expect((await post({ ...photo, longestMm: 1 })).status).toBe(400);
    const [a, b] = await Promise.all([post(photo), post(photo)]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
});
