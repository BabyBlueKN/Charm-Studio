/** The printers at home (W-85), against a pretended one on this computer. No real printer was ever asked by these tests. */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listen, packet, packets } from './mqttListen';
import { pretendPrinter, type Pretended } from './pretendPrinter';
import { homeAddress, LIMITS, PRINTERS_PATH as AT, printerEntries, printerRequests, certificateKept, forgetCertificate, printersSettings, type PrinterRequests, type PrinterSaid } from './printers';
// @ts-expect-error plain JavaScript, run by node as it is
import { appServer } from './host.mjs';
// @ts-expect-error the same
import { doorOf, makeDoorKey, readDoorKey } from './door.mjs';

const LOGIN = 'owner@example.com', HOST = 'pc.example.ts.net', SITE = `https://${HOST}`, SERIAL = '00PRETEND0000001', CODE = 'pretended-code';
const KEY = 'k'.repeat(43);
const FIRST = { command: 'push_status', gcode_state: 'RUNNING', mc_percent: 43, mc_remaining_time: 80, layer_num: 120, total_layer_num: 300, subtask_name: 'Bunny', print_error: 0, hms: [],
  ams: { ams_exist_bits: '1', tray_exist_bits: 'b', ams: [{ id: '0', tray: [{ id: '0', tray_type: 'PLA', tray_sub_brands: 'PLA Matte', tray_info_idx: 'GFA01', tray_color: 'A3D8E1FF', remain: 62 }, { id: '1', tray_type: 'PLA', tray_info_idx: 'GFL99', tray_color: 'FFFFFFFF', remain: 0 }, { id: '2' }, { id: '3' }] }] } };
const entry = (over: object = {}) => ({ name: 'Workshop', model: 'A1', address: '127.0.0.1', serial: SERIAL, code: CODE, ...over });
const own = { host: HOST, 'tailscale-user-login': LOGIN, 'sec-fetch-site': 'same-origin', 'x-charm-printers': '1' };

let said: string[] = [];
let root = '', printer: Pretended | null = null, asks: PrinterRequests | null = null, server: Server | null = null;
beforeEach(() => { said = []; root = realpathSync.native(mkdtempSync(join(tmpdir(), 'charm-printers-'))); });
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
  server = appServer({ files: new Map(), rules: '' }, null, null, asks, doorOf(KEY)) as Server;
  await new Promise<void>((done) => { server!.listen(0, '127.0.0.1', done); });
}
const ask = (headers: Record<string, string> = own, path = AT, method = 'GET', door = `/${KEY}`) => new Promise<{ code: number; text: string }>((done, fail) => {
  request({ host: '127.0.0.1', port: (server!.address() as AddressInfo).port, path: door + path, method, headers }, (r) => { let text = ''; r.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => done({ code: r.statusCode!, text })); }).on('error', fail).end();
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
  const PRINT = Array.from({ length: 32 }, () => 'AB').join(':'), seen = () => `${file()}.seen.json`, kept = () => (JSON.parse(readFileSync(seen(), 'utf8')) as Record<string, string>)[SERIAL]!;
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
  it('is held to at once: another with the same serial number does not get the code, also when nothing was heard yet', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: null });
    await start([entry()]);
    await vi.waitFor(async () => { await ask(); expect(printer!.codes).toEqual([CODE]); });
    const first = kept();
    await another();
    await start([entry()]);
    await until('changed');
    expect(printer.codes).toEqual([]);
    expect(kept()).toBe(first);
  });
  it('is held to also while the same server goes on', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: 'another', first: null });
    await start([entry()], { wrong: 60 });
    await until('code');
    const { port } = printer;
    await printer.close();
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST, port });
    await until('changed');
    expect(printer.codes).toEqual([]);
  });
  it('is forgotten only by the owner, for one printer', async () => {
    writeFileSync(seen(), JSON.stringify({ [SERIAL]: PRINT, OTHER00000000001: PRINT }));
    expect(await certificateKept(file(), 'NOBODY0000000001')).toBe(false);
    expect(await certificateKept(file(), SERIAL)).toBe(true);
    await forgetCertificate(file(), SERIAL);
    expect(JSON.parse(readFileSync(seen(), 'utf8'))).toEqual({ OTHER00000000001: PRINT });
  });
  it('that cannot be read is never taken for none', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    for (const odd of ['{', '[]', JSON.stringify({ [SERIAL]: 7 }), JSON.stringify({ [SERIAL]: '' })]) {
      writeFileSync(seen(), odd);
      await expect(start([entry()])).rejects.toThrow('the certificates of the printers cannot be read');
    }
  });
});

describe('what counts as a report', () => {
  /** Signed in to a pretended printer, and what of it is handed on. */
  const hear = async (over: Partial<Parameters<typeof pretendPrinter>[0]> = {}) => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: null, ...over });
    const got: unknown[] = [], lost: string[] = [];
    const stop = listen({ address: '127.0.0.1', port: printer.port, serial: SERIAL, code: CODE, known: null, onCertificate: async () => true, onReport: (m) => got.push(m), onLost: (why) => lost.push(why) });
    await vi.waitFor(() => expect(printer!.codes).toHaveLength(1));
    return { got, lost, stop };
  };
  const REPORT = `device/${SERIAL}/report`, still = () => new Promise((done) => { setTimeout(done, 150); });
  it('is only what comes under the printer\'s own name', async () => {
    const { got, stop } = await hear();
    await vi.waitFor(() => expect(printer!.told).toHaveLength(1));
    for (const topic of [`device/${SERIAL}/request`, 'device/00SOMEBODYELSE01/report', `${REPORT}/x`, REPORT.toLowerCase(), 'report', '']) printer!.publish(topic, { print: FIRST });
    printer!.publish(REPORT, { print: { mc_percent: 7 } });
    await vi.waitFor(() => expect(got).toEqual([{ print: { mc_percent: 7 } }]));
    stop();
  });
  it('is nothing that comes before the printer said yes to the question for its reports', async () => {
    const { got, stop } = await hear({ joins: false });
    await still();
    printer!.publish(REPORT, { print: FIRST });
    await still();
    expect([got, printer!.told]).toEqual([[], []]);
    // The yes to another question is none.
    printer!.raw(Buffer.from([0x90, 3, 0, 9, 0]));
    await still();
    printer!.publish(REPORT, { print: FIRST });
    await still();
    expect(got).toEqual([]);
    stop();
  });
  it('the full state is asked for once, however often the printer says yes', async () => {
    const { lost, stop } = await hear();
    await vi.waitFor(() => expect(printer!.told).toHaveLength(1));
    for (let k = 0; k < 5; k++) printer!.raw(Buffer.from([0x90, 3, 0, 1, 0]));
    await still();
    expect([printer!.told.length, lost]).toEqual([1, []]);
    stop();
  });
  it('without anything about a print does not make it a printer that is heard', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: {} });
    await start([entry()]);
    await vi.waitFor(async () => { await ask(); expect(printer!.told).toHaveLength(1); });
    for (const odd of [{}, { command: 'push_status' }, { gcode_state: 'HELLO', mc_percent: 900 }, { ams: {} }, { subtask_name: 'Bunny' }]) printer.report(odd);
    await still();
    expect((await printers())[0]).toEqual({ id: 'p1', name: 'Workshop', model: 'A1', link: 'connecting' });
    printer.report(FIRST);
    await until('on');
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
  it('not a program on this computer that writes the owner\'s sign-in into its request itself', async () => {
    printer = await pretendPrinter({ serial: SERIAL, code: CODE, first: FIRST });
    await start([entry()]);
    // Without the key that only Tailscale and this server have, and with wrong ones.
    for (const door of ['', `/${'x'.repeat(43)}`, `/${KEY.slice(1)}`, `/${KEY}k`, `/%6b${KEY.slice(1)}`, `/x/${KEY}`]) {
      const r = await ask(own, AT, 'GET', door);
      expect([door, r.code >= 400, r.text.includes('Workshop'), r.text.includes(KEY)]).toEqual([door, true, false, false]);
    }
    expect((await ask(own, AT, 'GET', '')).code).toBe(403);
    expect(JSON.parse((await ask({ host: HOST, 'tailscale-user-login': LOGIN }, '/__charm_status', 'GET', '')).text)).toEqual({});
    expect(printer.codes).toEqual([]);
    // The key alone is not enough either.
    expect((await ask({ host: HOST })).code).toBe(403);
    expect((await ask()).code).toBe(200);
  });
  it('the key is made once, and one that is damaged is not taken', async () => {
    const at = join(root, 'new', 'door.key');
    expect(await readDoorKey(at)).toBeNull();
    expect(await makeDoorKey(at)).toBe(true);
    const key = (await readDoorKey(at)) as string;
    expect(key).toMatch(/^[\w-]{43}$/);
    expect([await makeDoorKey(at), await readDoorKey(at)]).toEqual([false, key]);
    const enter = doorOf(key) as (url: string) => string | null;
    // As Tailscale puts them together.
    expect([`/${key}`, `/${key}/`, `/${key}/assets/a.js?v=1`, `/${key}?a=1`, '/', '/assets/a.js', `//${key}/`].map(enter)).toEqual(['/', '/', '/assets/a.js?v=1', '/?a=1', null, null, null]);
    for (const odd of ['', 'short', `${key} ${key}`]) { writeFileSync(at, odd); await expect(readDoorKey(at)).rejects.toThrow('damaged'); }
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
  it('never take a file in the folder of the app, by whatever way it is named', () => {
    const app = join(root, 'app'), away = join(root, 'away'), NOT = 'may not be in the folder of the app';
    const read = (path: string, folder = app) => printersSettings({ CHARM_PRINTERS: path, CHARM_PRINTERS_LOGIN: LOGIN, CHARM_PRINTERS_SITE: SITE }, folder)!.file;
    for (const f of [join(app, '..codes'), join(app, 'deep'), away, join(root, 'app-codes')]) mkdirSync(f, { recursive: true });
    // Folders of the app whose names begin with two dots, one that is not made yet, and the folder itself.
    for (const f of [join(app, '..codes', 'printers.json'), join(app, '..printers.json'), join(app, 'new', 'one', 'p.json'), app]) expect(() => read(f), f).toThrow(NOT);
    // Beside it, also where the name only begins like it.
    expect([read(join(away, 'p.json')), read(join(root, 'app-codes', 'p.json')), read(join(root, '..p.json'))]).toEqual([join(away, 'p.json'), join(root, 'app-codes', 'p.json'), join(root, '..p.json')]);
    // Through a link into it, and with the app itself behind one.
    symlinkSync(join(app, 'deep'), join(away, 'link'), 'junction');
    symlinkSync(app, join(root, 'app-link'), 'junction');
    for (const f of [join(away, 'link', 'p.json'), join(away, 'link', 'new', 'p.json'), join(root, 'app-link', 'p.json')]) expect(() => read(f), f).toThrow(NOT);
    expect(() => read(join(app, 'p.json'), join(root, 'app-link'))).toThrow(NOT);
    // One that leads nowhere yet could lead into it later.
    symlinkSync(join(root, 'not-there'), join(away, 'nowhere'), 'junction');
    expect(() => read(join(away, 'nowhere', 'p.json'))).toThrow('cannot be found');
    // One that leads out of it is where it leads to.
    symlinkSync(away, join(app, 'out'), 'junction');
    expect(read(join(app, 'out', 'p.json'))).toBe(join(away, 'p.json'));
    // Another repository, such as a second copy of this one.
    mkdirSync(join(away, 'copy', '.git'), { recursive: true });
    expect(() => read(join(away, 'copy', 'deep', 'p.json'))).toThrow(NOT);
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
    // Else nobody could tell on the page which of the two is meant.
    expect(() => printerEntries(JSON.stringify({ printers: [entry({ address: '10.0.0.1' }), entry({ address: '10.0.0.2', serial: '00PRETEND0000002', name: 'WORKSHOP' })] }))).toThrow('same name');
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

describe('npm run printers:add', () => {
  const PRINT = Array.from({ length: 32 }, () => 'AB').join(':'), ANSWERS = ['Workshop', 'A1', '192.168.1.20', SERIAL, CODE];
  /** The answers are typed; what it says comes back. Its home is the folder of the test. */
  const add = (answers: string[], at?: string) => new Promise<{ code: number | null; text: string }>((done) => {
    const p = spawn(process.execPath, [resolve(import.meta.dirname, 'add-printer.mjs')], { env: { ...process.env, USERPROFILE: root, HOME: root, CHARM_PRINTERS: at ?? '' } });
    let text = '';
    for (const from of [p.stdout, p.stderr]) from.setEncoding('utf8').on('data', (d: string) => { text += d; });
    p.on('close', (code) => done({ code, text }));
    p.stdin.on('error', () => undefined).end(`${answers.join('\n')}\n`);
  });
  it('writes the file and the key, shows neither the code nor the key, and forgets a certificate only when told to', { timeout: 60_000 }, async () => {
    const folder = join(root, '.charm-studio'), at = join(folder, 'printers.json'), seen = `${at}.seen.json`;
    const first = await add(ANSWERS), key = readFileSync(join(folder, 'door.key'), 'utf8');
    expect([first.code, (JSON.parse(readFileSync(at, 'utf8')) as { printers: object[] }).printers]).toEqual([0, [entry({ address: '192.168.1.20' })]]);
    for (const secret of [CODE, key]) expect(first.text).not.toContain(secret);
    expect(first.text).toContain('tailscale serve --bg');
    writeFileSync(seen, JSON.stringify({ [SERIAL]: PRINT }));
    await add([...ANSWERS, 'no']);
    expect(JSON.parse(readFileSync(seen, 'utf8'))).toEqual({ [SERIAL]: PRINT });
    await add([...ANSWERS, 'yes']);
    expect(JSON.parse(readFileSync(seen, 'utf8'))).toEqual({});
    expect([readFileSync(join(folder, 'door.key'), 'utf8'), readdirSync(folder).sort()]).toEqual([key, ['door.key', 'printers.json', 'printers.json.seen.json']]);
    // Another printer with the same name is asked for a new one.
    await add(['workshop', 'A1', '192.168.1.21', '00PRETEND0000002', CODE, 'Kitchen']);
    expect((JSON.parse(readFileSync(at, 'utf8')) as { printers: { name: string }[] }).printers.map((p) => p.name)).toEqual(['Workshop', 'Kitchen']);
    // Into a folder of the app nothing is written.
    const inApp = resolve(import.meta.dirname, '..codes-of-a-test');
    const no = await add(ANSWERS, join(inApp, 'printers.json'));
    expect([no.code === 0, existsSync(inApp)]).toEqual([false, false]);
    expect(no.text).toContain('may not be in the folder of the app');
  });
});
