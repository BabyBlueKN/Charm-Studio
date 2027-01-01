/** Draw dots as the app plays it (CX-45a): edits wait for the worker, one after the other, and the dots may change before an edit gets its turn. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Vec3 } from '@charm-studio/core';

vi.mock('../state/app', () => ({ toast: () => undefined }));

import { aimDot, cancelModel, chooseAt, chooseDot, closeDots, cutAlongSeam, deleteChosenDot, deleteDot, dotsAt, dotsDone, dotSteps, dragDot, editPlanLine, goBehind, hidePart, insertDot, keepPlanLine, stepPlan, openDots, snapToEdges, startDots, takeOther, undoDot, redoDots, stopDots, undoDots, useModel, viewOfModel, workerForTest, type ModelPart, type PlanState } from './model';

const UP: Vec3 = [0, 0, 1], NONE: [Vec3, Vec3] = [[0, 0, 0], UP];
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const xs = () => useModel.getState().dots?.points.map((p) => p[0]);
const past = () => useModel.getState().dotEdit?.past.length ?? 0;
let gate: Promise<void> | null, bad: boolean, seams: number, untidy = false, held: number[] = [], asked: Vec3 | null = null;
/** The worker answers only once the returned function is called. */
function hold(): () => void {
  let open!: () => void;
  gate = new Promise((r) => { open = r; });
  return () => { gate = null; open(); };
}
/** A worker that puts a dot where the ray starts, and a line straight through the dots; the edge a line snaps to lies 1 to the side of them (y). */
function newWorker(): void {
  workerForTest({
    seamDot: async (_: string, [x]: Vec3): Promise<Vec3> => {
      if (gate) await gate;
      if (bad) throw new Error('Not found.');
      return [x, 0, 0];
    },
    snappedDot: async (_: string, [x]: Vec3, _way: Vec3, [before]: ({ dot: Vec3; on: Vec3 | null } | null)[]) => {
      if (gate) await gate;
      if (bad) throw new Error('Not found.');
      asked = before?.on ?? null;
      return { at: [x, 0, 0], on: [x, 1, 0] };
    },
    readyEdges: async () => undefined,
    seam: async (_: string, points: Vec3[], closed: boolean) => {
      seams++;
      if (gate) await gate;
      return { line: Float32Array.from(closed && points[0]?.[1] === 1 ? [...points.flat(), 1.5, 1, 0] : points.flat()), closed, flat: true, plane: { normal: UP, point: points[0]! }, unevenMm: 0, lengthMm: 1 };
    },
    snapped: async (_: string, points: Vec3[], legs: number[], _behind: number[], places: (Vec3 | null)[]) => {
      seams++;
      held = legs;
      if (gate) await gate;
      const at = Float32Array.from(points.flatMap(([x], i) => places[i] ?? [x, 1, 0]));
      return { line: at, at, closed: false, flat: false, plane: null, unevenMm: 0, lengthMm: 1, others: [{ line: at, dots: [[2.1, 2, 0], [3.1, 2, 0]] as Vec3[], from: 1, to: 3 }] };
    },
    ontoSkin: async (_: string, line: Float32Array) => line,
    aimed: async (_: string, points: Vec3[], from: Vec3) => {
      if (gate) await gate;
      return Float32Array.from([...points.at(-1)!, ...from]);
    },
    tidyLoop: async (_: string, points: Vec3[]) => {
      if (gate) await gate;
      if (untidy) throw new Error('No.');
      return { dots: points.map(([x]): Vec3 => [x, 1, 0]), onEdge: 1 };
    },
    edgeDot: async (_: string, [x]: Vec3): Promise<Vec3> => [x, 1, 0],
    places: async () => [],
  } as never);
  const whole: ModelPart = { key: '0', shape: {} as ModelPart['shape'], volumeMm3: 4000, min: [0, 0, 0], max: [20, 20, 20], way: [0, 0, 0], number: 1 };
  useModel.setState({ phase: 'open', inView: true, busy: null, finding: null, now: { parts: [whole], cuts: [] }, past: [], future: [], selected: '0' });
}
const add = (x: number) => chooseAt('0', [x, 0, 0], UP);
const dragTo = (i: number, x: number, done = false) => dragDot(i, '0', [x, 0, 0], UP, done);

describe('Draw dots, with a worker that takes its time', () => {
  beforeEach(async () => {
    vi.stubGlobal('window', globalThis);
    [gate, bad, seams] = [null, false, 0];
    newWorker();
    startDots();
    for (const x of [1, 2, 3, 4, 5]) add(x);
    await dotsDone();
    await tick();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('shows no line to the pointer any more once it left, though the worker answers later (review of PR 388)', async () => {
    const shown: (number[] | null)[] = [], was = viewOfModel.view;
    viewOfModel.view = { setAim: (line: Float32Array | null) => void shown.push(line && [...line]) } as never;
    try {
      aimDot('0', [9, 0, 0], UP);
      await tick();
      expect(shown).toEqual([[5, 0, 0, 9, 0, 0]]);
      const open = hold();
      aimDot('0', [10, 0, 0], UP);
      await tick();
      aimDot('', [0, 0, 0], UP);
      open();
      await tick();
      expect(shown.slice(1)).toEqual([null]);
      // Back on it while the old answer is still on its way: only the new place is drawn.
      const again = hold();
      aimDot('0', [11, 0, 0], UP);
      await tick();
      aimDot('', [0, 0, 0], UP);
      aimDot('0', [12, 0, 0], UP);
      again();
      await tick();
      expect(shown.slice(2)).toEqual([null, [5, 0, 0, 12, 0, 0]]);
    } finally { viewOfModel.view = was; }
  });
  it('takes the second edge shown beside the line, as one step, and keeps the line on it', async () => {
    useModel.setState((s) => ({ dots: { ...s.dots!, snap: true } }));
    snapToEdges(true);
    await vi.waitFor(() => expect(useModel.getState().dots?.seam?.others).toHaveLength(1));
    const steps = past();
    expect(held).toEqual([]);
    takeOther(0);
    await dotsDone();
    expect(xs()).toEqual([1, 2.1, 3.1, 4, 5]);
    expect(past()).toBe(steps + 1);
    await vi.waitFor(() => expect(held).toEqual([1]));
    // A dot of it that is moved by hand no longer belongs to it.
    dragTo(1, 2.4, true);
    await dotsDone();
    await vi.waitFor(() => expect(held).toEqual([]));
    undoDots();
    undoDots();
    await dotsDone();
    expect(xs()).toEqual([1, 2, 3, 4, 5]);
    // One shown for other dots is not taken.
    useModel.setState((s) => ({ dots: { ...s.dots!, points: [...s.dots!.points] } }));
    takeOther(0);
    await dotsDone();
    expect(xs()).toEqual([1, 2, 3, 4, 5]);
  });

  it('Escape lets go of the chosen dot first and keeps the dots; the next one stops', () => {
    chooseDot(1);
    cancelModel();
    expect([xs(), useModel.getState().dotEdit?.chosen, past()]).toEqual([[1, 2, 3, 4, 5], null, 5]);
    cancelModel();
    expect(useModel.getState().dots).toBeNull();
  });

  it('a click where a dot was just let go chooses that dot, also while its place is still being found', async () => {
    const open = hold();
    dragTo(1, 9, true);
    chooseDot(null);
    add(9);
    open();
    await dotsDone();
    expect([xs(), useModel.getState().dotEdit?.chosen, past()]).toEqual([[1, 9, 3, 4, 5], 1, 6]);
    add(9.5);
    await dotsDone();
    expect(xs()).toEqual([1, 9, 3, 4, 5, 9.5]);
  });

  it('Backspace twice on one chosen dot takes away that one only', async () => {
    const open = hold();
    add(6);
    chooseDot(1);
    deleteChosenDot();
    deleteChosenDot();
    open();
    await dotsDone();
    expect(xs()).toEqual([1, 3, 4, 5, 6]);
  });

  it('takes away the dots that were shown as 1 and 3, not what has those numbers later', async () => {
    const open = hold();
    add(6);
    deleteDot(0);
    deleteDot(2);
    open();
    await dotsDone();
    expect(xs()).toEqual([2, 4, 5, 6]);
  });

  it('takes the right dot away after it was moved by a drag still on its way', async () => {
    const open = hold();
    dragTo(2, 3.5, true);
    deleteDot(2);
    open();
    await dotsDone();
    expect(xs()).toEqual([1, 2, 4, 5]);
  });

  it('puts dots into the gaps that were clicked, two into one gap in order', async () => {
    const open = hold();
    insertDot(0, '0', [1.5, 0, 0], UP);
    insertDot(2, '0', [3.5, 0, 0], UP);
    insertDot(0, '0', [1.7, 0, 0], UP);
    insertDot(0, '0', [1.2, 0, 0], UP);
    open();
    await dotsDone();
    expect(xs()).toEqual([1, 1.2, 1.5, 1.7, 2, 3, 3.5, 4, 5]);
  });

  it('tells the gap by the dots the line was drawn for, while a new line is still on its way', async () => {
    const open = hold();
    deleteDot(0);
    await dotsDone();
    // The line shown is still the one from 1 to 5: its gap 2 is between 3 and 4.
    insertDot(2, '0', [3.5, 0, 0], UP);
    open();
    await dotsDone();
    expect(xs()).toEqual([2, 3, 3.5, 4, 5]);
  });

  it('puts nothing in when the dot before the gap is gone', async () => {
    const open = hold();
    add(6);
    deleteDot(1);
    insertDot(1, '0', [2.5, 0, 0], UP);
    open();
    await dotsDone();
    expect(xs()).toEqual([1, 3, 4, 5, 6]);
  });

  it('a drag is one step, and undo and other edits do nothing while it lasts', async () => {
    const before = past();
    dragTo(2, 3.1);
    await dotsDone();
    undoDots();
    undoDot();
    deleteDot(0);
    add(9);
    dragTo(2, 3.2, true);
    await dotsDone();
    expect([xs(), past() - before]).toEqual([[1, 2, 3.2, 4, 5], 1]);
    undoDots();
    await dotsDone();
    expect(xs()).toEqual([1, 2, 3, 4, 5]);
  });

  it('a dot chosen while a drag that was let go is still on its way stays chosen', async () => {
    const chosen = () => useModel.getState().dotEdit?.chosen, open = hold();
    dragTo(1, 20);
    dragTo(1, 21, true);
    chooseDot(0);
    open();
    await dotsDone();
    expect([xs(), chosen(), past()]).toEqual([[1, 21, 3, 4, 5], 0, 6]);
    // Letting go of the choice counts too; and the next drag chooses its own dot again.
    const next = hold();
    dragTo(2, 30, true);
    chooseDot(null);
    next();
    await dotsDone();
    expect([xs(), chosen()]).toEqual([[1, 21, 30, 4, 5], null]);
    dragTo(3, 40, true);
    await dotsDone();
    expect([xs(), chosen()]).toEqual([[1, 21, 30, 40, 5], 3]);
  });

  it('a drag cut short by other work stays one step that can be taken back, and a delete meanwhile says it was not taken up', async () => {
    const before = past();
    dragTo(2, 3.1);
    expect(deleteDot(0)).toBe(false);
    await dotsDone();
    useModel.setState({ busy: 'Saving…' });
    dragTo(2, 3.2);
    await dotsDone();
    useModel.setState({ busy: null });
    expect([xs(), past() - before]).toEqual([[1, 2, 3.1, 4, 5], 1]);
    undoDots();
    await dotsDone();
    expect(xs()).toEqual([1, 2, 3, 4, 5]);
  });

  it('a drag that never ended does not block the next one, each a step of its own', async () => {
    const before = past();
    dragTo(0, 1.2);
    await dotsDone();
    dragTo(3, 4.4);
    dragTo(3, 4.5, true);
    await dotsDone();
    expect([xs(), past() - before]).toEqual([[1.2, 2, 3, 4.5, 5], 2]);
  });

  it('a drag goes on after a place that could not be found', async () => {
    const before = past();
    dragTo(0, 1.2);
    await dotsDone();
    bad = true;
    dragTo(0, 1.3);
    await dotsDone();
    bad = false;
    dragTo(0, 1.6);
    dragDot(0, '', ...NONE, true);
    await dotsDone();
    expect([xs(), past() - before]).toEqual([[1.6, 2, 3, 4, 5], 1]);
  });

  it('dots put down by code during a drag can be dragged at once', async () => {
    dragTo(0, 1.2);
    await dotsDone();
    useModel.setState({ dots: { part: '0', points: [[7, 0, 0], [8, 0, 0], [9, 0, 0]], closed: true, groove: true, seam: null } });
    expect(dotSteps(useModel.getState()).back).toBe(false);
    dragTo(0, 7.5, true);
    await dotsDone();
    expect([xs(), past()]).toEqual([[7.5, 8, 9], 1]);
  });

  it('draws an open line anew as its dot is dragged', async () => {
    seams = 0;
    for (let i = 0; i < 4; i++) {
      dragTo(0, 1 + i / 100);
      await dotsDone();
      await tick();
      expect(seams).toBe(i + 1);
    }
    dragTo(0, 1.5, true);
    await dotsDone();
  });

  it('works a closed line out when a dragged dot rests or is let go, not all along the way: each time it is checked as a cut', async () => {
    closeDots();
    await dotsDone();
    await tick();
    seams = 0;
    for (let i = 0; i < 8; i++) {
      dragTo(0, 1 + i / 100);
      await dotsDone();
    }
    expect(seams).toBe(0);
    await tick(250);
    expect(seams).toBe(1);
    dragTo(0, 1.5, true);
    await dotsDone();
    await tick();
    expect(seams).toBe(2);
  });

  it('chooses the dot that has the number now, or the one before, only when asked', async () => {
    deleteDot(1, true);
    await dotsDone();
    expect(useModel.getState().dotEdit?.chosen).toBe(1);
    deleteDot(3, true);
    await dotsDone();
    expect([xs(), useModel.getState().dotEdit?.chosen]).toEqual([[1, 3, 4], 2]);
    deleteDot(0);
    await dotsDone();
    expect(useModel.getState().dotEdit?.chosen).toBeNull();
  });

  it('never cuts along a line of other dots', async () => {
    closeDots();
    await dotsDone();
    await tick();
    const { dots } = useModel.getState(), moved = dots!.points.map(([x]): Vec3 => [x + 10, 0, 0]);
    // As after another file was opened while a line was worked out, and closed again: new dots, the line of the old ones.
    useModel.setState({ dots: { ...dots!, points: moved } });
    await cutAlongSeam();
    expect(useModel.getState().plane?.point).toEqual([11, 0, 0]);
  });

  const ys = () => useModel.getState().dots?.points.map((p) => p[1]), shown = () => [...dotsAt(useModel.getState().dots!)].filter((_, i) => i % 3 === 1);
  it('with Snap to edges shows the dots on the line while drawing, and makes the loop tidy when it closes, in one step', async () => {
    // Shown on the edge, but still kept where they were put: turned off, they are there again.
    expect([ys(), shown()]).toEqual([[0, 0, 0, 0, 0], [1, 1, 1, 1, 1]]);
    snapToEdges(false);
    await dotsDone();
    await tick();
    expect(shown()).toEqual([0, 0, 0, 0, 0]);
    snapToEdges(true);
    const before = past();
    closeDots();
    await dotsDone();
    await tick();
    expect([ys(), useModel.getState().dots?.closed, past() - before]).toEqual([[1, 1, 1, 1, 1], true, 1]);
    // A dot moved on the closed line goes to the edge beside it.
    dragTo(0, 1.4, true);
    await dotsDone();
    expect([xs()![0], ys()![0]]).toEqual([1.4, 1]);
    undoDots();
    undoDots();
    await dotsDone();
    expect([ys(), useModel.getState().dots?.closed]).toEqual([[0, 0, 0, 0, 0], false]);
  });

  it('gives the dots back as they were drawn when the loop is opened to go on, unless the line was changed since', async () => {
    closeDots();
    openDots();
    await dotsDone();
    expect([ys(), useModel.getState().dots?.closed]).toEqual([[0, 0, 0, 0, 0], false]);
    closeDots();
    await dotsDone();
    dragTo(0, 1.4, true);
    await dotsDone();
    openDots();
    await dotsDone();
    expect([xs(), ys()]).toEqual([[1.4, 2, 3, 4, 5], [1, 1, 1, 1, 1]]);
  });

  it('without Snap to edges closes the loop as it was drawn, and makes it tidy when that is turned on after', async () => {
    snapToEdges(false);
    closeDots();
    await dotsDone();
    expect([ys(), useModel.getState().dots?.closed]).toEqual([[0, 0, 0, 0, 0], true]);
    snapToEdges(true);
    await dotsDone();
    expect([ys(), useModel.getState().dots?.closed]).toEqual([[1, 1, 1, 1, 1], true]);
    undoDots();
    await dotsDone();
    expect(ys()).toEqual([0, 0, 0, 0, 0]);
  });

  it('closes the loop as it was drawn when Snap to edges is turned off while it is made tidy', async () => {
    const open = hold();
    closeDots();
    await tick();
    snapToEdges(false);
    open();
    await dotsDone();
    expect([ys(), useModel.getState().dots?.closed, useModel.getState().dots?.snap]).toEqual([[0, 0, 0, 0, 0], true, false]);
  });

  it('keeps the dots on the line while it is worked out for one more', async () => {
    const open = hold();
    add(6);
    // The new dot waits for the worker, then the line for it does.
    await tick();
    open();
    const again = hold();
    await dotsDone();
    await tick();
    // The new one too lies where it will be on the line from the first moment, and does not jump there.
    expect([ys(), shown()]).toEqual([[0, 0, 0, 0, 0, 0], [1, 1, 1, 1, 1, 1]]);
    expect(asked).toEqual([5, 1, 0]);
    again();
    await tick();
    expect(shown()).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it('takes Snap to edges and the grooves back with a step, and makes them again (Codex, curves 9)', async () => {
    const modes = () => { const d = useModel.getState().dots!; return [xs()!.length, !!d.snap, d.groove, shown()[0]]; }, settled = async () => { await dotsDone(); await tick(); };
    snapToEdges(false);
    add(6);
    await settled();
    expect(modes()).toEqual([6, false, false, 0]);
    undoDots();
    await settled();
    expect(modes()).toEqual([5, false, false, 0]);
    undoDots();
    await settled();
    expect(modes()).toEqual([5, true, false, 1]);
    redoDots();
    redoDots();
    await settled();
    expect(modes()).toEqual([6, false, false, 0]);
    // A line along the grooves, as cuts of before have it.
    useModel.setState((s) => ({ dots: { ...s.dots!, groove: true, snap: false } }));
    snapToEdges(true);
    await settled();
    undoDots();
    await settled();
    expect(modes()).toEqual([6, false, true, 0]);
  });
  it('turned on for a closed loop, is one step together with the tidy line', async () => {
    snapToEdges(false);
    closeDots();
    await dotsDone();
    const steps = past();
    snapToEdges(true);
    await dotsDone();
    expect([ys(), useModel.getState().dots?.snap, past() - steps]).toEqual([[1, 1, 1, 1, 1], true, 1]);
    undoDots();
    await dotsDone();
    expect([ys(), useModel.getState().dots?.snap, useModel.getState().dots?.closed]).toEqual([[0, 0, 0, 0, 0], false, true]);
  });
  it('puts no dot on a part that was hidden meanwhile, and moves none there (Codex, curves 10)', async () => {
    for (const act of [() => add(6), () => insertDot(1, '0', [2.5, 0, 0], UP), () => dragTo(1, 9, true)]) {
      const open = hold();
      act();
      await tick();
      hidePart('0');
      open();
      await dotsDone();
      expect(xs()).toEqual([1, 2, 3, 4, 5]);
      hidePart('0');
    }
  });
  it('snaps a loop with its back half hidden', async () => {
    const was = viewOfModel.view;
    viewOfModel.view = { seesPlace: (_: string, [x]: Vec3) => x <= 3, setAim: () => undefined, looksBehind: () => false } as never;
    try {
      closeDots();
      await dotsDone();
      expect(ys()).toEqual([1, 1, 1, 1, 1]);
    } finally { viewOfModel.view = was; }
  });
  it('closes the loop on a hidden part', async () => {
    hidePart('0');
    try {
      closeDots();
      await dotsDone();
      expect(useModel.getState().dots?.closed).toBe(true);
    } finally { hidePart('0'); }
  });
  it('snaps past a single dot on the rim of the view', async () => {
    const was = viewOfModel.view;
    viewOfModel.view = { setAim: () => undefined, looksBehind: () => false, seesPlace: (_: string, [x, y]: Vec3) => x < 3 || (x === 3 && y < 1) } as never;
    try {
      closeDots();
      await dotsDone();
      expect(ys()).toEqual([1, 1, 1, 1, 1]);
    } finally { viewOfModel.view = was; }
  });
  it.each([false, true])('rejects a newly hidden segment even with a jump elsewhere (%s)', async (jump) => {
    if (jump) {
      goBehind(3, true);
      await dotsDone();
    }
    const was = viewOfModel.view;
    viewOfModel.view = { setAim: () => undefined, looksBehind: () => false, seesPlace: (_: string, [x, y]: Vec3) => x < 1.25 || x > 2.75 || y < 1 } as never;
    try {
      closeDots();
      await dotsDone();
      await tick();
      expect(ys()).toEqual([0, 0, 0, 0, 0]);
      expect(useModel.getState().dots?.seam?.line).not.toContain(1.5);
    } finally { viewOfModel.view = was; }
  });
  it('keeps a dot where the hand put it when the edge beside it cannot be seen from there (Codex, curves 6)', async () => {
    const was = viewOfModel.view;
    viewOfModel.view = { setAim: () => undefined, looksBehind: () => false, seesPlace: (_: string, [, y]: Vec3) => y < 1 } as never;
    try {
      add(6);
      await dotsDone();
      await tick();
      expect(shown()).toEqual([1, 1, 1, 1, 1, 0]);
      closeDots();
      await dotsDone();
      expect(ys()).toEqual([0, 0, 0, 0, 0, 0]);
      dragTo(0, 1.4, true);
      await dotsDone();
      expect([xs()![0], ys()![0]]).toEqual([1.4, 0]);
    } finally { viewOfModel.view = was; }
  });

  it('opened to go on after Snap to edges was turned off and on, gives the dots back that were drawn first', async () => {
    closeDots();
    await dotsDone();
    snapToEdges(false);
    snapToEdges(true);
    await dotsDone();
    openDots();
    await dotsDone();
    expect(ys()).toEqual([0, 0, 0, 0, 0]);
  });
  it('closes the loop as it was drawn when it cannot be made tidy', async () => {
    untidy = true;
    closeDots();
    await dotsDone();
    untidy = false;
    expect([ys(), useModel.getState().dots?.closed, useModel.getState().problem]).toEqual([[0, 0, 0, 0, 0], true, null]);
  });

  it('says nothing in the next model about an edit to the last one', async () => {
    const open = hold();
    bad = true;
    add(6);
    newWorker();
    open();
    await dotsDone();
    await tick();
    expect(useModel.getState().problem).toBeNull();
  });
});

describe('The line of a planned cut, changed by dots (CX-45b)', () => {
  const item = { name: 'Left arm', kind: 'limb', chosen: true, object: 'x', plane: { normal: [0, 0, -1], point: [1, 0, 0] }, seam: 'flat', standsMm3: 0, line: { offMm: 0, farMm: 0, beforeMm: null }, why: 'natural', supportSavedMm3: 0, changesSaved: 0, gainMm3: 0, rgb: [0, 0, 0], suggested: 'peg', on: true, connector: 'auto' };
  const plan = (more: object = {}): PlanState => ({ part: '0', items: [{ ...item, name: 'Head' }, { ...item, ...more }], shown: {}, edit: null, straight: false, smoothed: 0, after: null, most: 8, plate: {}, pegs: true } as never);
  const now = () => useModel.getState();
  let flat: boolean, line: Vec3[] | undefined;
  const open = async (p: PlanState) => {
    vi.stubGlobal('window', globalThis);
    [gate, bad, seams, flat] = [null, false, 0, true];
    newWorker();
    workerForTest({
      planDots: async (_: string, of: { edge?: { loop: Vec3[] } }) => { line = of.edge?.loop; return { dots: [[1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0]], offMm: 0 }; },
      seamDot: async (_: string, [x]: Vec3): Promise<Vec3> => [x, 0, 0],
      seam: async (_: string, points: Vec3[], closed: boolean) => ({ line: Float32Array.from(points.flat()), closed, flat, plane: { normal: UP, point: points[0]! }, unevenMm: 0, lengthMm: 1 }),
    } as never);
    useModel.setState({ plan: p, dots: null, dotEdit: null });
    await editPlanLine(1);
    await tick();
  };
  afterEach(() => { stopDots(); useModel.setState({ plan: null }); vi.unstubAllGlobals(); });

  it('puts dots on it while the plan waits, and leaves the cut as it was when nothing is changed', async () => {
    const p = plan();
    await open(p);
    expect([xs(), now().dots?.closed, now().plan, past()]).toEqual([[1, 2, 3, 4], true, null, 0]);
    await keepPlanLine();
    expect(now().dots).toBeNull();
    expect(now().plan).toBe(p);
    // Changed, and given up.
    await editPlanLine(1);
    dragTo(0, 9, true);
    await dotsDone();
    stopDots();
    expect(now().plan).toBe(p);
  });

  it('opens also when the plan is drawn anew or its row lights up while the dots are on their way, not when a part of it is changed', async () => {
    const shown = { rows: 1 } as never, meanwhile = async (change: (p: PlanState) => PlanState) => {
      stopDots();
      await open(plan());
      stopDots();
      const opening = editPlanLine(1);
      useModel.setState((s) => ({ plan: change(s.plan!) }));
      await opening;
      await tick();
    };
    await meanwhile((p) => ({ ...p, shown, lit: shown }));
    expect([xs(), now().plan, now().finding]).toEqual([[1, 2, 3, 4], null, null]);
    stopDots();
    expect([now().plan?.shown, now().plan && 'lit' in now().plan!]).toEqual([shown, false]);
    await meanwhile((p) => ({ ...p, items: p.items.map((i) => ({ ...i })) }));
    expect([now().dots, now().plan?.items.length, now().finding]).toEqual([null, 2, null]);
  });

  it('keeps a changed line flat while it is flat, the part coming off to the same side, and its dots for the next time', async () => {
    const p = plan(), was = p.items[1]!;
    await open(p);
    dragTo(0, 9, true);
    await keepPlanLine();
    const [head, arm] = now().plan!.items;
    expect(head).toMatchObject({ name: 'Head', plane: item.plane, standsMm3: 0 });
    expect(arm).toMatchObject({ seam: 'flat', plane: { normal: [-0, -0, -1], point: [9, 0, 0] }, drawn: { groove: false } });
    // What was worked out for the plane before no longer holds.
    expect([arm!.edge, arm!.standsMm3, arm!.line]).toEqual([undefined, undefined, undefined]);
    await editPlanLine(1);
    expect(xs()).toEqual([9, 2, 3, 4]);
    stopDots();
    // It is one of the corrections: Undo takes it back, Redo does it again.
    expect(stepPlan('back')).toBe(true);
    expect(now().plan!.items[1]!.plane).toEqual(was.plane);
    expect(stepPlan('forth')).toBe(true);
    expect(now().plan!.items[1]!.plane).toEqual(arm!.plane);
  });

  it('follows a changed line that is not flat, and keeps the groove and the root of a cut along an edge', async () => {
    await open(plan());
    flat = false;
    dragTo(1, 9, true);
    await keepPlanLine();
    expect(now().plan!.items[1]).toMatchObject({ seam: 'edge', edge: { loop: [[1, 0, 0], [9, 0, 0], [3, 0, 0], [4, 0, 0]], way: [-0, -0, -1] } });
    const edge = { loop: [[1, 0, 0]], way: [0, 0, -1], offMm: 1, flat: item.plane, rim: true, foot: [[5, 5, 5]] };
    await open(plan({ seam: 'edge', edge }));
    dragTo(1, 9, true);
    await keepPlanLine();
    // Also when it happens to lie flat: the cut goes on along the edge.
    expect(now().plan!.items[1]).toMatchObject({ seam: 'edge', edge: { rim: true, foot: edge.foot, way: edge.way, loop: [[1, 0, 0], [9, 0, 0], [3, 0, 0], [4, 0, 0]] } });
    // A seam that was changed is the one the user drew: there is no choice of two any more.
    await open(plan({ seam: 'edge', edge, shellSeam: 'rim', widest: { loop: [[7, 7, 7]], way: [0, 0, -1], offMm: 1, object: 'shell on the rim', marksMm2: [264, 88], bodyColours: [3, 4] } }));
    expect(line).toEqual([[7, 7, 7]]);
    dragTo(1, 9, true);
    await keepPlanLine();
    expect(now().plan!.items[1]!.edge!.loop).toHaveLength(4);
    expect([now().plan!.items[1]!.widest, now().plan!.items[1]!.shellSeam]).toEqual([undefined, undefined]);
    // The dots lay on the seam that was chosen, the rim, so what comes off stays coloured as with that.
    expect(now().plan!.items[1]!.object).toBe('shell on the rim');
  });
});
