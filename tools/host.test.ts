import { copyFileSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer, readApp } from './host.mjs';

const root = mkdtempSync(join(tmpdir(), 'charm-host-')), dist = join(root, 'dist'), page = `<meta http-equiv="Content-Security-Policy"\n content="default-src 'self'">${'x'.repeat(500)}`;
let server: Server, port = 0;
/** Sent as written: `fetch` would tidy the path and set the host itself. */
const ask = (path: string, headers: Record<string, string> = {}, method = 'GET') => new Promise<{ code: number; headers: IncomingHttpHeaders; body: Buffer }>((done, fail) => {
  request({ host: '127.0.0.1', port, path, method, headers }, (r) => {
    const parts: Buffer[] = [];
    r.on('data', (d: Buffer) => parts.push(d)).on('end', () => done({ code: r.statusCode!, headers: r.headers, body: Buffer.concat(parts) }));
  }).on('error', fail).end();
});

beforeAll(async () => {
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(root, 'secret.txt'), 'secret');
  writeFileSync(join(dist, 'index.html'), page);
  writeFileSync(join(dist, 'assets', 'k-1.wasm'), Buffer.alloc(4000, 1));
  writeFileSync(join(dist, 'assets', 'c-1.mp4'), Buffer.from('0123456789'));
  writeFileSync(join(dist, 'assets', 'k-1.js.map'), '{}');
  cpSync(new URL('../apps/web/public/icons', import.meta.url), join(dist, 'icons'), { recursive: true });
  copyFileSync(new URL('../apps/web/public/manifest.webmanifest', import.meta.url), join(dist, 'manifest.webmanifest'));
  writeFileSync(join(dist, '.env'), 'secret');
  server = appServer(await readApp(dist)) as Server;
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
  port = (server.address() as AddressInfo).port;
});
afterAll(async () => {
  await new Promise((done) => { server.close(done); });
  rmSync(root, { recursive: true, force: true });
});

describe('the server for the owner\'s own devices', () => {
  it('gives the page and its files, small when asked, with the right type and rules', async () => {
    const p = await ask('/');
    expect([p.code, p.body.toString()]).toEqual([200, page]);
    expect(p.headers).toMatchObject({ 'cache-control': 'no-cache', 'content-security-policy': "default-src 'self'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff' });
    const w = await ask('/assets/k-1.wasm?v=1', { 'Accept-Encoding': 'br, gzip' });
    expect(w.headers).toMatchObject({ 'content-type': 'application/wasm', 'content-encoding': 'gzip' });
    expect(w.headers['cache-control']).toContain('immutable');
    expect(gunzipSync(w.body)).toEqual(Buffer.alloc(4000, 1));
    // With the rules of the page a worker could not start the geometry kernel (found 2026-12-22).
    expect(w.headers['content-security-policy']).toBeUndefined();
    expect((await ask('/', { 'If-None-Match': p.headers.etag! })).code).toBe(304);
    const head = await ask('/', {}, 'HEAD');
    expect([head.code, head.body.length]).toEqual([200, 0]);
  });

  it('gives a clip in the pieces a phone asks for', async () => {
    const piece = async (range?: string) => { const r = await ask('/assets/c-1.mp4', { 'Accept-Encoding': 'gzip', ...(range && { Range: range }) }); return [r.code, r.headers['content-range'], r.body.toString()]; };
    expect(await piece()).toEqual([200, undefined, '0123456789']);
    expect(await piece('bytes=0-1')).toEqual([206, 'bytes 0-1/10', '01']);
    expect(await piece('bytes=4-')).toEqual([206, 'bytes 4-9/10', '456789']);
    expect(await piece('bytes=8-99')).toEqual([206, 'bytes 8-9/10', '89']);
    expect(await piece('bytes=-3')).toEqual([206, 'bytes 7-9/10', '789']);
    expect(await piece('bytes=10-')).toEqual([416, 'bytes */10', '']);
    expect((await ask('/assets/c-1.mp4')).headers).toMatchObject({ 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': '10' });
  });

  it('can be put on a Home Screen: a valid manifest, and its icons in the sizes it says', async () => {
    const m = await ask('/manifest.webmanifest'), said = JSON.parse(m.body.toString()) as { name: string; display: string; start_url: string; scope: string; icons: { src: string; sizes: string; type: string; purpose: string }[] };
    // The rules of the page allow it: they name no other place for a manifest than the page's own.
    expect(m.headers).toMatchObject({ 'content-type': 'application/manifest+json', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
    expect(said).toMatchObject({ name: 'Charm Studio', display: 'standalone', start_url: '/', scope: '/' });
    expect(said.icons.map((i) => `${i.sizes} ${i.purpose}`)).toEqual(['192x192 any', '512x512 any', '512x512 maskable']);
    for (const { src, sizes, type } of [...said.icons, { src: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }]) {
      const icon = await ask(src);
      expect([icon.code, icon.headers['content-type']], src).toEqual([200, type]);
      expect(`${icon.body.readUInt32BE(16)}x${icon.body.readUInt32BE(20)}`, src).toBe(sizes);
    }
  });

  it('gives nothing else: no path out of the folder, no hidden file or source map, no assistant, no writing', async () => {
    for (const path of ['/../secret.txt', '/..%2fsecret.txt', '/assets/..%5c..%5c..%5csecret.txt', '/%2e%2e/secret.txt', '/.env', '/assets/k-1.js.map', '/assets', '/__charm_chat', '/__charm_pair', '/__charm_mcp', '/__charm_splitter']) expect((await ask(path)).code, path).toBe(404);
    expect((await ask('/%')).code).toBe(400);
    expect((await ask('/__charm_status')).body.toString()).toBe('{}'); // no helper here
    for (const method of ['POST', 'PUT', 'DELETE']) expect((await ask('/', {}, method)).code).toBe(405);
  });

  it('answers another name only for someone signed in to Tailscale', async () => {
    const Host = 'desktop.example.ts.net';
    expect((await ask('/', { Host })).code).toBe(403);
    expect((await ask('/', { Host: 'localhost.example.com' })).code).toBe(403);
    expect((await ask('/', { Host, 'Tailscale-User-Login': 'owner@example.com' })).code).toBe(200);
    expect((await ask('/', { Host: 'localhost:4180' })).code).toBe(200);
    // Passed on by Tailscale, the name is what the visitor sent: from the internet (Funnel) it may say this PC, and a login there is not to be believed.
    const passed = { Host: '127.0.0.1', 'X-Forwarded-For': '203.0.113.9', 'X-Forwarded-Host': '127.0.0.1', 'X-Forwarded-Proto': 'https' };
    expect((await ask('/', passed)).code).toBe(403);
    expect((await ask('/', { Host: '127.0.0.1', 'Tailscale-Funnel-Request': '?1' })).code).toBe(403);
    expect((await ask('/', { ...passed, 'Tailscale-Funnel-Request': '?1', 'Tailscale-User-Login': 'owner@example.com' })).code).toBe(403);
    expect((await ask('/', { ...passed, Host, 'Tailscale-User-Login': 'owner@example.com' })).code).toBe(200);
  });

  it('says what is missing when the app was not built', async () => {
    mkdirSync(join(root, 'empty'));
    await expect(readApp(join(root, 'empty'))).rejects.toThrow('npm run build');
    await expect(readApp(join(root, 'none'))).rejects.toThrow('npm run build');
  });
});
