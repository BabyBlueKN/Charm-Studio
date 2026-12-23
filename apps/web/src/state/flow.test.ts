import { describe, expect, it } from 'vitest';
import { commands, createProject, DocumentStore, type NodeId } from '@charm-studio/document';
import { lockParts } from '@charm-studio/defaults';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { cookieFlow, flowIssues, looseParts } from './flow';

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
    // Results from before the edit are not used, not even their errors.
    const f = cookieFlow(s.project, [], new Map([ok(ids.stampId), ok(ids.cutterId!, { error: 'Old error.' })]), false);
    expect(states(f)).toBe('done busy busy busy todo');
    expect(f.issues).toEqual([]);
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

  it('a picture with lines too thin to print is something to look at, and does not hold the export', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const results = new Map([ok(ids.stampId), ok(ids.cutterId!), ok(ids.handleId!)]);
    const f = cookieFlow(s.project, [], results, true, () => 2);
    expect(states(f)).toBe('done done done warn todo');
    expect(f.issues).toEqual([{ nodeId: ids.stampId, name: s.project.nodes[ids.stampId]!.name, severity: 'warning', message: '2 pieces of the picture have lines too thin to print. Make them thicker, or make the cookie bigger.' }]);
    // A stamp that was not made has something else to fix first.
    expect(flowIssues(s.project, new Map([ok(ids.stampId, { error: 'Bad artwork.' })]), [ids.stampId], () => 2).map((i) => i.message)).toEqual(['Bad artwork.']);
  });

  it('treats a stamp without a cutter or handle as a choice, not a gap', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Stamp', artwork: art(), cutter: false, handle: false });
    expect(ids.cutterId).toBeNull();
    const f = cookieFlow(s.project, [], new Map([ok(ids.stampId)]), true);
    expect(states(f)).toBe('done done off done todo');
    expect(f.steps[2]!.hint).toBe('Stamp only');
  });

  it('a design of only handles has no picture and no cutter step', () => {
    const s = new DocumentStore(createProject());
    expect(looseParts(s.project)).toBeNull();
    const ids = commands.addHandles(s, [{ revision: 'V7.1', at: [0, 0] }, { revision: 'V7.1F', at: [30, 0] }]);
    expect(looseParts(s.project)).toBe('handles');
    const f = cookieFlow(s.project, [], new Map(ids.map((id) => ok(id))), true);
    expect(f.steps.map((x) => `${x.id} ${x.state}`)).toEqual(['start done', 'check done', 'export todo']);
    expect(f.steps[0]!.label).toBe('Handles');
    expect(f.steps[2]!.hint).toBe('Ready');
    expect(states(cookieFlow(s.project, [], new Map([ok(ids[0]!), ok(ids[1]!, { error: 'No' })]), true))).toBe('done error todo');
    commands.addLockParts(s, [{ part: lockParts[0]!.id, at: [60, 0] }]);
    expect(looseParts(s.project)).toBe('handles and locks');
    // A handle that belongs to a stamp is part of a set.
    commands.addCookieSet(s, { name: 'A', artwork: art() });
    expect(looseParts(s.project)).toBeNull();
  });

  it('does not pick a set for the user when there are two', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const b = commands.addCookieSet(s, { name: 'B', artwork: art() });
    const ids = [a, b].flatMap((x) => [x.stampId, x.cutterId!, x.handleId!]);
    const none = cookieFlow(s.project, [], new Map(ids.map((id) => ok(id))), true);
    expect(none.stamp).toBeNull();
    // No set is chosen, but all of them are made: the steps do not go back to the picture.
    expect(states(none)).toBe('done done done done todo');
    expect(none.steps[4]!.hint).toBe('Ready');
    expect(states(cookieFlow(s.project, [], new Map(), false))).toBe('done busy busy busy todo');
    const bad = cookieFlow(s.project, [], new Map(ids.map((id) => ok(id, id === b.cutterId ? { error: 'No' } : {}))), true);
    expect(states(bad)).toBe('done done error error todo');
    expect(bad.issues.map((i) => i.nodeId)).toEqual([b.cutterId]);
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

  it('never calls a set clean while a visible part has no geometry', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Heart', artwork: art() });
    const f = cookieFlow(s.project, [], new Map([ok(ids.stampId), ok(ids.handleId!)]), true);
    expect(states(f)).toBe('done done error error todo');
    expect(f.steps[4]!.hint).toBe('Fix the errors first');
    expect(f.issues).toEqual([{ nodeId: ids.cutterId, name: s.project.nodes[ids.cutterId!]!.name, severity: 'error', message: 'No geometry was built for this part.' }]);
  });

  it('leaves a hidden stamp out: a cutter-only set is done when its cutter is', () => {
    const s = new DocumentStore(createProject());
    const ids = commands.addCookieSet(s, { name: 'Star', artwork: art(), handle: false, hideStamp: true });
    const f = cookieFlow(s.project, [ids.cutterId!], new Map([ok(ids.cutterId!)]), true);
    expect(f.stamp?.id).toBe(ids.stampId);
    expect(states(f)).toBe('done off done done todo');
    expect(f.steps[1]!.hint).toBe('Stamp hidden');
    expect(f.steps[4]!.hint).toBe('Ready');
  });

  it('a handle that names its stamp belongs to that set, even beside other stamps', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addCookieSet(s, { name: 'A', artwork: art() });
    const b = commands.addCookieSet(s, { name: 'B', artwork: art(), cutter: false, handle: false });
    const results = new Map([ok(a.stampId), ok(a.cutterId!), ok(a.handleId!, { bounds: null, error: 'Bad handle.' }), ok(b.stampId)]);
    const fb = cookieFlow(s.project, [b.stampId], results, true);
    expect(fb.handleIds).toEqual([]);
    expect(fb.steps[2]!.hint).toBe('Stamp only');
    const fa = cookieFlow(s.project, [a.stampId], results, true);
    expect(fa.handleIds).toEqual([a.handleId]);
    expect(fa.steps[2]!.hint).toBe('Cutter and handle');
    expect(states(fa)).toBe('done done error error todo');
  });

  it('does not give one set the handle of another (older handles without a stamp link)', () => {
    const s = new DocumentStore(createProject());
    const a = commands.addCookieSet(s, { name: 'A', standard: 'V7', artwork: art() });
    s.transact('older file', (d) => { const h = d.nodes[a.handleId!]; if (h?.kind === 'handle') delete h.stampId; });
    const b = commands.addCookieSet(s, { name: 'B', artwork: art(), cutter: false, handle: false });
    // A's handle failed; B is a stamp on its own.
    const results = new Map([ok(a.stampId), ok(a.cutterId!), ok(a.handleId!, { bounds: null, error: 'Bad handle.' }), ok(b.stampId)]);
    const fb = cookieFlow(s.project, [b.stampId], results, true);
    expect(fb.handleIds).toEqual([]);
    expect(states(fb)).toBe('done done off done todo');
    expect(fb.steps[2]!.hint).toBe('No cutter');
    // With two stamps side by side the handle is nobody's for certain, so A does not claim it either.
    const fa = cookieFlow(s.project, [a.stampId], results, true);
    expect(fa.handleIds).toEqual([]);
    expect(fa.steps[2]!.hint).toBe('Cutter');
    expect(states(fa)).toBe('done done done done todo');
  });
});
