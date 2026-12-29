/** The printers at home (W-85), against a pretended one on this computer. No real printer was ever asked by these tests. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { packet, packets } from './mqttListen';
import { pretendPrinter, type Pretended } from './pretendPrinter';
import { homeAddress, LIMITS, PRINTERS_PATH as AT, printerEntries, printerRequests, printersSettings, type PrinterRequests, type PrinterSaid } from './printers';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer } from './host.mjs';

const LOGIN = 'owner@example.com', HOST = 'pc.example.ts.net', SITE = `https://${HOST}`, SERIAL = '00PRETEND0000001', CODE = 'pretended-code';
const FIRST = { command: 'push_status', gcode_state: 'RUNNING', mc_percent: 43, mc_remaining_time: 80, layer_num: 120, total_layer_num: 300, subtask_name: 'Bunny', print_error: 0, hms: [],
  ams: { ams_exist_bits: '1', tray_exist_bits: 'b', ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PLA', tray_sub_brands: 'PLA Matte', tray_info_idx: 'GFA01', tray_color: 'A3D8E1FF', remain: 62 }, { id: '1', tray_type: 'PLA', tray_info_idx: 'GFL99', tray_color: 'FFFFFFFF', remain: 0 }, { id: '2' }, { id: '3' }] }] } };
const entry = (over: object = {}) => ({ name: 'Workshop', model: 'A1', address: '127.0.0.1', serial: SERIAL, code: CODE, ...over });
const own = { host: HOST, 'tailscale-user-login': LOGIN, 'sec-fetch-site': 'same-origin', 'x-charm-printers': '1' };

let said: string[] = [];
let root = '', printer: Pretended | null = null, asks: PrinterRequests | null = null, server: Server | null = null;
beforeEach(() => { said = []; root = mkdtempSync(join(tmpdir(), 'charm-printers-')); });
afterEach(async () => {
  asks?.close();
  server?.closeAllConnections();
  await new Promise((done) => { if (server) server.close(done); else done(null); });
  await printer?.close();
  asks = printer = server = null;
  // The certificate may still be written.
  await vi.waitFor(() => { rmSync(root, { recursive: true, force: true }); });
});
const file = () => join(root, 'printers.json');
async function start(entries: object[], limits: Partial<typeof LIMITS> = {}) {
  writeFileSync(file(), JSON.stringify({ printers: entries }));
  asks = await printerRequests({ file: file(), login: LOGIN, site: SITE }, { port: printer!.port, address: (a) => a === '127.0.0.1', limits: { ...LIMITS, ...limits }, say: (text) => { said.push(text); } });
  server = appServer({ files: new Map(), rules: '' }, null, null, asks) as Server;
  await new Promise<void>((done) => { server!.listen(0, '127.0.0.1', done); });
}
const ask = (headers: Record<string, string> = own, path = AT, method = 'GET') => new Promise<{ code: number; text: string }>((done, fail) => {
  request({ host: '127.0.0.1', port: (server!.address() as AddressInfo).port, path, method, headers }, (r) => { let text = ''; r.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => done({ code: r.statusCode!, text })); }).on('error', fail).end();
});
const printers = async (): Promise<PrinterSaid[]> => (JSON.parse((await ask()).text) as { printers: PrinterSaid[] }).printers;
const until = (link: string) => vi.waitFor(async () => { const [p] = await printers(); expect(p!.link).toBe(link); return p!; }, { timeout: 8000, interval: 40 });

describe('what a printer says', () => {
  it('its state, the time left and every slot come to the page, and changes too', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()]);
    expect((await printers())[0]).toEqual({ id: 'p1', name: 'Workshop', model: 'A1', link: 'connecting' });
    const p = await until('on');
    expect(p.status).toEqual({ phase: 'printing', percent: 43, minutesLeft: 80, layer: 120, layers: 300, job: 'Bunny', fault: false });
    expect(p.rolls).toEqual([
      { ams: 1, slot: 1, filled: true, type: 'PLA', line: 'PLA Matte', code: 'GFA01', hex: '#a3d8e1', left: 62 },
      { ams: 1, slot: 2, filled: true, type: 'PLA', line: '', code: 'GFL99', hex: '#ffffff', left: null },
      { ams: 1, slot: 3, filled: false, type: '', line: '', code: '', hex: null, left: null },
      { ams: 1, slot: 4, filled: true, type: '', line: '', code: '', hex: null, left: null }, // a roll that nobody named
    ]);
    // Only what changed.
    printer.report({ command: 'push_status', mc_percent: 44, ams: { tray_exist_bits: '9', ams: [{ id: '0', tray: [{ id: '1' }] }] } });
    await vi.waitFor(async () => { const [q] = await printers(); expect([q!.status!.percent, q!.status!.minutesLeft, q!.rolls!.map((r) => r.filled)]).toEqual([44, 80, [true, false, false, true]]); });
  });

  it('is only ever asked for its state: nothing else is sent, however often a page asks', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()]);
    await until('on');
    for (let k = 0; k < 20; k++) await ask();
    expect(printer.told.map((t) => t.topic)).toEqual([`device/${SERIAL}/request`]);
    expect(JSON.parse(printer.told[0]!.message)).toEqual({ pushing: { sequence_id: '0', command: 'pushall', version: 1, push_target: 1 } });
    expect(printer.joined()).toBe(1);
    // The listener itself has no other message in it.
    const code = readFileSync(resolve(import.meta.dirname, 'mqttListen.ts'), 'utf8');
    expect(code.match(/packet\(0x3/g)).toHaveLength(1);
    expect(code).not.toMatch(/project_file|gcode_line|print_speed|ledctrl/);
  });

  it('nobody listens before a page asks, nor when it asks no more', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()], { quiet: 300 });
    expect(printer.codes).toEqual([]);
    await until('on');
    await vi.waitFor(() => expect(printer!.joined()).toBe(0), { timeout: 5000 });
    await until('on');
  });
});

describe('the access code', () => {
  it('is in no answer, and neither are the address and the serial number', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()]);
    await until('on');
    const { text } = await ask();
    for (const secret of [CODE, SERIAL, '127.0.0.1']) expect(text).not.toContain(secret);
  });
  it('that is wrong is said, and is not tried again and again', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: 'another', first: FIRST });
    await start([entry()]);
    await until('code');
    for (let k = 0; k < 5; k++) await ask();
    expect(printer.codes).toHaveLength(1);
  });
  it('is not given to a printer with another name', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST, named: '00SOMEBODYELSE01' });
    await start([entry()]);
    expect((await until('other')).rolls).toBeUndefined();
    expect(printer.codes).toEqual([]);
  });
  it('is not given to one that takes the place of the printer later', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()]);
    await until('on');
    await vi.waitFor(() => expect(existsSync(`${file()}.seen.json`)).toBe(true));
    const { port } = printer;
    asks!.close();
    server!.closeAllConnections();
    server!.close();
    await printer.close();
    // The same name and place, another certificate.
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST, port });
    await start([entry()]);
    await until('changed');
    expect(printer.codes).toEqual([]);
  });
});

describe('the certificate of the first time', () => {
  const seen = () => `${file()}.seen.json`, kept = () => (JSON.parse(readFileSync(seen(), 'utf8')) as Record<string, string>)[SERIAL]!;
  /** The server is started again, and at the place of the printer is one with another certificate. */
  const another = async (first: object | null = FIRST) => {
    const { port } = printer!;
    asks!.close();
    server!.closeAllConnections();
    server!.close();
    await printer!.close();
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first, port });
  };
  it('that cannot be saved is said, the access code is not sent, and it is tried again', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()], { again: [60] });
    // In the place of the file is a folder: nothing can be written there.
    mkdirSync(seen());
    expect((await until('unsaved')).status).toBeUndefined();
    await new Promise((done) => { setTimeout(done, 200); });
    await until('unsaved');
    expect(printer.codes).toEqual([]);
    // Once, and without anything of the printer.
    expect(said).toEqual([expect.stringMatching(/^Printer 1 is NOT read: its certificate cannot be saved .*\([A-Z]+\)/)]);
    for (const secret of [CODE, SERIAL, '127.0.0.1', root]) expect(said[0]).not.toContain(secret);
    expect(readdirSync(root).filter((f) => f.endsWith('.tmp'))).toEqual([]);
    rmdirSync(seen());
    await until('on');
    expect(printer.codes).toEqual([CODE]);
    await another();
    await start([entry()]);
    await until('changed');
    expect(printer.codes).toEqual([]);
  });
  it('is not shown as heard either when it cannot be saved after the first report', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: null });
    await start([entry()], { again: [60] });
    await vi.waitFor(async () => { await ask(); expect(printer!.codes).toHaveLength(1); });
    expect(kept()).toMatch(/^first:/);
    rmSync(seen());
    mkdirSync(seen());
    await vi.waitFor(() => { printer!.report(FIRST); expect(said).toHaveLength(1); });
    await until('unsaved');
    rmdirSync(seen());
    await vi.waitFor(async () => { printer!.report(FIRST); expect((await printers())[0]!.link).toBe('on'); }, { timeout: 8000, interval: 40 });
    expect(kept()).not.toMatch(/^first:/);
  });
  it('is kept only from one that has said how it is: whoever answered before does not lock the printer out', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: 'another', first: null });
    await start([entry()]);
    await until('code');
    await another();
    await start([entry()]);
    await until('on');
    const own = kept();
    await another();
    await start([entry()]);
    await until('changed');
    expect(kept()).toBe(own);
  });
});

describe('who may ask', () => {
  it('only the owner, from the app itself, and only to read', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()]);
    const { 'x-charm-printers': _, ...noMark } = own;
    for (const headers of [{ ...own, 'tailscale-user-login': 'guest@example.com' }, { ...own, 'sec-fetch-site': 'cross-site' }, noMark, { ...own, origin: 'https://evil.example' }, { ...own, 'tailscale-funnel-request': '?1' }]) expect((await ask(headers)).code).toBe(403);
    expect((await ask({ ...own, origin: SITE }, AT, 'POST')).code).toBe(405);
    expect((await ask(own, `${AT}/p1`)).code).toBe(404);
    // None of these woke the printer.
    expect(printer.codes).toEqual([]);
    const status = async (login: string) => JSON.parse((await ask({ host: HOST, 'tailscale-user-login': login }, '/__charm_status')).text) as object;
    expect(await status(LOGIN)).toEqual({ printers: true });
    expect(await status('guest@example.com')).toEqual({});
  });
});

describe('the settings', () => {
  it('are off when nothing is set, and never half on', () => {
    expect(printersSettings({})).toBeNull();
    expect(() => printersSettings({ CHARM_PRINTERS: file() })).toThrow('CHARM_PRINTERS_LOGIN and CHARM_PRINTERS_SITE not set');
    const all = { CHARM_PRINTERS: file(), CHARM_PRINTERS_LOGIN: LOGIN, CHARM_PRINTERS_SITE: SITE };
    expect(printersSettings(all)).toEqual({ file: file(), login: LOGIN, site: SITE });
    expect(() => printersSettings({ ...all, CHARM_PRINTERS: 'printers.json' })).toThrow('full path');
    expect(() => printersSettings({ ...all, CHARM_PRINTERS: resolve(import.meta.dirname, '../printers.json') })).toThrow('may not be in the folder of the app');
  });
  it('take only addresses at home, and say what is wrong without the value', () => {
    expect(['192.168.1.20', '10.0.0.5', '172.20.1.1'].map(homeAddress)).toEqual([true, true, true]);
    // With leading zeros it would never be found.
    expect(['192.168.001.020', '192.168.1.020', '010.0.0.5'].some(homeAddress)).toBe(false);
    expect(['8.8.8.8', '172.32.0.1', '127.0.0.1', 'printer.example.com', '192.168.1.256', '192.168.1'].some(homeAddress)).toBe(false);
    const read = (over: object) => () => printerEntries(JSON.stringify({ printers: [entry({ address: '192.168.1.20', ...over })] }));
    expect(read({})()).toHaveLength(1);
    expect(read({ address: '8.8.8.8' })).toThrow(/^printer 1: "address" is missing or not right$/);
    expect(read({ code: 'a b' })).toThrow(/^printer 1: "code" is missing or not right$/);
    expect(() => printerEntries('{')).toThrow('cannot be read');
    expect(() => printerEntries(JSON.stringify({ printers: [entry({ address: '10.0.0.1' }), entry({ address: '10.0.0.2' })] }))).toThrow('same serial');
  });
});

describe('packets', () => {
  it('are put together from pieces, and one that is too long ends it', () => {
    const one = packet(0x30, Buffer.alloc(300, 7)), two = packet(0xd0), both = Buffer.concat([one, two]);
    for (let cut = 0; cut <= both.length; cut++) {
      const a = packets(both.subarray(0, cut), 1000), b = packets(Buffer.concat([a.rest, both.subarray(cut)]), 1000);
      expect([...a.found, ...b.found].map((p) => [p.head, p.body.length]), String(cut)).toEqual([[0x30, 300], [0xd0, 0]]);
    }
    expect(() => packets(one, 100)).toThrow('too long');
    expect(() => packets(Buffer.from([0x30, 255, 255, 255, 255, 255]), 100)).toThrow('not MQTT');
  });
});
