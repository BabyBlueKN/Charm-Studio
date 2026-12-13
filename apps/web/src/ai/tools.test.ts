import { expect, it } from 'vitest';
import { commands, createProject, DocumentStore } from '@charm-studio/document';
import { rect } from '@charm-studio/contours';
import { propose } from '../../assistantServer';
import { draftEdit } from './tools';
import { parseChanges } from './contract';

const args = { changes: [{ field: 'detailMm', value: 2.1 }, { field: 'draftDeg', value: 4 }] };

it('applies the validated fields together, supports undo and rejects stale drafts', () => {
  const store = new DocumentStore(createProject());
  const square = [rect(-20, -20, 20, 20)];
  const { stampId } = commands.addCookieSet(store, { name: 'Test', artwork: { detail: square, silhouette: square, source: null } });
  const draft = draftEdit(store, store.revision, stampId, args);
  expect(store.project.nodes[stampId]).toMatchObject({ settings: { detailMm: 3 } });
  draft.commit();
  expect(store.project.nodes[stampId]).toMatchObject({ settings: { detailMm: 2.1, draftDeg: 4 } });
  store.undo();
  expect(store.project.nodes[stampId]).toMatchObject({ settings: { detailMm: 3, draftDeg: 5 } });
  expect(draft.commit).toThrow(/changed/);
  expect(() => draftEdit(store, store.revision, stampId, { changes: [{ field: 'detailMm', value: -1 }] })).toThrow();
});

it.each(['__proto__', 'standard', 'artwork', 'clearanceMm'])('rejects unauthorized stamp field %s', (field) => {
  expect(() => parseChanges('stamp', { changes: [{ field, value: 1 }] })).toThrow();
});

it.each(['OpenAI', 'Claude'] as const)('accepts only completed %s tool calls', async (provider) => {
  const input = { provider, model: 'test', prompt: 'edit', kind: 'stamp' as const, summary: '{}' };
  const signal = new AbortController().signal;
  const result = await propose(input, 'mock-key', signal, async (url, options) => {
    expect(String(options?.body)).not.toContain('mock-key');
    expect(String(url)).toContain(provider === 'OpenAI' ? '/responses' : '/messages');
    return Response.json({ usage: { input_tokens: 20, output_tokens: 10 }, ...(provider === 'OpenAI'
      ? { status: 'completed', output: [{ type: 'function_call', name: 'set_dimensions', arguments: JSON.stringify(args) }] }
      : { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'set_dimensions', input: args }] }) });
  });
  expect(result.args).toEqual(args);
  await expect(propose(input, 'mock-key', signal, async () => Response.json({ status: 'incomplete', stop_reason: 'max_tokens' }))).rejects.toThrow(/Incomplete/);
});

it('a second opinion never advertises or accepts edits', async () => {
  await expect(propose({ provider: 'Claude', model: 'test', prompt: 'review', kind: 'stamp', summary: '{}', review: true },
    'test', new AbortController().signal, async (_, opts) => {
      expect(JSON.parse(String(opts?.body)).tools).toBeUndefined();
      return Response.json({ usage: {}, stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'set_dimensions', input: args }] });
    })).rejects.toThrow(/Unexpected tool/);
});

it('scopes a region proposal to one readable component and rejects stamp-level fields', () => {
  const store = new DocumentStore(createProject());
  const detail = [rect(-10, -4, -5, 4), rect(5, -2, 11, 2)];
  const { stampId } = commands.addCookieSet(store, { name: 'Pair', artwork: { detail, silhouette: [rect(-20, -20, 20, 20)], source: null } });
  expect(() => draftEdit(store, store.revision, stampId, args, 1)).toThrow();
  const draft = draftEdit(store, store.revision, stampId, { changes: [{ field: 'centerYMm', value: -0.25 }] }, 1);
  expect(draft.before).toMatchObject({ kind: 'region', ordinal: 2, dimensions: { centerXMm: 8, centerYMm: 0 } });
  draft.commit();
  expect(store.project.nodes[stampId]).toMatchObject({ artwork: { detail: [detail[0], rect(5, -2.25, 11, 1.75)] } });
});

it('bounds import proposals and rejects conflicting or untrusted targets', () => {
  const request = (...changes: [string,number][]) => parseChanges('artwork', { changes: changes.map(([field,value]) => ({ field,value })) });
  expect(request(['boreMm',79],['extraOutlineMm',0.125])).toEqual({boreMm:79, extraOutlineMm:0.125});
  expect(() => request(['stampMm',72],['boreMm',80])).toThrow();
  expect(() => request(['stampMm',-1])).toThrow();
  expect(() => request(['extraOutlineMm',Infinity])).toThrow();
  expect(() => request(['draftDeg',4])).toThrow();
});
