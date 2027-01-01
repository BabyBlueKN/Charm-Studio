/**
 * AI assist on the parts once they are cut (docs/design/AI_ASSIST.md, hand over 2). The same steps as on the plan: the plan is opened again, the steps are
 * carried out on it, and only the parts they touch are cut again, as with "Go over the parts". The check before printing measures before and after; worse,
 * and the parts from before come back. Each round that held is one step of Undo.
 */
import { create } from 'zustand';
import { assistDefaults as D, splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import { ASSIST_LIMITS } from '../ai/assistContract';
import { useHelper } from '../ai/pairing';
import { begin, bodyOf, carryOut, Ended, factsOf, isStopped, makeAgain, measure, picture, planNow, question, raysOf, readStep, ready, seenAt, SIDES, useAssist, wait, wordsOf, worse, type Change, type Doing, type Origin, type Scene, type Shot } from './assist';
import { faultWords } from './beforePrint';
import { cutPlanOf, dropPlan, partNamed, partsOf, quiet, recutPlan, reopenPlan, showFault, stepOver, tickPlan, toRecut, triedNow, tryParts, useModel, viewOfModel, type ModelPart, type PlanCut, type PlanItem } from './model';
import type { PartsFault } from './worker';

/* ------------------------------------------------------------------ measuring */

export interface CutFault { kind: PartsFault['kind'] | 'not-cut'; /** The part of the plan; null: the body. */ id: string | null; words: string; at?: { part: string; at: Vec3; way: Vec3; radiusMm: number } }
/** These keep the parts from going together at all. */
const SERIOUS: readonly CutFault['kind'][] = ['overlap', 'stuck', 'not-cut'];
/** Why the parts are worse than before, in words; null when they are not. */
export function worseCut(now: readonly CutFault[], was: readonly CutFault[]): string | null {
  const serious = (l: readonly CutFault[]): CutFault[] => l.filter((f) => SERIOUS.includes(f.kind));
  const fresh = (a: readonly CutFault[], b: readonly CutFault[]): string => { const had = new Set(b.map((f) => `${f.kind} ${f.id}`)); return (a.find((f) => !had.has(`${f.kind} ${f.id}`)) ?? a.at(-1)!).words; };
  if (serious(now).length > serious(was).length) return fresh(serious(now), serious(was));
  return serious(now).length === serious(was).length && now.length > was.length ? fresh(now, was) : null;
}
/** Which part of the plan each cut part is: what came off for it, not what was cut off again from that. */
export function partIds(cut: Pick<PlanCut, 'steps'>, parts: readonly ModelPart[]): Map<string, string> {
  return new Map(cut.steps.flatMap((s) => partsOf(cut.steps, s, parts).map((p) => [p.key, s.id] as const)));
}
/** The middle of a marked place, and how far it reaches. */
function placeOf({ place: { positions: p }, on, look }: PartsFault): NonNullable<CutFault['at']> | null {
  if (p.length < 3) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k]!, p[i]!); hi[k] = Math.max(hi[k]!, p[i]!); }
  return { part: on, at: lo.map((v, k) => (v + hi[k]!) / 2) as Vec3, way: look, radiusMm: Math.hypot(...lo.map((v, k) => hi[k]! - v)) / 2 };
}
const mmWords = (mm: number, decimals = 1): string => `${mm.toFixed(decimals)} mm`;
/** Checks the parts as the button does. What is only good to know is no fault. */
async function measureCut(): Promise<CutFault[]> {
  await quiet();
  if (isStopped()) throw new Ended('You stopped it.');
  await tryParts();
  const s = useModel.getState(), cut = cutPlanOf(s), tried = triedNow(s);
  if (isStopped()) throw new Ended('You stopped it.');
  if (!cut || !tried) throw new Ended(s.problem ?? 'The parts could not be checked.');
  const ids = partIds(cut, s.now.parts), name = (key: string): string => { const p = s.now.parts.find((q) => q.key === key); return p ? partNamed(s, p) : 'A part'; };
  const found = tried.faults.filter((f) => !f.flake && f.kind !== 'long-seam').map((f): CutFault => {
    const w = faultWords(f, name, mmWords, splitterDefaults.project.nozzleMm), at = placeOf(f);
    return { kind: f.kind, id: ids.get(f.part) ?? null, words: `${w.tag}, ${w.title}: ${w.what}`, ...(at && { at }) };
  });
  // The marks are for somebody who asked for the check.
  showFault(null);
  return [...(cut.open ?? []).filter((o) => o.why === 'failed').map((o): CutFault => ({ kind: 'not-cut', id: o.id, words: `“${o.name}” could not be cut off.${o.text ? ` ${o.text}` : ''}` })), ...found];
}

/* ------------------------------------------------------------------ pictures */

/** Put together from all sides and below, apart with the hidden faces, then close ups: what the check found, and the seams after that. */
function cutShots(faults: readonly CutFault[]): Shot[] {
  const view = viewOfModel.view!, { links, now } = useModel.getState(), side = (title: string, way: Vec3, apart: number): Shot => { const sight = { way, apart }; return { title, sight: { ...sight, box: view.around(sight) } }; };
  const whole = SIDES.filter(([t]) => t !== 'TOP').map(([t, way]) => side(`${t}, together`, way, 0)), apart = SIDES.filter(([t]) => ['FRONT', 'BACK', 'BOTTOM'].includes(t)).map(([t, way]) => side(`${t}, apart`, way, 1));
  const close = (title: string, part: string, at: Vec3, way: Vec3, mm: number): Shot[] => { const sight = { way, apart: 0 }, box = view.placeIn(sight, part, at, mm); return box ? [{ title, sight: { ...sight, box } }] : []; };
  const middle = now.parts.reduce((a, p) => a.map((v, k) => v + (p.min[k]! + p.max[k]!) / 2 / now.parts.length) as Vec3, [0, 0, 0] as Vec3);
  return [...whole, ...apart, ...faults.flatMap((f) => (f.at ? close('CLOSE UP of a fault, together', f.at.part, f.at.at, f.at.way, Math.max(4, 3 * f.at.radiusMm)) : [])),
    ...links.flatMap(({ between: [a, b], at }) => {
      const small = [a, b].flatMap((k) => now.parts.filter((p) => p.key === k)).sort((x, y) => x.volumeMm3 - y.volumeMm3)[0];
      if (!small) return [];
      const out = small.min.map((v, k) => (v + small.max[k]!) / 2 - middle[k]!) as Vec3, l = Math.hypot(...out);
      return close('CLOSE UP of a seam, together', small.key, at, l > 1e-6 ? out.map((v) => v / l) as Vec3 : [0, -1, 0], Math.max(4, 0.7 * Math.hypot(...small.min.map((v, k) => small.max[k]! - v)) / 2));
    })].slice(0, ASSIST_LIMITS.pictures);
}
const ofParts = (items: readonly PlanItem[], ids: ReadonlyMap<string, string>): Scene => {
  const { byPart, now } = useModel.getState();
  return { right: 'each part in its tint', single: byPart && now.parts.length > 1, numbers: (rays) => Promise.resolve(rays.map((r) => { const id = ids.get(r.id), k = id === undefined ? -1 : items.findIndex((i) => i.id === id); return k < 0 ? null : k; })) };
};

/* ------------------------------------------------------------------ the run */

export interface CutReport {
  agent: string; changes: Change[]; takenBack: string[]; left: string[]; faults: [number, number]; rounds: number; seconds: number; used: { read: number; written: number } | null; cut?: string;
  /** The plan as it was cut first, the parts as the last round left them, and the steps of Undo that lie between, one for each round. */
  base: PlanItem[]; end: readonly ModelPart[]; steps: readonly Shown[];
}
export const useAssistCut = create<{ report: CutReport | null; why: string | null }>(() => ({ report: null, why: null }));
type Shown = ReturnType<typeof useModel.getState>['past'][number];
const parts = (): readonly ModelPart[] => useModel.getState().now.parts, steps = (): readonly Shown[] => useModel.getState().past;
/** Corrections made under "Go over the parts" that are not cut yet. They belong to the person: nothing here may use them up or drop them. */
const waiting = (): boolean => !!cutPlanOf(useModel.getState())?.draft;
const WAITING = 'Your corrections still wait under “Go over the parts”. Cut them or drop them first.';
/** These are the last steps there are: a lock, paint or a place chosen since is a step as well, and is not taken back for one of these. */
const onTop = (of: readonly Shown[]): boolean => { const all = steps(), from = all.length - of.length; return from >= 0 && of.every((s, k) => all[from + k] === s); };
/** What it says is of the parts there are now. */
export const cutReportNow = (r: CutReport | null, now: readonly ModelPart[]): CutReport | null => (r && r.end === now ? r : null);
/** The cut parts as they were, without corrections that wait. */
const leavePlan = (): void => { if (planNow()?.cut) dropPlan(); };
/** Cuts what the open plan changed. Why that did not work, or null; then the parts are as before and nothing waits. */
async function cutAnew(): Promise<string | null> {
  useModel.setState({ problem: null });
  await recutPlan();
  const { problem } = useModel.getState();
  // Something else was going on, so it did not begin.
  if (!problem && planNow()) { leavePlan(); return 'It could not be cut again just now.'; }
  if (!problem) return null;
  useModel.setState({ problem: null });
  if (planNow() === null && cutPlanOf(useModel.getState())?.draft && reopenPlan()) leavePlan();
  return problem;
}
/** After the cut of Split it for me: when the box is ticked. */
export const assistCutIfOn = async (): Promise<void> => { if (useAssist.getState().on) await assistCut(); };
export async function assistCut(): Promise<void> {
  const { setState: set, getState: get } = useAssist;
  if (get().running || !cutPlanOf(useModel.getState())) return;
  begin();
  const since = Date.now(), until = since + D.cut.minutes * 60_000;
  useAssistCut.setState({ report: null, why: null });
  set({ running: { round: 1, doing: 'Checking the sign-in…', since, after: true } });
  const say = (doing: string, round = get().running!.round): void => set((s) => ({ running: s.running && { ...s.running, doing, round } }));
  const changes: Change[] = [], takenBack: string[] = [], joined = new Map<string, string>(), spent = { read: 0, written: 0 }, mine: Shown[] = [];
  let base: PlanItem[] | null = null, body: number[] | null = null, first: CutFault[] | null = null, now: CutFault[] = [], expected = parts(), rounds = 0, opened = false, left: string[] = [], agent = '', cut: string | undefined;
  /** It ends between two rounds or two steps, so that the parts are never half changed. `open`: the plan is open, and the parts wait. */
  const going = (open = false): void => {
    if (isStopped()) throw new Ended('You stopped it.');
    if (open ? !planNow()?.cut : parts() !== expected || !!planNow()) throw new Ended('The parts were changed meanwhile, so it stopped.');
    if (Date.now() > until) throw new Ended(`The ${D.cut.minutes} minutes were over.`);
  };
  /** Only a plan this opened is closed again: one that the person opened has their corrections in it. */
  const open = async (): Promise<void> => {
    if (waiting()) throw new Ended(WAITING);
    if (!reopenPlan()) throw new Ended('The plan could not be opened again.');
    opened = true;
    await quiet();
  }, close = (): void => { if (opened) leavePlan(); opened = false; };
  try {
    const no = waiting() ? WAITING : await ready();
    if (no) return useAssistCut.setState({ why: no });
    agent = useHelper.getState().agent;
    say('Checking the cut parts…');
    first = now = await measureCut();
    for (let round = 1; round <= D.cut.rounds; round++) {
      going();
      const made = cutPlanOf(useModel.getState());
      if (!made) throw new Ended('The parts were changed meanwhile, so it stopped.');
      say('Taking pictures…', round);
      await wait(80); // the view draws what changed first
      const { items } = made.plan, list = cutShots(now), scene = ofParts(items, partIds(made, parts())), images: string[] = [];
      for (const [k, s] of list.entries()) { going(); images.push(await picture(s, k + 1, scene)); }
      // While the parts are shown: opened again, the plan shows the whole model.
      say('Measuring the plan…');
      await open();
      going(true);
      const plan = planNow()!;
      base ??= plan.items;
      body ??= await bodyOf(plan);
      const origin: Origin = { items: base, joined, body };
      let was = await measure(plan, origin);
      const facts = factsOf(plan, was, { round, kept: changes.map((c) => c.words), takenBack }, now);
      close();
      expected = parts();
      say(`${agent} is looking at the parts…`);
      const reply = await question(agent, facts, images, going, true);
      rounds = round;
      left = reply.left;
      if (reply.used) { spent.read += reply.used.read; spent.written += reply.used.written; }
      if (!reply.steps.length) break;
      // Opened again, the plan has no steps behind it and the whole model for parts.
      const rays = raysOf(reply.steps, list), shown = expected;
      await open();
      const again = planNow()!, ids = again.items.map((i) => i.id), seen = await seenAt(again, rays), held: Change[] = [], before = new Map(joined);
      for (const [k, s] of reply.steps.entries()) {
        going(true);
        say(`Trying step ${k + 1} of ${reply.steps.length}…`);
        const old = planNow()!.items, did: Doing | string = readStep(s, again.items, ids, rays[k]!, seen[k] ?? null);
        if (typeof did === 'string') { takenBack.push(`${s.step}: ${did}`); continue; }
        const words = wordsOf(did, old), missed = await carryOut(did, (m) => { if (did.step === 'add') did.made = m; }), then = planNow();
        if (!then) throw new Ended('The plan was closed.');
        if (missed && then.items === old) { takenBack.push(`${words} Not done: ${missed}`); continue; }
        if (did.step === 'join' && did.to !== null) joined.set(did.id, did.to);
        if (did.step !== 'rename' && did.step !== 'connector') {
          const after = await measure(then, origin), bad = missed ?? worse(after, was);
          if (bad) {
            joined.delete('id' in did ? did.id : '');
            tickPlan(old);
            await quiet();
            takenBack.push(`${words} Taken back: ${bad}`);
            continue;
          }
          was = after;
        }
        held.push({ id: changes.length + held.length + 1, words, why: s.why, before: old, did });
      }
      going(true);
      if (!held.length) { close(); break; }
      const count = await toRecut();
      say(count?.again ? `Cutting ${count.again} of ${count.of} parts again…` : 'Giving the parts their names…');
      const bad = await cutAnew();
      opened = false;
      const back = (why: string): void => { joined.clear(); for (const [a, b] of before) joined.set(a, b); takenBack.push(...held.map((h) => `${h.words} Taken back: ${why}`)); };
      if (bad) { expected = parts(); back(bad); if (isStopped()) throw new Ended('You stopped it.'); break; }
      const cutNew = parts() !== shown;
      expected = parts();
      if (cutNew) {
        const step = steps().at(-1)!;
        say('Checking the cut parts…');
        let after: CutFault[] | null = null, worseNow: string | null;
        // Not checked to the end, it is not known to be better: then it does not stay.
        try { after = await measureCut(); worseNow = worseCut(after, now); } catch (e) { worseNow = e instanceof Ended ? e.message : 'The parts could not be checked.'; }
        if (worseNow !== null || !after) {
          if (parts() !== expected || !onTop([step])) {
            // The person did something meanwhile, and Undo would take that back: it stays, and the list can still undo it.
            mine.push(step);
            changes.push(...held);
            now = after ?? now;
            throw new Ended(`The last changes were not taken back, as you changed something meanwhile. ${worseNow ?? ''}`.trim());
          }
          await stepOver('past');
          await quiet();
          expected = parts();
          back(worseNow ?? 'The parts could not be checked.');
          if (!after) throw new Ended(worseNow ?? 'The parts could not be checked.');
          continue;
        }
        now = after;
        mine.push(step);
      }
      changes.push(...held);
    }
  } catch (e) {
    cut = e instanceof Ended ? e.message : 'Something went wrong, so it stopped.';
    if (!(e instanceof Ended)) console.warn('AI assist:', e);
    close();
  } finally {
    // What it says is of the parts it left. Changed by hand meanwhile, they are others: then only why it ended is told, and nothing of it can be undone line by line.
    const same = parts() === expected;
    if (first && (rounds || cut) && !planNow()) useAssistCut.setState({ report: { agent, changes, takenBack, left, faults: [first.length, now.length], rounds, seconds: Math.round((Date.now() - since) / 1000), used: spent.read + spent.written ? spent : null, base: base ?? [], end: expected, steps: mine, ...(cut && { cut }) } });
    if (cut && (!first || !same || planNow())) useAssistCut.setState({ why: cut });
    set({ running: null });
  }
}

/* ------------------------------------------------------------------ taking back */

/** All of it taken back (no `id`), or one change: the parts go back to the first cut, and the other changes are made and cut again. */
export async function undoCutAssist(id?: number): Promise<void> {
  const r = cutReportNow(useAssistCut.getState().report, parts()), gone = r?.changes.find((c) => c.id === id);
  if (!r?.changes.length || useAssist.getState().running || (id !== undefined && !gone) || planNow() || useModel.getState().busy) return;
  const at = gone ? r.changes.indexOf(gone) : 0, stay = gone ? r.changes.filter((c) => c !== gone) : [];
  if (waiting()) return void useModel.setState({ problem: WAITING });
  let opened = false;
  begin();
  useAssist.setState({ running: { round: 0, doing: 'Taking it back…', since: Date.now(), after: true } });
  try {
    // With something else done since, that stays: the plan is put back and cut once more on top of it.
    const over = onTop(r.steps) ? r.steps.length : 0;
    for (let n = 0; n < over; n++) { await stepOver('past'); await quiet(); }
    let kept: Change[] = [], lost: string[] = [];
    const was = parts(), before = steps().length;
    if (!reopenPlan()) return;
    opened = true;
    await quiet();
    // Names are not steps of Undo: they come back with the plan.
    tickPlan(r.base);
    await quiet();
    if (gone) {
      kept = (await makeAgain(stay.slice(0, at), gone.did)).kept;
      const more = await makeAgain(stay.slice(at), gone.did);
      kept.push(...more.kept);
      lost = more.lost;
    }
    const bad = await cutAnew();
    opened = false;
    if (bad) {
      // All is as it was before, and why is said.
      for (let n = 0; n < over; n++) { await stepOver('future'); await quiet(); }
      useAssistCut.setState({ report: { ...r, end: parts(), steps: over ? steps().slice(-over) : r.steps } });
      return void useModel.setState({ problem: `This could not be undone: ${bad}` });
    }
    const last = parts() !== was && steps().length > before ? [steps().at(-1)!] : [];
    useAssistCut.setState({ report: { ...r, changes: kept, steps: last, end: parts(), takenBack: [...r.takenBack, ...lost.map((w) => `${w} Went along with the one you took back.`)] } });
  } finally { if (opened) leavePlan(); useAssist.setState({ running: null }); }
}
