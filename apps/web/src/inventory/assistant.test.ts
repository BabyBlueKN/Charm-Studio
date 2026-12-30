/** What an assistant may read and propose (W-71): it never changes the list itself. */
import 'fake-indexeddb/auto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bambuCatalog as cat } from '@charm-studio/catalog/bambu';
import { chatBridge } from '../../chatServer';
import { splitterBridge } from '../../splitterBridge';
import { checkStockArgs, isStockTool, STOCK_LIMITS } from '../ai/stockContract';
import { answerStock, listFor, readingOf, useAssistant } from './assistant';
import { FILAMENTS, gramsLeft, NEW_FILAMENT, type Filament } from './filaments';
import { useStock, type Row } from './stock';

// The kernel starts with the app; none is needed here.
vi.hoisted(() => vi.stubGlobal('Worker', class { postMessage() {} terminate() {} addEventListener() {} }));
vi.mock('../printing/printing', async (real) => ({ ...(await real<object>()), loadVendorCatalog: async () => (await import('@charm-studio/catalog/bambu')).bambuCatalog }));
const row = (f: Partial<Filament>): Row => { const item = { ...NEW_FILAMENT, more: {}, ...f }; return { key: FILAMENTS.keyOf(item), at: 1, item }; };
const list = [row({ brand: 'Bambu Lab', product: 'PLA Basic', material: 'PLA', colour: 'Blue', rolls: 2, price: '19.99', shop: 'Example Store', notes: 'top shelf', bought: '2026-12-01' })];

describe('a proposal', () => {
  it('becomes rows to check, with what the catalogue knows filled in', () => {
    const { rows, stock } = readingOf({ kind: 'add', rows: [{ brand: 'Bambu Lab', product: 'PLA Matte', colour: 'Plum', rolls: 2, price: '$21.99', bought: '2026-12-14' }] }, cat, list);
    expect(stock).toBe(false);
    expect(rows[0]).toMatchObject({ on: true, unsure: [], item: { product: 'PLA Matte', colour: 'Plum', material: 'PLA', rolls: 2, grams: 1000, left: null, price: '$21.99', bought: '2026-12-14' } });
    expect(rows[0]!.item.hex).toHaveLength(1);
  });
  it('marks and does not choose what is not in the catalogue or not sure', () => {
    const { rows } = readingOf({ kind: 'add', rows: [{ brand: 'Nordlicht', product: 'PETG', colour: 'Fjord' }, { brand: 'Bambu Lab', product: 'PLA Matte', colour: 'Plum', unsure: ['The number is covered.'] }] }, cat, list);
    expect(rows.map((r) => [r.on, r.unsure.length])).toEqual([[false, 1], [false, 1]]);
    expect(rows[0]!.item.material).toBe('PETG');
  });
  it('of grams left keeps all else of the row, and only for what is on the list', () => {
    const { rows, stock } = readingOf({ kind: 'left', rows: [{ id: list[0]!.key, gramsLeft: 640 }] }, cat, list);
    expect(stock).toBe(true);
    expect(gramsLeft(rows[0]!.item)).toBe(640);
    expect(rows[0]!.item).toMatchObject({ price: '19.99', notes: 'top shelf', colour: 'Blue' });
    expect(() => readingOf({ kind: 'left', rows: [{ id: 'x', gramsLeft: 1 }] }, cat, list)).toThrow('not on the list');
    expect(() => readingOf({ kind: 'left', rows: [{ id: list[0]!.key }] }, cat, list)).toThrow('gramsLeft');
    expect(() => readingOf({ kind: 'left', rows: [1, 2].map((gramsLeft) => ({ id: list[0]!.key, gramsLeft })) }, cat, list)).toThrow('twice');
  });
  it('is refused when it does not fit', () => {
    for (const [args, says] of [
      [{ kind: 'remove', rows: [{}] }, 'one of'], [{ kind: 'add', rows: [] }, 'list of 1'], [{ kind: 'add', rows: Array(STOCK_LIMITS.rows + 1).fill({}) }, 'list of 1'],
      [{ kind: 'add', rows: [{ rolls: 0 }] }, 'from 1'], [{ kind: 'add', rows: [{ bought: 'today' }] }, 'look like'], [{ kind: 'add', rows: [{ file: 'C:/x' }] }, 'has no "file"'],
    ] as const) expect(() => checkStockArgs('filament_propose', args)).toThrow(says);
    expect(isStockTool('filament_add')).toBe(false);
  });
});

describe('the assistant', () => {
  beforeEach(() => { useStock.setState({ rows: list }); useAssistant.setState({ proposed: null, page: 'open' }); });
  it('reads names, rolls and grams, and no price, shop, day or note', async () => {
    expect(listFor(list)).not.toMatch(/19\.99|Example Store|top shelf|2026/);
    const a = await answerStock('filament_list', {});
    expect(a.ok && JSON.parse(a.text).filaments[0]).toMatchObject({ product: 'PLA Basic', rolls: 2, gramsLeft: 2000 });
  });
  it('changes nothing: its rows wait to be checked, one proposal at a time', async () => {
    const ask = { kind: 'add', rows: [{ brand: 'Bambu Lab', product: 'PLA Matte', colour: 'Plum' }] };
    expect((await answerStock('filament_propose', ask)).text).toContain('Nothing is on the list yet');
    expect(useAssistant.getState().proposed?.rows).toHaveLength(1);
    expect(useStock.getState().rows).toBe(list);
    expect(await answerStock('filament_propose', ask)).toMatchObject({ ok: false });
    useAssistant.setState({ proposed: null, page: 'checking' });
    expect(await answerStock('filament_propose', ask)).toMatchObject({ ok: false });
    expect(await answerStock('filament_remove', {})).toMatchObject({ ok: false });
  });
});

describe('the line to it', () => {
  let server: Server | undefined;
  afterEach(() => { server?.closeAllConnections(); server?.close(); });
  it('takes the tools of the Inventory only', async () => {
    const go = splitterBridge('p'.repeat(32), 'c'.repeat(32), { comeBackMs: 20, known: isStockTool });
    server = createServer((req, res) => { req.headers.host = '127.0.0.1:4173'; void go(req, res, () => undefined); });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const ask = (name: string) => fetch(`http://127.0.0.1:${(server!.address() as AddressInfo).port}/`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${'c'.repeat(32)}` }, body: JSON.stringify({ name, args: {} }) });
    expect((await ask('splitter_state')).status).toBe(400);
    // Known, but no window is connected.
    expect((await ask('filament_list')).status).toBe(409);
  });
  it('opens for a window that paired, and for no other', async () => {
    const pair = 'p'.repeat(32), local = '127.0.0.1:4173', chat = chatBridge(pair, () => Promise.resolve('')), go = splitterBridge(pair, 'c'.repeat(32), { comeBackMs: 20, holdMs: 50, known: isStockTool });
    server = createServer((req, res) => { req.headers.host = local; req.headers.origin = `http://${local}`; void chat(req, res, () => void go(req, res, () => undefined)); });
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const post = (path: string, body: object, token = '') => fetch(`http://127.0.0.1:${(server!.address() as AddressInfo).port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    const { token } = (await (await post('/__charm_pair', (await (await post('/__charm_pair', {})).json()) as object)).json()) as { token: string };
    expect((await post('/__charm_inventory', { wait: true }, token)).status).toBe(408);
    expect((await post('/__charm_inventory', { wait: true }, 'x'.repeat(43))).status).toBe(403);
  });
});

describe('grams that are proposed', () => {
  const two = [row({ brand: 'Bambu Lab', product: 'PLA Basic', material: 'PLA', colour: 'Blue', rolls: 1 }), { ...row({ brand: 'Bambu Lab', product: 'PLA Basic', material: 'PLA', colour: 'Blue', rolls: 2, price: '9' }), key: 'bambu lab | pla basic | blue\n2' }];
  it('keep the row they are for, also when another one has the same name', () => {
    const [r] = readingOf({ kind: 'left', rows: [{ id: two[1]!.key, gramsLeft: 700 }] }, cat, two).rows;
    expect(r!.left).toEqual({ key: two[1]!.key, was: two[1]!.item });
    expect(gramsLeft(r!.item)).toBe(700);
  });
  it('need the id when there are several of that name', () => {
    expect(() => readingOf({ kind: 'left', rows: [{ brand: 'Bambu Lab', product: 'PLA Basic', colour: 'Blue', gramsLeft: 700 }] }, cat, two)).toThrow(/several/);
  });
});

it('preserves the count when proposed grams exceed the recorded capacity', () => {
  const [r] = readingOf({ kind: 'left', rows: [{ id: list[0]!.key, gramsLeft: 2500 }] }, cat, list).rows;
  expect(r!.item).toMatchObject({ rolls: 2, left: 2500 });
});
