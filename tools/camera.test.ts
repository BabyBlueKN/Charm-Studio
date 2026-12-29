/** The camera picture of a printer at home (W-85), from a pretended one on this computer. No real camera was ever asked by these tests. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { hasPictures, newest, signIn } from './camera';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer } from './host.mjs';
// @ts-expect-error the same
import { doorOf } from './door.mjs';
import { pretendCamera, pretendCertificate, pretendPrinter, type Pretended, type PretendedCamera } from './pretendPrinter';
import { LIMITS, PRINTERS_PATH as AT, printerRequests, type PrinterRequests } from './printers';

const LOGIN = 'owner@example.com', HOST = 'pc.example.ts.net', SITE = `https://${HOST}`, SERIAL = '00PRETEND0000001', CODE = 'pretended-code', KEY = 'k'.repeat(43);
const own = { host: HOST, 'tailscale-user-login': LOGIN, 'sec-fetch-site': 'same-origin', 'x-charm-printers': '1' };
const jpeg = (fill: number, n = 5000) => Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.alloc(n, fill), Buffer.from([0xff, 0xd9])]);
const framed = (p: Buffer) => { const h = Buffer.alloc(16); h.writeUInt32LE(p.length, 0); return Buffer.concat([h, p]); };

let root = '', printer: Pretended, camera: PretendedCamera, asks: PrinterRequests, server: Server;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'charm-camera-')); });
async function start({ model = 'A1', limits = {}, certificate, code = CODE }: { model?: string; limits?: Partial<typeof LIMITS>; certificate?: Pretended['certificate']; code?: string } = {}) {
  printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: { command: 'push_status', gcode_state: 'IDLE' } });
  camera = await pretendCamera(certificate ?? printer.certificate, code);
  writeFileSync(join(root, 'printers.json'), JSON.stringify({ printers: [{ name: 'Workshop', model, address: '127.0.0.1', serial: SERIAL, code: CODE }] }));
  asks = await printerRequests({ file: join(root, 'printers.json'), login: LOGIN, site: SITE }, { port: printer.port, camera: camera.port, address: (a) => a === '127.0.0.1', limits: { ...LIMITS, ...limits } });
  server = appServer({ files: new Map(), rules: '' }, null, null, asks, doorOf(KEY)) as Server;
  await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
}
afterEach(async () => {
  asks?.close();
  server?.closeAllConnections();
  await new Promise((done) => { server.close(done); });
  await camera.close();
  await printer.close();
  await vi.waitFor(() => { rmSync(root, { recursive: true, force: true }); });
});
const ask = (path = '', headers: Record<string, string> = own, door = `/${KEY}`) => new Promise<{ code: number; type?: string; bytes: Buffer }>((done, fail) => {
  request({ host: '127.0.0.1', port: (server.address() as AddressInfo).port, path: door + AT + path, headers }, (r) => { const all: Buffer[] = []; r.on('data', (d: Buffer) => all.push(d)).on('end', () => done({ code: r.statusCode!, type: r.headers['content-type'], bytes: Buffer.concat(all) })); }).on('error', fail).end();
});
const heard = () => vi.waitFor(async () => { const { printers: [p] } = JSON.parse((await ask()).bytes.toString()) as { printers: { link: string; camera?: true }[] }; expect(p!.link).toBe('on'); return p!; }, { timeout: 8000, interval: 40 });
const PICTURE = '/p1/picture';
const shown = (want: Buffer) => vi.waitFor(async () => { const r = await ask(PICTURE); expect([r.code, r.type]).toEqual([200, 'image/jpeg']); expect(r.bytes.equals(want)).toBe(true); }, { timeout: 8000, interval: 40 });

it('the newest picture comes to the page; the camera is only signed in to, and let go when nobody looks', async () => {
  await start({ limits: { look: 400 } });
  camera.show(jpeg(1));
  // Not before the printer itself was heard: until then its certificate is not known.
  expect((await ask(PICTURE)).code).toBe(503);
  expect((await heard()).camera).toBe(true);
  expect(camera.got).toEqual([]);
  await shown(jpeg(1));
  camera.show(jpeg(2, 200_000));
  await shown(jpeg(2, 200_000));
  expect(camera.got).toEqual([signIn(CODE)]);
  await vi.waitFor(() => expect(camera.joined()).toBe(0), { timeout: 4000 });
  // Nothing old is shown afterwards.
  expect((await ask(PICTURE)).code).toBe(503);
  // And the printer was told nothing for it.
  expect(printer.told).toHaveLength(1);
});
it('the access code is not given to a camera with another certificate, also with the right name', async () => {
  await start({ certificate: pretendCertificate(SERIAL) });
  await heard();
  for (let k = 0; k < 5; k++) { expect((await ask(PICTURE)).code).toBe(503); await new Promise((r) => setTimeout(r, 60)); }
  expect(Buffer.concat(camera.got)).toHaveLength(0);
});
it('one that hangs up is not asked again and again', async () => {
  await start({ code: 'another-code' });
  await heard();
  for (let k = 0; k < 8; k++) { expect((await ask(PICTURE)).code).toBe(503); await new Promise((r) => setTimeout(r, 60)); }
  expect(camera.got).toHaveLength(1);
});
it('only for the owner, only the printers of the file, and only those that send pictures', async () => {
  await start({ model: 'X2D' });
  expect((await heard()).camera).toBeUndefined();
  expect([(await ask(PICTURE)).code, (await ask('/p2/picture')).code, (await ask('/p1/other')).code, (await ask(PICTURE, { ...own, 'tailscale-user-login': 'someone@example.com' })).code]).toEqual([503, 404, 404, 403]);
  // Nor for a program here that writes the owner's sign-in itself, without the key.
  expect((await ask(PICTURE, own, '')).code).toBe(403);
  expect(camera.got).toEqual([]);
  expect(['A1', 'A1 mini', 'Bambu Lab A1', 'P1S', 'P1P', 'X2D', 'X1C', 'H2D', 'A10'].map(hasPictures)).toEqual([true, true, true, true, true, false, false, false, false]);
});
it('pictures are put together from pieces, and anything else ends it', async () => {
  await start();
  const two = Buffer.concat([framed(jpeg(1)), framed(jpeg(2)), framed(jpeg(3)).subarray(0, 30)]), { picture, rest } = newest(two);
  expect([picture!.equals(jpeg(2)), rest.length]).toEqual([true, 30]);
  expect(newest(Buffer.alloc(9))).toEqual({ picture: null, rest: Buffer.alloc(9) });
  expect(() => newest(framed(Buffer.from('<html></html>')))).toThrow();
  expect(() => newest(framed(jpeg(1)), 100)).toThrow();
  expect(signIn(CODE).toString('latin1')).toBe(`\x40\0\0\0\0\x30\0\0${'\0'.repeat(8)}bblp${'\0'.repeat(28)}${CODE}${'\0'.repeat(32 - CODE.length)}`);
});
