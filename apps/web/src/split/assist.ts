/**
 * AI assist on the plan of Split it for me (docs/design/AI_ASSIST.md). The page leads: it sends labeled pictures and the list, takes back steps of a fixed
 * list, carries them out with the same functions as the buttons, measures after each, and takes back what made the plan worse. The plan as the program
 * made it is always one Undo away.
 */
import { create } from 'zustand';
import { assistDefaults as D, splitterDefaults } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import type { Sight } from '@charm-studio/render';
import { ASSIST_LIMITS, ASSIST_PATH, parseAssist, type AssistReply, type AssistStep } from '../ai/assistContract';
import { connect, post, useHelper } from '../ai/pairing';
import { hardIn } from './hardParts';
import { askModel, fixPlan, flatCut, planJoin, quiet, setPlanItem, shownObjects, stopSplitting, stopStep, tickPlan, useModel, viewOfModel, type PlanItem, type PlanState } from './model';
import type { PlanLook } from './planFixJob';
import { quickShown } from './quick';
import { partName } from './walk';

/* ------------------------------------------------------------------ measuring */

/** A patch and the part it belongs to; null: the body. */
export interface Bit { from: string | null; to: string | null; triangle: number; loose: boolean }
export type FaultKind = 'patch' | 'loose' | 'thin' | 'catches' | 'lost';
/** `id`: the part it is told at, null for the body. */
export interface Fault { kind: FaultKind; id: string | null; words: string; /** Of a patch: where it belongs, and a triangle of it. */ give?: Bit; at?: { at: Vec3; way: Vec3; radiusMm: number } }
export interface Measured { faults: Fault[]; /** Edge across plain skin, all of it and by part. */ plainMm: number; plain: ReadonlyMap<string, number>; areaMm2: ReadonlyMap<string, number> }
/** What the program planned, which part each was joined with since, and the color of the body: one that was worth it and is gone without going to its own color is a loss. */
export interface Origin { items: readonly PlanItem[]; joined: ReadonlyMap<string, string>; body?: readonly number[] | null }

const near = (a: readonly number[], b: readonly number[]): boolean => Math.hypot(...a.map((v, k) => v - b[k]!)) <= D.sameColour;
/** Parts that were worth it and are not cut any more, but for those that went to a part of the same color. */
export function lostOf(items: readonly PlanItem[], { items: was, joined, body }: Origin): PlanItem[] {
  const on = new Set(items.filter((i) => i.on && i.object).map((i) => i.id)), by = new Map([...was, ...items].map((i) => [i.id, i]));
  return was.filter((i) => {
    if (!i.on || !i.chosen || on.has(i.id)) return false;
    let to = joined.get(i.id);
    for (let n = 0; to !== undefined && !on.has(to) && n < joined.size; n++) to = joined.get(to);
    const at = to === undefined ? undefined : by.get(to);
    // Left on a body of its color nothing is lost, unless it was cut off to save support.
    if (to === undefined) return !(body && i.why === 'colours' && near(i.rgb, body));
    return !(at && on.has(at.id) && near(i.rgb, at.rgb));
  });
}
export function faultsOf(items: readonly PlanItem[], look: PlanLook, catches: readonly (number | null)[], seams: readonly number[], origin: Origin): Measured {
  const size = (v: number): string => `${v < 10 ? v.toFixed(1) : Math.round(v)} mm²`, whose = (k: number): string => (k < 0 ? 'the body' : `“${partName(items[k])}”`);
  const faults: Fault[] = look.strays.map((s) => ({
    kind: s.loose ? 'loose' : 'patch', id: s.from < 0 ? null : items[s.from]!.id, give: { from: s.from < 0 ? null : items[s.from]!.id, to: s.to < 0 ? null : items[s.to]!.id, triangle: s.triangle, loose: s.loose }, at: { at: s.at, way: s.way, radiusMm: s.radiusMm },
    words: `${s.loose ? 'A loose bit' : 'A patch'} of ${size(s.mm2)} on ${whose(s.from)} seems to belong to ${whose(s.to)}.`,
  }));
  look.parts.forEach((p, k) => { if (p?.thin && items[k]!.on) faults.push({ kind: 'thin', id: items[k]!.id, words: `${whose(k)} is very thin everywhere and may break.`, at: p }); });
  const of = new Map(items.flatMap((i, k) => (catches[k] === null || catches[k] === undefined ? [] : [[i.object, catches[k]!] as const])));
  for (const i of hardIn(items.filter((h) => h.on), of)) faults.push({ kind: 'catches', id: i.id, words: `“${partName(i)}” would catch when it comes off.`, ...(look.parts[items.indexOf(i)] && { at: look.parts[items.indexOf(i)]! }) });
  for (const i of lostOf(items, origin)) faults.push({ kind: 'lost', id: i.id, words: `“${partName(i)}” was worth cutting off and is not cut any more.` });
  return { faults, plainMm: seams[items.length] ?? 0, plain: new Map(items.map((i, k) => [i.id, seams[k] ?? 0])), areaMm2: new Map(items.flatMap((i, k) => (look.parts[k] ? [[i.id, look.parts[k]!.mm2] as const] : []))) };
}
/** Why a plan is worse than the one before, in words; null when it is not. */
export function worse(now: Measured, was: Measured): string | null {
  // A part worth cutting is only given up for a fault that cutting it cannot be rid of: a patch beside it is no reason.
  const given = now.faults.find((f) => f.kind === 'lost' && !was.faults.some((o) => o.id === f.id && (o.kind === 'lost' || o.kind === 'thin' || o.kind === 'catches')));
  if (given) return given.words;
  if (now.faults.length > was.faults.length) {
    const had = new Set(was.faults.map((f) => `${f.kind} ${f.id}`)), fresh = now.faults.find((f) => !had.has(`${f.kind} ${f.id}`)) ?? now.faults.at(-1)!;
    return fresh.words;
  }
  const more = now.plainMm - was.plainMm;
  return now.faults.length === was.faults.length && more > Math.max(D.seam.slackMm, D.seam.slackShare * was.plainMm) ? `${Math.round(more)} mm more seam would run across plain skin.` : null;
}

/* ------------------------------------------------------------------ what is on the screen */

export interface Change { id: number; words: string; why: string; /** The parts before it. */ before: PlanItem[]; did: Doing }
export interface Report { of: string; agent: string; base: PlanItem[]; /** The parts as the last step left them: changed since by hand, the lines are only to read. */ end: PlanItem[]; changes: Change[]; takenBack: string[]; left: string[]; faults: [number, number]; rounds: number; seconds: number; used: { read: number; written: number } | null; /** Why it ended before it was done. */ cut?: string }
interface Running { round: number; doing: string; since: number; stopping?: true; /** Of the cut parts (`assistCut.ts`). */ after?: true }
const KEY = 'charm.split.assist', CASES = 'charm.split.assist.cases';
const store = (() => { try { return globalThis.localStorage; } catch { return null; } })();
export const useAssist = create<{ on: boolean; running: Running | null; report: Report | null; /** Why it did not start. */ why: string | null }>(() => ({ on: store?.getItem(KEY) === '1', running: null, report: null, why: null }));
const { getState: get, setState: set } = useAssist;
export const NOT_HERE = 'AI assist only works in the Charm Studio window on the computer itself.';
export const SIGN_IN = 'Neither Claude nor Codex is signed in on this computer. Sign in to Claude Code or Codex once, then choose “Check again”.';
/** Why it cannot run now, or null. */
export const whyNot = (h: { available: boolean; chat: boolean; paired: boolean; agents: readonly string[]; checking: boolean }): string | null => (h.checking ? null : !h.available || !h.chat || !h.paired ? NOT_HERE : h.agents.length ? null : SIGN_IN);
export function setAssist(on: boolean): void {
  try { if (on) store?.setItem(KEY, '1'); else store?.removeItem(KEY); } catch { /* not kept: as it is for now */ }
  set({ on, why: null });
  if (on && !useHelper.getState().paired) void connect();
}

/* ------------------------------------------------------------------ steps */

/** A step with what its numbers and points stand for, so that it can be done again later. `seen`: the part at the point, null for the body. */
export type Doing =
  | { step: 'join'; id: string; to: string | null } | { step: 'leave_out' | 'take'; id: string } | { step: 'line'; id: string; mm: number }
  | { step: 'add'; triangle: number; name: string; /** The `id` it got. */ made?: string } | { step: 'give'; from: Vec3; way: Vec3; to: string | null; seen: string | null }
  /** What the app does itself before it asks. */
  | { step: 'patches'; bits: Bit[] }
  | { step: 'rename'; id: string; name: string } | { step: 'connector'; id: string; connector: PlanItem['connector'] };
const quoted = (i: PlanItem | undefined): string => `“${partName(i)}”`;
const JOINS: Record<string, string> = { auto: 'an automatic connector', peg: 'a peg', pin: 'a round pin', taper: 'a taper', none: 'no connector' };
export function wordsOf(d: Doing, items: readonly PlanItem[]): string {
  const of = (id: string | null): string => (id === null ? 'the body' : quoted(items.find((i) => i.id === id)));
  switch (d.step) {
    case 'join': return d.to === null ? `${of(d.id)} stays on the body.` : `${of(d.id)} and ${of(d.to)} are one part.`;
    case 'leave_out': return `${of(d.id)} is not cut off.`;
    case 'take': return `${of(d.id)} is cut off too.`;
    case 'line': return `The edge of ${of(d.id)} moved ${d.mm > 0 ? 'out' : 'in'} by ${Math.abs(d.mm)} mm.`;
    case 'add': return `“${d.name}” is a part of its own.`;
    case 'give': return `A piece of ${of(d.seen)} went to ${of(d.to)}.`;
    case 'patches': return `${d.bits.length === 1 ? 'A small patch' : `${d.bits.length} small patches`} went to the ${d.bits.length === 1 ? 'part it belongs to' : 'parts they belong to'}.`;
    case 'rename': return `${of(d.id)} is now called “${d.name}”.`;
    case 'connector': return `${of(d.id)} gets ${JOINS[d.connector] ?? d.connector}.`;
  }
}
/** What the numbers of an answer stand for. A string: why it cannot be done. */
export function readStep(s: AssistStep, items: readonly PlanItem[], ids: readonly string[], ray: { from: Vec3; way: Vec3 } | null, seen: { triangle: number; part: number } | null): Doing | string {
  const idAt = (n: number | undefined): string | undefined => ids[n! - 1], id = idAt(s.part), to = s.to === 0 ? null : idAt(s.to);
  if (s.part !== undefined && id === undefined) return `There is no part ${s.part}.`;
  if (s.to !== undefined && to === undefined) return `There is no part ${s.to}.`;
  switch (s.step) {
    case 'join': return id === to ? 'A part cannot be joined with itself.' : { step: 'join', id: id!, to: to! };
    case 'leave_out': case 'take': return { step: s.step, id: id! };
    case 'line': return s.mm === 0 ? 'The edge was not to move.' : { step: 'line', id: id!, mm: s.mm! };
    case 'rename': return { step: 'rename', id: id!, name: s.name! };
    case 'connector': return { step: 'connector', id: id!, connector: s.connector! };
    default:
      if (!ray || !seen) return 'The point shows nothing of the model.';
      if (s.step === 'add') return { step: 'add', triangle: seen.triangle, name: s.name! };
      { const at = seen.part < 0 ? null : items[seen.part]!.id; return at === to ? 'The place is in that part already.' : { step: 'give', ...ray, to: to!, seen: at }; }
  }
}
export const planNow = (): PlanState | null => useModel.getState().plan;
/** Carries a step out on the plan. Returns why it did not work, or null; `into` is where an added part is told. */
export async function carryOut(d: Doing, into: (made: string) => void = () => undefined): Promise<string | null> {
  const plan = planNow();
  if (!plan) return 'The plan was closed.';
  const before = plan.items, at = (id: string | null): number => (id === null ? -1 : plan.items.findIndex((i) => i.id === id)), missing = 'The part is not there any more.';
  useModel.setState({ problem: null });
  const failed = (): string | null => { const { problem, plan: now } = useModel.getState(); if (problem) useModel.setState({ problem: null }); return problem ?? (now?.items === before ? 'Nothing changed.' : null); };
  switch (d.step) {
    case 'rename': case 'connector': case 'leave_out': case 'take': {
      const k = at(d.id);
      if (k < 0) return missing;
      if (d.step === 'rename' && before[k]!.name === d.name) return 'Nothing changed.';
      setPlanItem(k, d.step === 'rename' ? { name: d.name } : d.step === 'connector' ? { connector: d.connector } : { on: d.step === 'take' });
      break;
    }
    case 'join': {
      const k = at(d.id), to = at(d.to);
      if (k < 0 || (d.to !== null && to < 0)) return missing;
      if (d.to === null) setPlanItem(k, { on: false });
      else if (!before[k]!.on || !before[to]!.on) return 'Only parts that are cut off can be joined.';
      else await fixPlan({ kind: 'join', part: k, to });
      break;
    }
    case 'line': { const k = at(d.id); if (k < 0) return missing; await fixPlan({ kind: 'edge', part: k, mm: d.mm }); break; }
    case 'give': {
      const k = at(d.to ?? d.seen);
      if (k < 0) return missing;
      await fixPlan({ kind: 'click', part: k, add: d.to !== null, at: { from: d.from, way: d.way } });
      break;
    }
    case 'patches': {
      // One that cannot be moved stays; the others go all the same.
      for (const b of d.bits) {
        const from = at(b.from), to = at(b.to);
        if ((b.from === null || from >= 0) && (b.to === null || to >= 0)) await fixPlan({ kind: 'bit', from, to, triangle: b.triangle, loose: b.loose });
      }
      useModel.setState({ problem: null });
      break;
    }
    case 'add': {
      const object = await askModel((a) => a.pickObject(plan.part, { points: [{ triangle: d.triangle, out: false }], strokes: [] })), made = await fixPlan({ kind: 'own', object });
      if (made?.at === undefined) return failed() ?? 'This cannot be a part of its own.';
      setPlanItem(made.at, { name: d.name }, 'withCut');
      into(made.items[made.at]!.id);
    }
  }
  await quiet();
  return failed();
}

/* ------------------------------------------------------------------ pictures and list */

export const SIDES: [string, Vec3][] = [['FRONT', [0, -1, 0]], ['BACK', [0, 1, 0]], ['LEFT', [-1, 0, 0]], ['RIGHT', [1, 0, 0]], ['TOP', [0, -0.001, 1]], ['BOTTOM', [0, -0.001, -1]]];
/** The strip with the title over each picture, as a share of a half. */
const STRIP = 0.06;
export interface Shot { title: string; sight: Sight }
const imageOf = (url: string): Promise<HTMLImageElement> => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = () => fail(new Error('A picture could not be made.')); i.src = url; });
/** Where a point of a picture of ours is on the model, in either half. */
export function inHalf(x: number, y: number): { x: number; y: number } | null {
  const down = (y * (1 + STRIP) - STRIP);
  return down < 0 ? null : { x: x < 0.5 ? 2 * x : Math.min(1, 2 * x - 1), y: Math.min(1, down) };
}
/** The cell of each part's area farthest from its edge, for its number: never on another part. `cells`: the part in each of n x n, null for nothing. */
export function labelPlaces(cells: readonly (number | null)[], n: number): Map<number, number> {
  const out = new Map<number, { at: number; far: number; off: number }>(), sums = new Map<number, [number, number, number]>();
  cells.forEach((p, c) => { if (p !== null && p >= 0) { const s = sums.get(p) ?? [0, 0, 0]; sums.set(p, [s[0] + (c % n), s[1] + Math.floor(c / n), s[2] + 1]); } });
  cells.forEach((p, c) => {
    if (p === null || p < 0) return;
    const x = c % n, y = Math.floor(c / n);
    let far = 0;
    for (let r = 1; r < n; r++) { if ([[r, 0], [-r, 0], [0, r], [0, -r]].some(([i, j]) => x + i! < 0 || y + j! < 0 || x + i! >= n || y + j! >= n || cells[(y + j!) * n + x + i!] !== p)) break; far = r; }
    // As far from the edge as another: the one nearer to the middle of what is seen of the part.
    const had = out.get(p), s = sums.get(p)!, off = Math.hypot(x - s[0] / s[2], y - s[1] / s[2]);
    if (!had || far > had.far || (far === had.far && off < had.off)) out.set(p, { at: c, far, off });
  });
  return new Map([...out].map(([p, { at }]) => [p, at]));
}
type Ray = { id: string; from: Vec3; way: Vec3 };
/** What a picture is of. `single`: how the parts are colored now, when they can have tints of their own; `numbers`: of what each ray meets, from 0. */
export interface Scene { right: string; single: boolean | null; numbers: (rays: Ray[]) => Promise<(number | null)[]> }
const ofPlan = (plan: PlanState): Scene => ({
  // The quick preview of a plan shows its pieces in tints or in their own colors, as the person chose.
  right: 'the plan', single: quickShown(useModel.getState())?.colours ?? null,
  numbers: async (rays) => (await askModel((a) => a.assistSeen(plan.part, shownObjects(plan), rays.map(({ from, way }) => ({ from, way }))))).map((s) => s?.part ?? null),
});
export async function picture(shot: Shot, number: number, { right, single, numbers }: Scene): Promise<string> {
  const view = viewOfModel.view!, px = D.picturePx, strip = Math.round(STRIP * px), n = D.labels;
  // Both are needed here, and it is put back.
  const colours = (tints: boolean, marks: boolean): string => { if (single !== null) view.setSingleColours(tints); return view.look(shot.sight, px, marks); };
  const urls = [colours(false, false), colours(true, true)] as const;
  if (single !== null) view.setSingleColours(single);
  const [own, tinted] = await Promise.all([imageOf(urls[0]), imageOf(urls[1])]);
  const rays = Array.from({ length: n * n }, (_, c) => view.pointIn(shot.sight, ((c % n) + 0.5) / n, (Math.floor(c / n) + 0.5) / n)), hits = rays.flatMap((r, c) => (r ? [{ c, r }] : []));
  const seen = await numbers(hits.map(({ r }) => r)), cells = new Array<number | null>(n * n).fill(null);
  hits.forEach(({ c }, k) => { cells[c] = seen[k] ?? null; });
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!;
  canvas.width = 2 * px; canvas.height = px + strip;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(own, 0, strip); g.drawImage(tinted, px, strip);
  g.fillStyle = '#111111'; g.textBaseline = 'middle'; g.font = `bold ${Math.round(0.6 * strip)}px sans-serif`;
  g.fillText(`Picture ${number}: ${shot.title}, own colors`, 10, strip / 2); g.fillText(`${shot.title}, ${right}`, px + 10, strip / 2);
  g.textAlign = 'center'; g.font = `bold ${Math.round(px / 28)}px sans-serif`; g.lineWidth = px / 140; g.strokeStyle = '#ffffff';
  for (const [part, c] of labelPlaces(cells, n)) {
    const x = px + (((c % n) + 0.5) / n) * px, y = strip + ((Math.floor(c / n) + 0.5) / n) * px;
    g.strokeText(String(part + 1), x, y); g.fillText(String(part + 1), x, y);
  }
  return canvas.toDataURL('image/jpeg', 0.8).replace(/^data:image\/jpeg;base64,/, '');
}
/** All six sides, then the places the program doubts. */
function shots(measured: Measured): Shot[] {
  const view = viewOfModel.view!, { part } = planNow()!, sides = SIDES.map(([title, way]): Shot => { const sight: Sight = { way, apart: 0 }; return { title, sight: { ...sight, box: view.around(sight) } }; });
  const close = measured.faults.filter((f) => f.at).slice(0, D.closeUps).flatMap((f): Shot[] => {
    const { at, way, radiusMm } = f.at!, sight: Sight = { way, apart: 0 }, here = view.placeIn(sight, part, at, Math.max(4, 3 * radiusMm));
    return here ? [{ title: 'CLOSE UP', sight: { ...sight, box: here } }] : [];
  });
  return [...sides, ...close].slice(0, ASSIST_LIMITS.pictures);
}
const hex = (rgb: readonly number[]): string => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
/** `cut`: what was measured on the cut parts, by the `id` of the part. */
export function factsOf(plan: PlanState, m: Measured, told: { round: number; kept: string[]; takenBack: string[] }, cut?: readonly { id: string | null; words: string }[]): string {
  const all = useModel.getState().pegs.all, numberOf = (id: string | null): number => (id === null ? 0 : plan.items.findIndex((i) => i.id === id) + 1);
  return JSON.stringify({
    parts: plan.items.map((i, k) => ({
      part: k + 1, name: i.name, taken: i.on && !!i.object, color: hex(i.rgb), ...(m.areaMm2.has(i.id) && { areaCm2: Number((m.areaMm2.get(i.id)! / 100).toFixed(2)) }), connector: planJoin(i, all), cut: flatCut(i) ? 'flat' : 'along its edge, tapered',
      ...((m.plain.get(i.id) ?? 0) >= D.seam.tellMm && { seamAcrossPlainSkinMm: Math.round(m.plain.get(i.id)!) }), worthIt: i.chosen, ...(i.locked && { locked: true }),
    })),
    faultsFoundByTheProgram: (cut ?? m.faults).map((f) => ({ part: numberOf(f.id), fault: f.words })), round: told.round, ...(told.round > 1 && { keptSoFar: told.kept, takenBack: told.takenBack }),
  });
}

/* ------------------------------------------------------------------ the run */

/** The rays of the points in an answer, as long as the pictures can be looked at again. A picture with the parts apart has no points of the model as it was. */
export const raysOf = (steps: readonly AssistStep[], list: readonly Shot[]): ({ from: Vec3; way: Vec3 } | null)[] => steps.map((s) => {
  const sight = list[(s.picture ?? 0) - 1]?.sight, at = s.x === undefined ? null : inHalf(s.x, s.y!), r = sight && !sight.apart && at ? viewOfModel.view!.pointIn(sight, at.x, at.y) : null;
  return r && { from: r.from, way: r.way };
});
export const seenAt = (plan: PlanState, rays: readonly ({ from: Vec3; way: Vec3 } | null)[]): Promise<({ triangle: number; part: number } | null)[]> => askModel((a) => a.assistSeen(plan.part, shownObjects(plan), rays.map((r) => r ?? { from: [0, 0, 1e6], way: [0, 0, 1] })));

export class Ended extends Error {}
/** The color most of the body has. */
export const bodyOf = (plan: PlanState): Promise<number[] | null> => askModel((a) => a.assistBody(plan.part, shownObjects(plan)));
export const measure = async (plan: PlanState, origin: Origin): Promise<Measured> => {
  const objects = shownObjects(plan), [look, hard, seams] = await Promise.all([askModel((a) => a.planLook(plan.part, objects)), askModel((a) => a.planHard(plan.part, objects)), askModel((a) => a.assistSeams(plan.part, objects))]);
  return faultsOf(plan.items, look, hard, seams, origin);
};
export const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
/** One question and its answer. `going`: throws when it is to end. */
export async function question(agent: string, facts: string, pictures: string[], going: () => void, after = false): Promise<AssistReply & { used: Report['used'] }> {
  const send = async (data: object): Promise<Record<string, unknown>> => {
    const r = await post(ASSIST_PATH, data), body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok) throw new Ended(typeof body['reason'] === 'string' ? body['reason'] : `${agent} could not be reached.`);
    return body;
  };
  const { job } = await send({ action: 'start', agent, facts, pictures, after });
  try {
    for (;;) {
      await wait(700);
      going();
      const r = await send({ action: 'status', job });
      if (r['state'] === 'error') throw new Ended(typeof r['reason'] === 'string' ? r['reason'] : `${agent} gave no answer.`);
      if (r['state'] !== 'done') continue;
      const reply = parseAssist({ steps: r['steps'], left: r['left'] }, D.lineMm), used = r['used'] as Report['used'];
      if (!reply) throw new Ended(`${agent} gave no answer that can be used.`);
      return { ...reply, used: used && Number.isFinite(used.read) && Number.isFinite(used.written) ? used : null };
    }
  } catch (e) {
    void post(ASSIST_PATH, { action: 'cancel', job }).catch(() => undefined);
    throw e;
  }
}
/** A finished run as numbers, for the planner to learn from: no names, no pictures. */
function keepCase(r: Report, was: Measured, now: Measured): void {
  const count = (m: Measured): Record<string, number> => m.faults.reduce<Record<string, number>>((a, f) => ({ ...a, [f.kind]: (a[f.kind] ?? 0) + 1 }), { plainMm: Math.round(m.plainMm) });
  const one = { day: new Date().toISOString().slice(0, 10), agent: r.agent, rounds: r.rounds, seconds: r.seconds, used: r.used, parts: [r.base, r.end].map((l) => l.filter((i) => i.on).length), before: count(was), after: count(now), takenBack: r.takenBack.length,
    steps: r.changes.map(({ did, before }) => { const i = 'id' in did ? before.find((b) => b.id === did.id) : undefined; return { step: did.step, ...(i && { kind: i.kind, rgb: i.rgb, areaMm2: Math.round(was.areaMm2.get(i.id) ?? 0), worthIt: i.chosen }), ...(did.step === 'line' && { mm: did.mm }) }; }) };
  try { store?.setItem(CASES, JSON.stringify([...(JSON.parse(store.getItem(CASES) ?? '[]') as unknown[]), one].slice(-D.cases))); } catch { /* not kept */ }
}
/** The steps made so far count as one for Undo. */
function asOneStep(back: PlanItem[][] | undefined, base: PlanItem[]): void {
  const plan = planNow();
  if (!plan) return;
  const { forth: _, back: _b, ...rest } = plan;
  // Nothing held: what was tried leaves no steps behind.
  if (plan.items === base) return useModel.setState({ plan: { ...rest, ...(back && { back }) } });
  useModel.setState({ plan: { ...rest, back: [...(back ?? []), base].slice(-splitterDefaults.planFix.undoMost) } });
}
let stopped = false;
export const isStopped = (): boolean => stopped;
export const begin = (): void => { stopped = false; };
/** Signs in when that was not done yet. Why it cannot run, or null. */
export async function ready(): Promise<string | null> {
  if (!useHelper.getState().paired || !useHelper.getState().agents.length) { await connect(); while (useHelper.getState().checking) await wait(100); }
  return whyNot(useHelper.getState()) ?? (viewOfModel.view ? null : 'This browser shows no 3D view, so there are no pictures to send.');
}
export function stopAssist(): void {
  const { running } = get();
  if (!running) return;
  stopped = true;
  if (running.after) { stopStep(); stopSplitting(); }
  set({ running: { ...running, stopping: true } });
}
/** After the program has planned: when the box is ticked. */
export const assistIfOn = async (): Promise<void> => { if (get().on && planNow()) await assistPlan(); };
export async function assistPlan(): Promise<void> {
  if (get().running || !planNow()) return;
  stopped = false;
  set({ report: null, why: null, running: { round: 1, doing: 'Checking the sign-in…', since: Date.now() } });
  const say = (doing: string, round = get().running!.round): void => set((s) => ({ running: s.running && { ...s.running, doing, round } }));
  const since = Date.now(), until = since + D.minutes * 60_000;
  let base: PlanItem[] | null = null, back: PlanItem[][] | undefined, expected: PlanItem[] | null = null, first: Measured | null = null, now: Measured | null = null, cut: string | undefined, rounds = 0, left: string[] = [], agent = '', part = '';
  const spent = { read: 0, written: 0 }, changes: Change[] = [], takenBack: string[] = [], joined = new Map<string, string>();
  // It ends between two things, so that the plan is never half changed.
  const going = (): void => {
    const plan = planNow();
    if (stopped) throw new Ended('You stopped it.');
    if (!plan) throw new Ended('The plan was closed.');
    if (expected && plan.items !== expected) throw new Ended('The plan was changed meanwhile, so it stopped.');
    if (Date.now() > until) throw new Ended(`The ${D.minutes} minutes were over.`);
  };
  /** Back to the parts before a step, also when it is to end now: first this, then `going`. Not when somebody changed them meanwhile, whose change it would take. */
  const takeBack = async (to: PlanItem[]): Promise<void> => {
    if (planNow()?.items === expected) {
      tickPlan(to);
      expected = planNow()!.items;
      await quiet();
    }
    going();
  };
  try {
    const no = await ready();
    if (no) return set({ why: no });
    agent = useHelper.getState().agent;
    await quiet();
    const start = planNow();
    if (!start || start.edit || start.walk || start.cut || useModel.getState().busy) return;
    ({ items: base, back, part } = start);
    expected = base;
    say('Measuring the plan…');
    const origin: Origin = { items: base, joined, body: await bodyOf(start) };
    first = now = await measure(start, origin);
    // What the app knows how to mend it mends itself, so that the assistant looks at what is left.
    const bits = first.faults.flatMap((f) => (f.give ? [f.give] : []));
    if (bits.length) {
      say('Putting small patches where they belong…');
      const did: Doing = { step: 'patches', bits }, missed = await carryOut(did), then = planNow();
      if (!then) throw new Ended('The plan was closed.');
      if (then.items !== base) {
        expected = then.items;
        // What could not be measured does not stay either.
        const after = await measure(then, origin).catch(async (e: unknown) => { await takeBack(base!); throw e; });
        if (!missed && after.faults.length < first.faults.length && !worse(after, first)) {
          now = after;
          changes.push({ id: 1, words: wordsOf(did, base), why: 'The app did this itself, before it asked.', before: base, did });
        } else await takeBack(base);
      }
    }
    for (let round = 1; round <= D.rounds; round++) {
      going();
      say('Taking pictures…', round);
      await wait(80); // the view draws what changed first
      const plan = planNow()!, ids = plan.items.map((i) => i.id), list = shots(now), images: string[] = [];
      for (const [k, s] of list.entries()) { going(); images.push(await picture(s, k + 1, ofPlan(plan))); }
      going();
      say(`${agent} is looking at the plan…`);
      const reply = await question(agent, factsOf(plan, now, { round, kept: changes.map((c) => c.words), takenBack }), images, going);
      rounds = round;
      left = reply.left;
      if (reply.used) { spent.read += reply.used.read; spent.written += reply.used.written; }
      // What the points show is found before anything changes: the pictures are of this plan.
      const rays = raysOf(reply.steps, list), seen = await seenAt(plan, rays);
      let held = 0;
      for (const [k, s] of reply.steps.entries()) {
        going();
        say(`Trying step ${k + 1} of ${reply.steps.length}…`);
        const before = planNow()!.items, did = readStep(s, plan.items, ids, rays[k]!, seen[k] ?? null);
        if (typeof did === 'string') { takenBack.push(`${s.step}: ${did}`); continue; }
        const words = wordsOf(did, before), missed = await carryOut(did, (made) => { if (did.step === 'add') did.made = made; });
        const then = planNow();
        if (!then) throw new Ended('The plan was closed.');
        if (missed && then.items === before) { takenBack.push(`${words} Not done: ${missed}`); continue; }
        expected = then.items;
        if (did.step === 'join' && did.to !== null) joined.set(did.id, did.to);
        if (did.step !== 'rename' && did.step !== 'connector') {
          const after = await measure(then, origin).catch(async (e: unknown) => { await takeBack(before); throw e; }), bad = missed ?? worse(after, now);
          if (bad) {
            joined.delete('id' in did ? did.id : '');
            takenBack.push(`${words} Taken back: ${bad}`);
            await takeBack(before);
            continue;
          }
          now = after;
        }
        held++;
        changes.push({ id: changes.length + 1, words, why: s.why, before, did });
      }
      if (!held) break;
    }
  } catch (e) {
    cut = e instanceof Ended ? e.message : 'Something went wrong, so it stopped.';
    if (!(e instanceof Ended)) console.warn('AI assist:', e);
  } finally {
    const plan = planNow();
    if (base && plan && plan.part === part && first && now) {
      if (plan.items === expected) asOneStep(back, base);
      const report: Report = { of: part, agent, base, end: expected ?? plan.items, changes, takenBack, left, faults: [first.faults.length, now.faults.length], rounds, seconds: Math.round((Date.now() - since) / 1000), used: spent.read + spent.written ? spent : null, ...(cut && { cut }) };
      set({ report });
      if (rounds) keepCase(report, first, now);
    } else if (cut) set({ why: cut });
    set({ running: null });
  }
}

/* ------------------------------------------------------------------ taking back */

/** The list can still be undone: nobody changed the plan since. */
export const canTakeBack = (r: Report, plan: PlanState | null): boolean => plan?.part === r.of && plan.items === r.end && !plan.edit && !plan.walk;
/** The plan as the program made it. */
export function undoAssist(): void {
  const { report: r } = get();
  if (!r || !canTakeBack(r, planNow())) return;
  tickPlan(r.base);
  set({ report: { ...r, changes: [], end: planNow()!.items } });
}
/** Makes changes again on the plan as it is now, without the one that is `gone`. `lost`: the words of those that cannot be made any more. */
export async function makeAgain(changes: readonly Change[], gone: Doing): Promise<{ kept: Change[]; lost: string[] }> {
  const kept: Change[] = [], lost: string[] = [], same = new Map<string, string>(), again = <T extends string | null>(v: T): T => (v === null ? v : (same.get(v) ?? v) as T);
  for (const c of changes) {
    const d = c.did, before = planNow()!.items;
    const did: Doing = d.step === 'add' ? { ...d } : d.step === 'give' ? { ...d, to: again(d.to), seen: again(d.seen) } : d.step === 'join' ? { ...d, id: again(d.id), to: again(d.to) } : d.step === 'patches' ? d : { ...d, id: again(d.id) };
    const needs = gone.step === 'add' && gone.made !== undefined && JSON.stringify(did).includes(`"${gone.made}"`);
    const no = needs ? 'It belonged to that part.' : await carryOut(did, (made) => { if (d.step === 'add' && did.step === 'add') { if (d.made) same.set(d.made, made); did.made = made; } });
    if (no) lost.push(c.words); else kept.push({ ...c, before, did });
  }
  return { kept, lost };
}
/** One change taken back; those after it are made again on the plan without it. */
export async function undoChange(id: number): Promise<void> {
  const { report: r } = get(), at = r?.changes.findIndex((c) => c.id === id) ?? -1;
  if (!r || at < 0 || get().running || !canTakeBack(r, planNow())) return;
  const { back } = planNow()!, kept = r.changes.slice(0, at), lost: string[] = [];
  set({ running: { round: 0, doing: 'Taking it back…', since: Date.now() } });
  try {
    tickPlan(r.changes[at]!.before);
    await quiet();
    const more = await makeAgain(r.changes.slice(at + 1), r.changes[at]!.did);
    kept.push(...more.kept);
    lost.push(...more.lost);
    asOneStep(back, r.end);
    set({ report: { ...r, changes: kept, end: planNow()!.items, takenBack: [...r.takenBack, ...lost.map((w) => `${w} Went along with the one you took back.`)] } });
  } finally { set({ running: null }); }
}
// Another plan, or none: what was said of the last one goes.
useModel.subscribe((s, was) => {
  if (s.plan === was.plan) return;
  const { report, why, running } = get();
  if (!running && ((report && s.plan?.part !== report.of) || (why && !s.plan && was.plan))) set({ report: null, why: null });
});
