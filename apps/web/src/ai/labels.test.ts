/** AI feature labelling: contract validation, provider request shapes, MCP bridge and draft edits. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateRelief, type ReliefArtwork } from '@charm-studio/document';
import { reliefTargets } from '@charm-studio/defaults';
import { proposeLabels } from '../../labelServer';
import { labelBridge, LABEL_SHARE_MS } from '../../labelBridge';
import { parseLabels, validPicture, labelSchema } from './labelContract';
import { applyLabelRows, featureFacts, fillLoss, labelAnchor, labelSummary, numberedMapSvg, rowBlocked } from '../editor/aiLabels';

const square = (x: number, y: number, s: number): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const seg = (id: string, pts: [number, number][]) => pts.map((start, i) => ({ id: `${id}${i}`, start }));

function draft(): ReliefArtwork {
  return {
    version: 1,
    treatments: [
      { id: 'primary', mode: 'raised', heightMm: reliefTargets.primaryMm, crownMm: reliefTargets.crownMm, draftDeg: reliefTargets.draftDeg },
      { id: 'grey', mode: 'raised', heightMm: 1, crownMm: 0.5, draftDeg: 5 },
    ],
    entities: [
      { id: 'body', treatmentId: 'primary', source: { origin: 'trace', colour: '#333333' }, outer: { id: 'bo', segments: seg('bo', square(0, 0, 40)) },
        holes: [{ id: 'bh', segments: seg('bh', square(4, 4, 32).reverse()) }] },
      { id: 'eye', treatmentId: 'grey', source: { origin: 'trace', colour: '#1a1a1a' }, outer: { id: 'eo', segments: seg('eo', square(10, 20, 6)) },
        holes: [{ id: 'eh', segments: seg('eh', square(12, 22, 2).reverse()) }] },
      { id: 'blush', treatmentId: 'grey', source: { origin: 'trace', colour: '#f4b0b0' }, outer: { id: 'xo', segments: seg('xo', square(24, 10, 5)) }, holes: [] },
      { id: 'lock', treatmentId: 'grey', locked: true, source: { origin: 'trace', colour: '#ffffff' }, outer: { id: 'lo', segments: seg('lo', square(26, 26, 3)) }, holes: [] },
    ],
  };
}
const row = (feature: number, role: 'primary' | 'transfer' | 'exclude' | 'keep', label = 'x', confidence: 'low' | 'medium' | 'high' = 'high') =>
  ({ feature, label, role, confidence, reason: 'because' });

describe('label contract', () => {
  it('accepts a valid reply, trims text and sorts by feature', () => {
    const p = parseLabels({ features: [row(2, 'transfer', '  left\neye  '), { ...row(1, 'primary'), reason: 'r'.repeat(400) }], notes: 'check 3' }, 3);
    expect(p.rows.map((r) => r.feature)).toEqual([1, 2]);
    expect(p.rows[1]!.label).toBe('left eye');
    expect(p.rows[0]!.reason).toHaveLength(160);
    expect(p.notes).toBe('check 3');
  });
  it.each([
    [{ features: [row(4, 'keep')] }, /Unknown feature/],
    [{ features: [row(0, 'keep')] }, /Unknown feature/],
    [{ features: [{ ...row(1, 'keep'), feature: 1.5 }] }, /Unknown feature/],
    [{ features: [row(1, 'keep'), row(1, 'exclude')] }, /twice/],
    [{ features: [{ ...row(1, 'keep'), role: 'delete' }] }, /Unknown role/],
    [{ features: [{ ...row(1, 'keep'), label: '  ' }] }, /no name/],
    [{ features: [] }, /no features/],
    [{ changes: [] }, /Invalid/],
  ])('rejects %j', (input, error) => expect(() => parseLabels(input, 3)).toThrow(error));
  it('only accepts PNG or JPEG data URLs', () => {
    expect(validPicture('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(validPicture('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(validPicture('https://example.com/a.png')).toBe(false);
  });
  it('keeps the tool schema strict-mode compatible', () => {
    const s = labelSchema();
    expect(s.additionalProperties).toBe(false);
    expect(s.properties.features.items.required).toEqual(Object.keys(s.properties.features.items.properties));
  });
});

describe('provider adapters (mocked transport)', () => {
  const reply = { features: [row(1, 'primary'), row(2, 'transfer')], notes: '' };
  it.each(['OpenAI', 'Claude'] as const)('%s receives the summary and picture, never the key, and returns a validated proposal', async (provider) => {
    const picture = 'data:image/png;base64,iVBORw0KGgo=';
    const result = await proposeLabels({ provider, model: 'm', summary: labelSummary(draft()), count: 4, picture }, 'secret-key', new AbortController().signal, async (url, options) => {
      const body = String(options?.body);
      expect(body).not.toContain('secret-key');
      expect(body).toContain('iVBORw0KGgo=');
      const parsed = JSON.parse(body);
      if (provider === 'OpenAI') {
        expect(String(url)).toContain('/v1/responses');
        expect(parsed.input[0].content[1]).toEqual({ type: 'input_image', image_url: picture });
        expect(parsed.tools[0]).toMatchObject({ type: 'function', name: 'label_features', strict: true });
      } else {
        expect(String(url)).toContain('/v1/messages');
        expect(parsed.messages[0].content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgo=' } });
        expect(parsed.tools[0]).toMatchObject({ name: 'label_features' });
        expect(parsed.tool_choice).toBeUndefined();
      }
      return Response.json({ usage: { input_tokens: 900, output_tokens: 300 }, ...(provider === 'OpenAI'
        ? { status: 'completed', output: [{ type: 'function_call', name: 'label_features', arguments: JSON.stringify(reply) }] }
        : { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'label_features', input: reply }] }) });
    });
    expect(result.proposal?.rows).toHaveLength(2);
    expect(result.usage).toEqual({ input: 900, output: 300 });
  });
  it('refuses an invalid or truncated reply', async () => {
    const signal = new AbortController().signal;
    const base = { provider: 'Claude' as const, model: 'm', summary: '{}', count: 2 };
    await expect(proposeLabels(base, 'k', signal, async () => Response.json({ usage: {}, stop_reason: 'tool_use',
      content: [{ type: 'tool_use', name: 'label_features', input: { features: [row(9, 'keep')] } }] }))).rejects.toThrow(/Unknown feature/);
    await expect(proposeLabels(base, 'k', signal, async () => Response.json({ usage: {}, stop_reason: 'max_tokens', content: [] }))).rejects.toThrow(/Incomplete/);
    await expect(proposeLabels(base, 'k', signal, async () => Response.json({ usage: {}, stop_reason: 'tool_use',
      content: [{ type: 'tool_use', name: 'set_dimensions', input: {} }] }))).rejects.toThrow(/Unexpected tool/);
  });
});

describe('MCP label bridge', () => {
  type Res = { statusCode: number; body?: string; headers: Record<string, string>; setHeader(k: string, v: string): void; end(b?: string): void; on(e: string, f: () => void): void };
  const response = () => {
    let done!: () => void;
    const finished = new Promise<void>((r) => { done = r; });
    const res: Res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; done(); }, on() {} };
    return { res, finished };
  };
  const request = (body: unknown, auth: string, origin?: string) => {
    const text = JSON.stringify(body);
    return Object.assign((async function* () { yield text; })(), {
      method: 'POST', setEncoding() {}, socket: { remoteAddress: '127.0.0.1' },
      headers: { host: '127.0.0.1:4173', 'content-type': 'application/json', authorization: 'Bearer ' + auth, ...(origin ? { origin } : {}) },
    });
  };
  it('expires a label share even when its timer callback has not run', async () => {
    vi.useFakeTimers();
    try {
      const bridge = labelBridge('pair','client');
      const browser = response();
      await bridge(request({ summary: '{}', count: 1 }, 'pair', 'http://127.0.0.1:4173') as never, browser.res as never, () => {});
      vi.setSystemTime(Date.now() + LABEL_SHARE_MS);
      const late = response();
      await bridge(request({ name: 'inspect_relief' }, 'client') as never, late.res as never, () => {});
      expect(late.res.statusCode).toBe(409);
      vi.advanceTimersByTime(LABEL_SHARE_MS);
      expect(browser.res.statusCode).toBe(408);
    } finally { vi.useRealTimers(); }
  });
  it('shares one draft, gives the client a ticket and delivers one validated proposal', async () => {
    const bridge = labelBridge('pair', 'client');
    const call = async (body: unknown, auth: string, origin?: string) => {
      const { res, finished } = response();
      void bridge(request(body, auth, origin) as never, res as never, () => {});
      await Promise.race([finished, new Promise((r) => setTimeout(r, 20))]);
      return res;
    };
    const browser = response();
    void bridge(request({ summary: labelSummary(draft()), count: 4 }, 'pair', 'http://127.0.0.1:4173') as never, browser.res as never, () => {});
    expect((await call({ summary: '{}', count: 1 }, 'pair', 'http://127.0.0.1:4173')).statusCode).toBe(409);
    expect((await call({ name: 'inspect_relief' }, 'pair')).statusCode).toBe(403);
    const inspected = JSON.parse((await call({ name: 'inspect_relief' }, 'client')).body!);
    expect(inspected.draft.features).toHaveLength(4);
    expect((await call({ name: 'label_features', ticket: 'wrong', features: [row(1, 'keep')] }, 'client')).statusCode).toBe(403);
    expect((await call({ name: 'label_features', ticket: inspected.ticket, features: [row(7, 'keep')] }, 'client')).statusCode).toBe(400);
    expect((await call({ name: 'label_features', ticket: inspected.ticket, features: [row(1, 'keep', 'body')] }, 'client')).statusCode).toBe(200);
    await browser.finished;
    expect(JSON.parse(browser.res.body!).proposal.rows[0]).toMatchObject({ feature: 1, label: 'body' });
    expect((await call({ name: 'label_features', ticket: inspected.ticket, features: [row(1, 'keep')] }, 'client')).statusCode).toBe(409);
  });
});

describe('MCP label bridge lifetime', () => {
  type Res = { statusCode: number; body?: string; writableEnded: boolean; destroyed: boolean; listeners: (() => void)[];
    setHeader(): void; end(b?: string): void; on(e: string, f: () => void): void; close(): void };
  const response = (): Res => ({
    statusCode: 200, writableEnded: false, destroyed: false, listeners: [],
    setHeader() {}, end(b) { this.body = b; this.writableEnded = true; },
    on(e, f) { if (e === 'close') this.listeners.push(f); },
    close() { this.destroyed = true; for (const f of this.listeners) f(); },
  });
  const request = (body: unknown, auth: string, origin?: string) => Object.assign((async function* () { yield JSON.stringify(body); })(), {
    method: 'POST', setEncoding() {}, socket: { remoteAddress: '127.0.0.1' },
    headers: { host: '127.0.0.1:4173', 'content-type': 'application/json', authorization: 'Bearer ' + auth, ...(origin ? { origin } : {}) },
  });
  const setup = async () => {
    const bridge = labelBridge('pair', 'client');
    const call = async (body: unknown) => { const res = response(); await bridge(request(body, 'client') as never, res as never, () => {}); return res; };
    const browser = response();
    await bridge(request({ summary: labelSummary(draft()), count: 4 }, 'pair', 'http://127.0.0.1:4173') as never, browser as never, () => {});
    expect(browser.writableEnded).toBe(false);
    const ticket = JSON.parse((await call({ name: 'inspect_relief' })).body!).ticket as string;
    return { call, browser, ticket };
  };
  const submit = (ticket: string) => ({ name: 'label_features', ticket, features: [row(1, 'keep', 'body')] });
  afterEach(() => { vi.useRealTimers(); });

  it('lets the client inspect repeatedly with the same ticket until one proposal is accepted', async () => {
    const { call, browser, ticket } = await setup();
    expect(JSON.parse((await call({ name: 'inspect_relief' })).body!).ticket).toBe(ticket);
    expect((await call(submit('wrong'))).statusCode).toBe(403);
    expect(browser.writableEnded).toBe(false);
    expect((await call(submit(ticket))).statusCode).toBe(200);
    expect(JSON.parse(browser.body!).proposal.rows).toHaveLength(1);
    expect((await call(submit(ticket))).statusCode).toBe(409);
    expect((await call({ name: 'inspect_relief' })).statusCode).toBe(409);
  });
  it('accepts exactly one of two concurrent submissions', async () => {
    const { call, browser, ticket } = await setup();
    const codes = (await Promise.all([call(submit(ticket)), call(submit(ticket))])).map((r) => r.statusCode).sort();
    expect(codes).toEqual([200, 409]);
    expect(JSON.parse(browser.body!).proposal.rows).toHaveLength(1);
  });
  it('ends the share when the browser cancels, and never delivers to a closed request', async () => {
    const first = await setup();
    first.browser.close();
    expect((await first.call({ name: 'inspect_relief' })).statusCode).toBe(409);
    expect((await first.call(submit(first.ticket))).statusCode).toBe(409);
    const second = await setup();
    second.browser.destroyed = true; // closed, but the close event has not run yet
    expect((await second.call(submit(second.ticket))).statusCode).toBe(409);
    expect(second.browser.body).toBeUndefined();
  });
  it('expires at an absolute deadline, timer or not', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const late = await setup();
    // The clock passes the deadline before the timer runs: inspection and submission are refused.
    vi.setSystemTime(Date.now() + LABEL_SHARE_MS);
    expect((await late.call({ name: 'inspect_relief' })).statusCode).toBe(409);
    expect((await late.call(submit(late.ticket))).statusCode).toBe(409);
    vi.runOnlyPendingTimers();
    expect(late.browser.statusCode).toBe(408);
    const timed = await setup();
    vi.advanceTimersByTime(LABEL_SHARE_MS);
    expect(timed.browser.statusCode).toBe(408);
    expect((await timed.call(submit(timed.ticket))).statusCode).toBe(409);
  });
});

describe('draft side', () => {
  it('describes features with nesting, size and treatment', () => {
    const facts = featureFacts(draft());
    expect(facts[0]).toMatchObject({ n: 1, colour: '#333333', inside: null, holes: 1, areaMm2: 576, treatment: `raised ${reliefTargets.primaryMm} mm` });
    expect(facts[1]).toMatchObject({ n: 2, inside: 1, areaMm2: 32 });
    expect(facts[3]).toMatchObject({ locked: true });
  });
  it('anchors numbers inside the feature and outside its holes', () => {
    const [x, y] = labelAnchor(draft().entities[0]!);
    expect(x < 4 || x > 36 || y < 4 || y > 36).toBe(true);
    const svg = numberedMapSvg(draft()).svg;
    expect(svg).toContain('>4</text>');
    expect(svg).toContain('#f4b0b0');
  });
  it('applies names and roles as one valid draft through the editor operations', () => {
    const base = draft();
    const rows = [row(1, 'primary', 'body outline'), row(2, 'transfer', 'eye'), row(3, 'exclude', 'blush')];
    expect(fillLoss(base, rows[1]!)).toMatchObject({ holes: 1, holeIds: [base.entities[1]!.holes[0]!.id] });
    expect(fillLoss(base, row(2, 'primary'))).toBeNull();
    expect(() => applyLabelRows(base, rows)).toThrow(/Feature 2: confirm filling its 1 hole first/);
    const next = applyLabelRows(base, rows, new Set([2]));
    expect(validateRelief(next)).toEqual([]);
    const [body, eye, blush] = next.entities;
    expect(body).toMatchObject({ treatmentId: 'primary', source: { label: 'body outline' } });
    expect(eye!.holes).toHaveLength(0);
    expect(next.treatments.find((t) => t.id === eye!.treatmentId)).toMatchObject({ mode: 'hollow', transfer: { colour: '#1a1a1a' } });
    expect(blush).toMatchObject({ excluded: true, source: { label: 'blush', origin: 'trace' } });
    expect(base.entities[1]!.holes).toHaveLength(1);
  });
  it('reuses only treatments that match the whole shared profile', () => {
    const base = draft();
    // A custom treatment sharing the primary height and one sharing the eye colour must not be picked up.
    base.treatments = base.treatments.map((t) => t.id === 'primary' ? { ...t, crownMm: t.crownMm + 0.4 } : t);
    base.treatments.push({ id: 'customEye', mode: 'hollow', heightMm: reliefTargets.transferMm, crownMm: 1.5, draftDeg: 5, transfer: { floorMm: 0, fillThicknessMm: reliefTargets.transferMm, colour: '#1A1A1A' } });
    const next = applyLabelRows(base, [row(1, 'primary'), row(2, 'transfer')], new Set([2]));
    const [body, eye] = next.entities;
    expect(body!.treatmentId).not.toBe('primary');
    expect(next.treatments.find((t) => t.id === body!.treatmentId)).toMatchObject({ mode: 'raised', heightMm: reliefTargets.primaryMm, crownMm: reliefTargets.crownMm, draftDeg: reliefTargets.draftDeg });
    expect(eye!.treatmentId).not.toBe('customEye');
    expect(next.treatments.find((t) => t.id === eye!.treatmentId)).toMatchObject({ crownMm: reliefTargets.crownMm, transfer: { colour: '#1a1a1a' } });
    // An exact match is reused.
    const again = applyLabelRows(next, [row(3, 'primary')]);
    expect(again.entities[2]!.treatmentId).toBe(body!.treatmentId);
    expect(again.treatments).toHaveLength(next.treatments.length);
  });
  it('refuses locked features and transfers without a traced colour', () => {
    const base = draft();
    expect(rowBlocked(base, row(4, 'keep'))).toBe('Locked');
    expect(() => applyLabelRows(base, [row(4, 'keep')])).toThrow(/Locked/);
    delete base.entities[2]!.source;
    expect(rowBlocked(base, row(3, 'transfer'))).toMatch(/colour/);
    expect(rowBlocked(base, row(3, 'exclude'))).toBeNull();
  });
});
