import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, type NodeId } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { cookieFlow, flowIssues } from './flow';

const square = (x0: number, y0: number, x1: number, y1: number) => ({ outer: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][], holes: [] });
const art = () => ({ detail: [square(0, 0, 4, 4), square(6, 0, 9, 3)], silhouette: [square(-10, -10, 20, 20)], source: null });
const box = { min: [0, 0, 0], max: [1, 1, 1] } as unknown as NonNullable<NodeResult['bounds']>;
const ok = (id: NodeId, extra: Partial<NodeResult> = {}): [NodeId, NodeResult] => [id, { id, geomKey: 'g', meshKey: 'm', bounds: box, localBounds: box, volume: 1, ...extra }];
const states = (f: ReturnType<typeof cookieFlow>) => f.steps.map((s) => s.state).join(' ');

describe('cookie flow', () => {
  it('starts with everything to do', () => {
    const s = new DocumentStore(createProject());
    const f = cookieFlow(s.project, [], new Map(), true);
    expect(f.stamp).toBeNull();
    expect(states(f)).toBe('todo todo todo todo todo');
    expect(f.steps.map((x) => x.id)).toEqual(['start', 'artwork', 'cutter', 'check', 'export']);
  });

  it('follows a built set: done, with the export ready', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const results = new Map([ok(ids.stampId), ok(ids.cutterId!), ok(ids.handleId!)]);
    const f = cookieFlow(s.project, [], results, true);
    expect(f.stamp?.id).toBe(ids.stampId);
    expect(f.cutterId).toBe(ids.cutterId);
    expect(f.handleIds).toEqual([ids.handleId]);
    expect(states(f)).toBe('done done done done todo');
    expect(f.steps[4]!.hint).toBe('Ready');
    expect(f.steps[2]!.hint).toBe('Cutter and handle');
  });

  it('shows building while the results are behind the document', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const f = cookieFlow(s.project, [], new Map([ok(ids.stampId)]), false);
    expect(states(f)).toBe('done busy busy busy todo');
    expect(f.steps[4]!.hint).toBe('Building…');
  });

  it('puts an error on the part that failed and on the check, and holds the export', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const results = new Map([
      ok(ids.stampId, { issues: [{ severity: 'warning', code: 'thin', message: 'A detail is thin.' }, { severity: 'info', code: 'note', message: 'A note.' }] }),
      ok(ids.cutterId!, { bounds: null, error: 'The cutter could not be built.' }),
      ok(ids.handleId!),
    ]);
    const f = cookieFlow(s.project, [], results, true);
    expect(states(f)).toBe('done done error error todo');
    expect(f.steps[3]!.hint).toBe('1 error');
    expect(f.steps[4]!.hint).toBe('Fix the errors first');
    // Errors first; notes are not issues.
    expect(f.issues.map((i) => [i.nodeId, i.severity])).toEqual([[ids.cutterId, 'error'], [ids.stampId, 'warning']]);
  });

  it('counts warnings without blocking the export', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const results = new Map([ok(ids.stampId, { issues: [{ severity: 'warning', code: 'thin', message: 'A detail is thin.' }] }), ok(ids.cutterId!), ok(ids.handleId!)]);
    const f = cookieFlow(s.project, [], results, true);
    expect(states(f)).toBe('done done done warn todo');
    expect(f.steps[3]!.hint).toBe('1 warning');
    expect(f.steps[4]!.hint).toBe('Ready');
  });

  it('treats a stamp without a cutter or handle as a choice, not a gap', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Stamp', artwork: art(), cutter: false, handle: false });
    expect(ids.cutterId).toBeNull();
    const f = cookieFlow(s.project, [], new Map([ok(ids.stampId)]), true);
    expect(states(f)).toBe('done done off done todo');
    expect(f.steps[2]!.hint).toBe('Stamp only');
  });

  it('does not pick a set for the user when there are two', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const b = commands.addCookieSet(s, { name: 'B', artwork: art() });
    const none = cookieFlow(s.project, [], new Map(), true);
    expect(none.stamp).toBeNull();
    expect(states(none)).toBe('done todo todo todo todo');
    expect(none.steps[1]!.hint).toBe('Choose a set');
    expect(cookieFlow(s.project, [b.cutterId!], new Map(), true).stamp?.id).toBe(b.stampId);
    expect(cookieFlow(s.project, [a.stampId], new Map(), true).cutterId).toBe(a.cutterId);
  });

  it('lists issues only for the parts asked about', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const results = new Map([ok(ids.stampId, { error: 'Bad artwork.' }), ok(ids.cutterId!, { error: 'Bad cutter.' })]);
    expect(flowIssues(s.project, results, [ids.cutterId!]).map((i) => i.message)).toEqual(['Bad cutter.']);
  });
});
