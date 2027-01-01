import { HandStopped, RefusedCut, stopHandCut } from './handCut';
/**
 * The splitting tools that take the whole window (CX-56): Click a part, Draw around it and Straight cut. Each goes the same three steps: choose
 * or draw, check the cut, done. This is what they know and do; `ToolFrame.tsx` shows it. The model, its dots and its steps stay in `model.ts`:
 * nothing is changed there until Cut, which is one step to undo together with its connector.
 */
import { create } from 'zustand';
import { splitterDefaults } from '@charm-studio/defaults';
import { givenOf } from './givenLine';
import type { CutAway, GivenLine, Hand, JoinAsk, JoinShown, PickReason, EdgeTaperShape, Vec3 } from '@charm-studio/mesh';
import { toast } from '../state/app';
import { lockedOf } from './lockParts';
import { hideJoin, isOf, showJoin, toolCut, TOOL_CUT, withTune } from './joinView';
import { aim, askModel, choiceFor, clearWork, closeAround, correcting, closeDots, cutWith, dotsDone, openDots, overModel, partNamed, putDots, redoDots, nameFromCut, dotSteps, selectedPart, startDots, stepModel, undoDots, useModel, viewOfModel, WAYS, drawPlanPart, fixPlan, setPlanItem, shownObjects, walkPlan, type PlanState, partIsLocked } from './model';
import type { PickName, PickShape, PickShown, PickAsk } from './pickJob';
import { loopStep, outlineSizes, planTries, taperShape, taperSizes, type CutStep, type JoinKind, type LoopStep, type OutlineStep, type TaperStep, type Tune } from './recipe';
import type { AreaBehind, CutAsked, CutLine, CutLineFailed, CutTried, PlugShown } from './toolDesk';
import type { SeamData } from './worker';

export type ToolKind = 'click' | 'draw' | 'straight';
export type ToolStep = 'choose' | 'check' | 'done';
/** `size`: which of the areas round a click was chosen with the slider, from small to large. */
export interface ToolPoint { triangle: number; at: Vec3; out: boolean; size?: number }
/** What a click or a stroke does: `add` takes a part, `brush` paints on it, `out` says what stays behind. */
export type ToolAct = 'add' | 'brush' | 'out';
/** `by`: chosen by hand, so it stays when the line changes. */
export interface ToolJoin { kind: JoinKind; on: 'part' | 'body'; tune: Tune; /** Of a taper from the line inward. */ shape: EdgeTaperShape; by: boolean }
/** What is in the way, in words. `at`: where, marked on the model. `fix`: what a button can do about it. */
export interface ToolProblem { text: string; at?: Vec3[]; fix?: 'flat' | 'draw' | 'both' | 'front' }
/** `others`: further pieces that came off in the same cut. */
interface Done { piece: string; body: string; others?: string[] }
/** `text`: the chosen skin as it is kept (`packChoice`). `hold`: the parts get a connector where one has room. */
/** `front`: the line goes behind this, which is grown together with the part. */
export interface ToolArea { text: string; shape: PickShape | null; hold: boolean; front?: { text: string; shape: PickShape }; /** The line that was drawn round it, where it lies on the skin: the cut follows it. */ line?: GivenLine[] }
interface CutTool {
  kind: ToolKind | null;
  step: ToolStep;
  /** The part that is worked on. */
  part: string | null;
  /** That part was looked over: a click on it takes something at once. */
  looked: boolean;
  names: PickName[];
  /** The next click leaves out; `shift`: as long as that key is held. */
  out: boolean;
  shift: boolean;
  /** The model is worked with keys: Enter on it takes what is in the middle of the view. With the mouse Enter goes on. */
  keys: boolean;
  points: ToolPoint[];
  /** What was painted on and off by hand, one after the other: it stays whatever is clicked or made larger afterwards. */
  strokes: Hand[];
  /** The brush: whether it is out, whether it takes away, the Alt key held, how wide, and whether it finds the edge beside the stroke. */
  brush: boolean;
  less: boolean;
  alt: boolean;
  brushMm: number;
  settle: boolean;
  /** Strokes that are still worked out. */
  painting: number;
  /** The plan of Split it for me that the new part goes into, as it waits; null: the part is cut off at once. */
  plan: { state: PlanState; now: unknown } | null;
  picked: PickShown | null;
  hover: { thing: number; shape: PickShape } | null;
  /** Draw around it begins with one stroke across, in place of dots. It stays so for the next part. */
  knife: boolean;
  /** What is being worked out, in words. */
  working: string | null;
  problem: ToolProblem | null;
  /** Something chosen here would be lost by leaving: asked before. */
  asking: boolean;
  /** The line that is checked, the way the part comes off it (null: the smaller side does), and what is known of the cut. */
  line: Vec3[] | null;
  way: Vec3 | null;
  cut: CutLine | null;
  join: ToolJoin | null;
  /**
   * The cut goes along the whole edge of this skin, whatever its shape, in place of along one line seen from one side: for several places that
   * come off as one piece, one that something else comes out of, and one whose line crosses itself from every side or that is held beside it.
   */
  area: ToolArea | null;
  /** The plug with the outline of the cut, or only its face; null while another connector is shown. */
  plug: PlugShown | null;
  /** The cut as it is shown was tried, and it comes out: Cut makes that one. */
  tried: boolean;
  /** It could not be as asked for, so it is smaller. */
  smaller: boolean;
  made: Done | null;
}
const D = splitterDefaults;
const FRESH = { step: 'choose', points: [], strokes: [], brush: false, painting: 0, picked: null, hover: null, working: null, problem: null, asking: false, line: null, way: null, cut: null, join: null, area: null, plug: null, tried: false, smaller: false, made: null } satisfies Partial<CutTool>;
export const useCutTool = create<CutTool>(() => ({ ...FRESH, kind: null, part: null, looked: false, names: [], out: false, shift: false, keys: false, less: false, alt: false, brushMm: D.planFix.brushMm, settle: true, knife: false, plan: null }));
const get = useCutTool.getState, set = useCutTool.setState, model = useModel.getState;

/** Each change makes what was asked before it stale. */
let asked = 0, looks = 0;
/** Clicks are taken one after the other. */
let queue: Promise<void> = Promise.resolve();
/** What was chosen before and after, for undo and redo inside a tool. `dots`: how many edits the dots had then, so that both kinds go back in their order. */
type Chosen = Pick<CutTool, 'points' | 'strokes'>;
let clicks: { past: Chosen[]; future: Chosen[] } = { past: [], future: [] };
let joins: { past: { join: ToolJoin; dots: number }[]; future: { join: ToolJoin; dots: number }[] } = { past: [], future: [] };
type Kept = Pick<ReturnType<typeof model>, 'dots' | 'dotEdit' | 'plane' | 'places' | 'kept'>;
/** The cuts made since the tool was opened, as they were before Cut was pressed: Undo goes back into them. `again`: the one taken back just now. */
interface Round { tool: CutTool; kept: Kept; clicks: typeof clicks; joins: typeof joins; flat: boolean; made: Done }
type Before = Omit<Round, 'made'>;
let rounds: Round[] = [], again: { made: Done; names: [string, string][] } | null = null;
/** The dots as they were left when one went back from the check, for the same points. */
let left: { points: ToolPoint[]; strokes: Hand[]; kept: Kept } | null = null;
/** A change of the model that is the tool's own. */
let ours = 0;
/** While the dots are put back as they were. */
let restoring = false;
/** The line that a cut was made along when it was tried, with whatever connector: what is refused after that is the connector, not the line. */
let went: Vec3[] | null = null;
/** The dots were put on a flat cut: they are no longer the edge of what was clicked. */
let flatDots = false;
const own = <T>(job: () => T): T => { ours++; try { return job(); } finally { ours--; } };
const keptNow = (): Kept => { const { dots, dotEdit, plane, places, kept } = model(); return { dots, dotEdit, plane, places, kept }; };
const forgetSteps = (): void => { clicks = { past: [], future: [] }; joins = { past: [], future: [] }; left = null; again = null; };
const wordsOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export const toolOpen = (): boolean => get().kind !== null;
export const leavesOut = (s: Pick<CutTool, 'out' | 'shift' | 'points'>): boolean => (s.out !== s.shift) && s.points.some((p) => !p.out);
export const actNow = (s: CutTool): ToolAct => (s.brush ? 'brush' : leavesOut(s) ? 'out' : 'add');
export const takesAway = (s: Pick<CutTool, 'less' | 'alt'>): boolean => s.less !== s.alt;
/** The part a tool starts on: the chosen one, or the largest that is shown. */
function partToStart(): string | null {
  const s = model(), seen = s.now.parts.filter((p) => !s.hidden.includes(p.key)), chosen = selectedPart(s);
  return (chosen && seen.includes(chosen) ? chosen : seen.reduce<typeof chosen>((a, b) => (!a || b.volumeMm3 > a.volumeMm3 ? b : a), undefined))?.key ?? null;
}

/** The part is looked over before the tool is opened: some seconds for a large model, beside everything else. */
export function lookAhead(): void {
  const s = model(), part = partToStart();
  if (!toolOpen() && part && s.phase === 'open' && s.health?.ready && !s.busy) {
    askModel((a) => a.pickReady(part)).catch(() => undefined);
    lineAhead(part);
  }
}
/** What a line needs, while the part is looked over: then the cut is there sooner. */
const lineAhead = (part: string): void => void askModel((a) => a.lineReady(part)).catch(() => undefined);
function look(part: string): void {
  lineAhead(part);
  const mine = ++looks;
  set({ looked: false, names: [] });
  const { plan } = get();
  askModel((a) => a.pickReady(part) as Promise<PickName[]>).then((names) => { if (mine !== looks) return; set({ looked: true, names }); if (under && !hovering) void light(); }, (e: unknown) => { if (mine === looks && toolOpen()) set({ working: null, problem: { text: wordsOf(e), fix: 'draw' } }); });
  // Asked before any click, which then waits its turn behind it.
  askModel((a) => a.pickInPlan(part, plan && shownObjects(plan.state))).catch(() => undefined);
}

export function openTool(kind: ToolKind, keys = false): void {
  const s = model(), part = partToStart();
  if (s.phase !== 'open' || !s.health?.ready || s.busy || !part || correcting()) return;
  if (partIsLocked(part)) return;
  rounds = [];
  set({ keys });
  begin(kind, part);
}
/** Whether a plan is there that a clicked part can go into. */
export const planTakes = (s: ReturnType<typeof model>): boolean => s.phase === 'open' && !!s.plan && !s.plan.edit && !s.busy && !s.onPlate;
/** Click a part for the plan of Split it for me: the plan waits, and gets the part when it is made. */
export function openInPlan(keys = false): void {
  const s = model();
  if (!planTakes(s) || toolOpen()) return;
  rounds = [];
  set({ keys, plan: { state: s.plan!, now: s.now } });
  begin('click', s.plan!.part);
}
/** Step one of a tool, on a part. */
function begin(kind: ToolKind, part: string): void {
  asked++;
  flatDots = false;
  forgetSteps();
  hidePreview();
  set({ ...FRESH, kind, part, out: false });
  own(() => {
    clearWork({ selected: part, onPlate: false });
    if (kind === 'draw') startDots();
    if (kind === 'straight') aim(WAYS.flat);
  });
  if (kind === 'click') look(part);
  else lineAhead(part);
}
/** Another tool on the same part, from the first step. */
export function changeTool(kind: ToolKind): void {
  const { part } = get();
  if (!part) return;
  // Drawn round for the plan: that has its own way, with dots.
  if (get().plan) { closeTool(); return drawPlanPart(); }
  begin(kind, part);
}
export function closeTool(): void {
  if (!toolOpen()) return;
  asked++;
  looks++;
  forgetSteps();
  rounds = [];
  noTry();
  hidePreview();
  const { plan } = get(), m = model();
  set({ ...FRESH, kind: null, part: null, looked: false, names: [], out: false, shift: false, alt: false, plan: null });
  if (m.phase !== 'open') return;
  own(() => clearWork(plan && plan.now === m.now ? { selected: plan.state.part, plan: m.plan ?? plan.state } : {}));
  askModel((a) => a.noPick()).catch(() => undefined);
}

/* ------------------------------------------------------------------ step one: a part by clicks */

const REASONS: Record<PickReason, ToolProblem> = {
  'bad-mesh': { text: 'This part cannot be read. Draw around it instead.', fix: 'draw' },
  'no-point': { text: 'Click what you want to take off.' },
  'off-model': { text: 'That click missed the model. Click on it.' },
  'cut-face': { text: 'That is the flat face of a cut. Click beside it.' },
  body: { text: 'That is the body itself. Click something that stands out or has its own color, paint it, or draw around it.', fix: 'draw' },
  clash: { text: 'That is too near to a point you already have.' },
  loose: { text: 'It is a loose piece: there is nothing to cut.' },
  'no-line': { text: 'It is too small to cut along its edge. Draw around it instead.', fix: 'draw' },
};
let under: { part: string; from: Vec3; way: Vec3 } | null = null, hovering = false;
/** The pointer rests on the model: what a click there takes lights up. */
export function toolHover(part: string, from: Vec3, way: Vec3): void {
  const s = get();
  if (s.kind !== 'click' || s.step !== 'choose' || s.brush) return;
  under = part === s.part ? { part, from, way } : null;
  if (!under) { if (s.hover) set({ hover: null }); return; }
  // What the pointer rests on while the model is looked over lights up right after it.
  if (s.looked && !hovering) void light();
}
async function light(): Promise<void> {
  hovering = true;
  try {
    while (under) {
      const { part, from, way } = under, had = get().hover?.thing ?? -1;
      under = null;
      const r = await askModel((a) => a.pickUnder(part, from, way, had) as Promise<{ thing: number; shape: PickShape | null }>), s = get();
      if (s.kind !== 'click' || s.step !== 'choose' || s.part !== part) return;
      if (r.thing < 0) { if (s.hover) set({ hover: null }); } else if (r.shape) set({ hover: { thing: r.thing, shape: r.shape } });
    }
  } catch { set({ hover: null }); } finally { hovering = false; }
}
/** A click on the model; false: not this tool's. */
export function toolSpot(part: string, from: Vec3, way: Vec3): boolean {
  if (get().kind !== 'click') return false;
  if (get().step === 'choose') {
    const out = leavesOut(get()), mine = asked;
    queue = queue.then(() => (mine === asked || get().part === part ? clicked(part, out, async () => askModel((a) => a.pickTouch(part, from, way))) : undefined)).catch((e: unknown) => { set({ working: null, problem: { text: wordsOf(e), fix: 'draw' } }); });
  }
  return true;
}
/** One of the things that were found, by its name: the same as a click on it. */
export function pickNamed(one: PickName): void {
  const { part, points } = get();
  if (part) queue = queue.then(async () => {
    await clicked(part, false, async () => ({ triangle: one.triangle, at: null }), points.length > 0);
    // It may be on the far side: the view goes round to it, a little from above.
    const way = get().step === 'choose' ? get().picked?.areas[0]?.way : null;
    if (way) viewOfModel.view?.fit([way[0], way[1], Math.max(0, way[2]) + 0.35]);
  }).catch((e: unknown) => { set({ working: null, problem: { text: wordsOf(e) } }); });
}
/** Click a part goes on with another part of the model; false when that one is locked. */
function turnTo(part: string): boolean {
  if (partIsLocked(part)) return false;
  clicks.past.length = clicks.future.length = 0;
  set({ part, points: [], strokes: [], picked: null, hover: null });
  own(() => useModel.setState({ selected: part }));
  look(part);
  return true;
}
/** The other parts that something can be chosen on by its name: those that are shown and not locked. A plan has only the one it is made for. */
export const otherParts = (s: Pick<CutTool, 'part' | 'plan'>, m: Pick<ReturnType<typeof model>, 'now' | 'hidden' | 'locks'>): string[] => (s.plan ? [] : m.now.parts.map((p) => p.key).filter((k) => k !== s.part && !m.hidden.includes(k) && !lockedOf(m.locks, [k]).length));
/** The names of another part, without a click on it. */
export function namesOfPart(part: string): void {
  const s = get();
  if (s.kind !== 'click' || s.step !== 'choose' || model().busy || !otherParts(s, model()).includes(part)) return;
  asked++;
  set({ working: null, problem: null });
  turnTo(part);
}
async function clicked(part: string, out: boolean, touch: () => Promise<{ triangle: number; at: Vec3 | null } | null>, anew = false): Promise<void> {
  if (get().kind !== 'click' || get().step !== 'choose' || model().busy) return;
  // Another part is worked on from its first click.
  if (part !== get().part) {
    set({ problem: null });
    if (!turnTo(part)) return;
  }
  if (!get().looked) set({ working: 'Looking the model over…', problem: null });
  const mine = asked, hit = await touch();
  if (mine !== asked) return void set({ working: null });
  // The view found the model under the pointer and the look of it did not: at its very edge. Said, not passed over.
  if (!hit) return void set({ working: null, problem: { ...REASONS['off-model'] } });
  const at = hit.at ?? (await middleOf(part, hit.triangle));
  if (mine !== asked) return;
  const { points, strokes } = get();
  if (out && painted(strokes, hit.triangle)) return void set({ working: null, problem: { text: 'You painted that on yourself, so it stays. Take it away with the brush.' } });
  await choose({ points: [...(anew ? [] : points), { triangle: hit.triangle, at, out }], strokes: anew ? [] : strokes });
}
const middleOf = (part: string, triangle: number): Promise<Vec3> => askModel((a) => a.pickMiddle(part, triangle) as Promise<Vec3>);
/** Whether the last stroke over a place put it on. */
const painted = (strokes: readonly Hand[], triangle: number): boolean => strokes.reduce((is, { more, less }) => more.includes(triangle) || (is && !less.includes(triangle)), false);
/** The place of the last click that takes something, or that leaves something out; -1 for none. */
const lastClick = (points: readonly ToolPoint[], out: boolean): number => points.reduce((at, p, i) => (p.out === out ? i : at), -1);
const askNow = ({ points, strokes }: Chosen): PickAsk => ({ points: points.map(({ triangle, out, size }) => ({ triangle, out, ...(size !== undefined && { size }) })), strokes });
/** These clicks and strokes, and what they mean. `step`: one that can be taken back. */
async function choose(next: Chosen, step = true): Promise<void> {
  const { part, points: was, strokes } = get(), { points } = next, mine = ++asked;
  if (!part) return;
  // Kept at once, so that a step is not lost when the next one comes before its answer.
  const before = clicks;
  if (step) { clicks = { past: [...clicks.past, { points: was, strokes }], future: [] }; sized = null; }
  set({ ...next, hover: null, problem: null, asking: false });
  const adds = points.filter((p) => !p.out);
  const picked = adds.length || next.strokes.length ? await askModel((a) => a.pickParts(part, askNow(next)) as Promise<PickShown>) : null;
  if (mine !== asked) return;
  // A new point that gave nothing does not stay, and says why.
  const last = points.at(-1), fails = picked?.reason && points.length > was.length && last && (last.out ? picked.reason === 'clash' : picked.missed.some((m) => m.point === adds.length - 1));
  if (picked?.reason && fails) {
    if (step) clicks = before;
    set({ points: was, strokes, working: null, problem: { ...REASONS[picked.reason] } });
    return;
  }
  set({ picked, working: null, problem: picked?.reason ? { ...REASONS[picked.reason] } : null });
}
export const removePoint = (i: number): void => { const { points, strokes } = get(); void choose({ points: points.filter((_, k) => k !== i), strokes }); };
/** Right click: the last place that was to stay behind counts no more. False when there is none. */
export function takeBackOut(): boolean {
  const { kind, step, points } = get(), i = lastClick(points, true);
  if (kind !== 'click' || step !== 'choose' || i < 0 || model().busy) return false;
  removePoint(i);
  return true;
}
export const setAct = (act: ToolAct): void => set({ brush: act === 'brush', out: act === 'out', hover: null });
export const setBrush = (change: Partial<Pick<CutTool, 'less' | 'brushMm' | 'settle'>>): void => set(change);

/** The clicks as the slider left them: as long as it is held, all its places are one step. */
let sized: ToolPoint[] | null = null, wanted: number | null = null, resizing = false;
/** Another of the areas round the last click, from groove to groove. While the slider goes only the newest place is worked out. */
export async function sizeArea(size: number): Promise<void> {
  wanted = size;
  if (resizing) return;
  resizing = true;
  try {
    while (wanted !== null) {
      const { kind, step, points, strokes } = get(), i = lastClick(points, false), at: number = wanted;
      wanted = null;
      if (kind !== 'click' || step !== 'choose' || i < 0 || model().busy) return;
      const next = points.map((p, k) => (k === i ? { ...p, size: at } : p)), goesOn = sized === points;
      await choose({ points: next, strokes }, !goesOn);
      if (get().points === next) sized = next;
    }
  } catch (e) { set({ working: null, problem: { text: wordsOf(e) } }); } finally { resizing = false; }
}
/** The slider was let go. */
export const sizeDone = (): void => { const end = (): void => { if (resizing) setTimeout(end, 30); else sized = null; }; end(); };

/** A stroke of the brush on the model; false: not this tool's. */
export function toolStroke(part: string, eye: Vec3, ways: Vec3[], /** What Look inside cuts away. */ cut?: CutAway): boolean {
  const s = get();
  if (s.kind !== 'click' || !s.brush) return false;
  if (s.step !== 'choose') return true;
  const add = !takesAway(s), { brushMm, settle } = s;
  set({ painting: s.painting + 1 });
  queue = queue.then(async () => {
    const now = get();
    if (now.kind !== 'click' || now.step !== 'choose' || model().busy) return;
    if (part !== now.part) return void set({ problem: { text: 'Paint on the part you are working on.' } });
    if (!now.looked) set({ working: 'Looking the model over…', problem: null });
    const { points, strokes } = now, hand = await askModel((a) => a.pickStroke(part, askNow(now), { eye, ways, radiusMm: brushMm / 2, add, settle, cut }) as Promise<Hand | null>);
    if (get().points !== points || get().strokes !== strokes) return void set({ working: null });
    if (!hand) return void set({ working: null, problem: { text: add ? 'That stroke missed the model.' : 'Nothing would be left of it. Click another part instead.' } });
    await choose({ points, strokes: [...strokes, hand] });
  }).catch((e: unknown) => { set({ working: null, problem: { text: wordsOf(e), fix: 'draw' } }); }).finally(() => { set((q) => ({ painting: Math.max(0, q.painting - 1) })); });
  return true;
}

/* ------------------------------------------------------------------ step one: a line by one stroke */

/** A drag over the model is a stroke of the knife: until there is a line, which is then changed by its dots as any other. */
export const knifeOn = (s: Pick<CutTool, 'kind' | 'step' | 'knife'>, m: Pick<ReturnType<typeof model>, 'dots' | 'busy'>): boolean => s.kind === 'draw' && s.step === 'choose' && s.knife && !m.dots?.points.length && !m.busy;
export const setKnife = (knife: boolean): void => { asked++; set({ knife, working: null, problem: null }); };
/** One stroke across the part that should come off: the whole closed line round it. False: not this tool's. */
export function toolKnife(eye: Vec3, ways: Vec3[]): boolean {
  const s = get(), { part } = s;
  if (!knifeOn(s, model())) return false;
  if (!part || s.working) return true;
  const mine = ++asked;
  set({ working: 'Finding the line round it…', problem: null });
  askModel((a) => a.knife(part, eye, ways, model().dots?.snap !== false)).then(({ dots, others }) => {
    if (mine !== asked || !knifeOn(get(), model())) return;
    set({ working: null });
    own(() => closeAround(part, dots));
    if (others) toast('Your stroke went across more than one place. The one you crossed most is taken.', 'info');
  }, (e: unknown) => { if (mine === asked) set({ working: null, problem: { text: wordsOf(e) } }); });
  return true;
}
export function knifeMissed(): boolean {
  if (!knifeOn(get(), model())) return false;
  set({ problem: { text: 'That was too short. Draw all the way across.' } });
  return true;
}

/* ------------------------------------------------------------------ step two: the cut */

/** Whether there is something to go on with. */
export function canGoOn(s: CutTool, m: ReturnType<typeof model>): boolean {
  if (s.working || m.busy) return false;
  // A click that gave nothing says why, and what was chosen before it still counts.
  if (s.step === 'choose') return s.kind === 'click' ? !s.painting && !!s.picked?.loop && !s.picked.reason : s.kind === 'draw' ? (m.dots?.points.length ?? 0) >= 3 : !!m.places && m.places.length > m.kept.length;
  return s.step === 'done' || (((!!s.cut && !!s.join) || !!s.area) && !s.problem);
}
/** The main button, and Enter. */
export function goOn(): void {
  const s = get(), m = model();
  if (!s.kind || !canGoOn(s, m)) return;
  if (s.step === 'done') return another();
  if (s.step === 'check') return void cutNow().catch((e: unknown) => {
    if (toolOpen()) set({ working: null, problem: e instanceof HandStopped ? null : { text: wordsOf(e) } });
  });
  if (s.kind === 'draw') return closeDots(); // the loop closes, and that goes on to the check
  if (s.kind === 'straight') return void checkStraight();
  void (s.plan ? intoPlan() : checkPicked());
}
/** What is chosen becomes a part of the plan that waits; the tool closes, and the plan is there again with it. */
async function intoPlan(): Promise<void> {
  const { part, plan, picked, points, strokes } = get(), mine = ++asked;
  if (!part || !plan || !picked) return;
  set({ working: 'Making it a part…', problem: null, hover: null });
  try {
    const object = await askModel((a) => a.pickObject(part, askNow({ points, strokes })));
    if (mine !== asked) return;
    own(() => useModel.setState({ plan: plan.state, problem: null }));
    const made = await fixPlan({ kind: 'own', object });
    if (mine !== asked) return;
    if (!made || made.at === undefined) {
      const { problem } = model();
      own(() => useModel.setState({ plan: null, problem: null }));
      return void set({ working: null, problem: { text: problem ?? 'This cannot be a part of the plan.' } });
    }
    const name = picked.areas.length === 1 ? picked.areas[0]!.name : null;
    if (name) setPlanItem(made.at, { name }, 'withCut');
    closeTool();
    if (plan.state.walk) walkPlan(made.items[made.at]!.id);
  } catch (e) {
    if (mine === asked) set({ working: null, problem: { text: wordsOf(e) } });
  }
}
async function checkPicked(): Promise<void> {
  const { part, picked, points, strokes } = get(), mine = ++asked;
  if (!part || !picked?.loop) return;
  // Several places, or one with a second edge where something else comes out of it: no one line goes round that.
  if (picked.text && (picked.areas.length > 1 || picked.areas[0]!.loops > 1)) return void ((joins = { past: [], future: [] }), hidePreview(), set({ step: 'check', way: null, line: null, working: null, problem: null, hover: null, cut: null, join: null, plug: null, area: { text: picked.text, shape: picked.shape, hold: true } }));
  const loop = picked.loop, way = picked.areas[0]!.way;
  set({ step: 'check', way, working: 'Working out the cut…', problem: null, hover: null, cut: null, area: null, plug: null });
  try {
    // The line as it was corrected before, when nothing else was clicked since.
    if (left?.points === points && left.strokes === strokes && left.kept.dots) { own(() => { clearWork({ selected: part }); useModel.setState({ dots: left!.kept.dots, dotEdit: left!.kept.dotEdit }); }); return void checkSeam(); }
    joins = { past: [], future: [] };
    flatDots = false;
    set({ join: null });
    const { dots } = await askModel((a) => a.planDots(part, { edge: { loop } }));
    if (mine === asked) own(() => putDots(part, dots));
  } catch (e) {
    if (mine === asked) set({ working: null, problem: { text: wordsOf(e), fix: 'draw' } });
  }
}
async function checkStraight(): Promise<void> {
  const m = model(), part = m.selected, at = m.places?.find((p) => !m.kept.includes(p.id)), mine = ++asked;
  if (!part || !m.plane || !at) return;
  // The steps of an earlier check belong to where the plane was then.
  joins = { past: [], future: [] };
  set({ step: 'check', part, way: null, working: 'Working out the cut…', problem: null, line: null, cut: null, plug: null });
  const line = await askModel((a) => a.planeLine(part, { normal: m.plane!.normal, point: at.centre }) as Promise<Vec3[] | null>).catch(() => null);
  if (mine !== asked) return;
  if (line) await plan(line);
  else set({ working: null, problem: { text: 'The cut does not go through this part. Move it.' } });
}
/** The line through the dots is there, or changed. */
function checkSeam(): void {
  const { dots } = model();
  if (!dots?.seam?.closed) return;
  if (dots.seam.live && get().cut) return faceAlong(dots.seam.line);
  const line = lineOf(dots.seam), legs = dots.seam.over?.filter((o) => o.on).map((o) => o.leg) ?? [];
  void (legs.length ? planBehind(line, dots.points, legs) : plan(line));
}
/** While a dot is pulled the face goes along with the line; the cut itself is worked out when the dot rests. */
let pulled: Float32Array | null = null, facing = false;
function faceAlong(line: Float32Array): void {
  asked++;
  noTry();
  set({ working: 'Working out the cut…', problem: null, tried: false });
  pulled = line;
  if (!facing) void (async () => {
    facing = true;
    try {
      while (pulled) {
        const now: Float32Array = pulled, { part } = get();
        pulled = null;
        const face = await askModel((a) => a.lineFace(now));
        if (part && part === get().part && get().step === 'check' && model().dots?.seam?.live && toolCut.of) showShapes(part, { face });
      }
    } catch { /* the face is shown again when the dot rests */ } finally { facing = false; }
  })();
}
const WHY_BEHIND = {
  front: 'The app cannot tell where the thing in the way ends. Draw around that first and take it off, then draw this line again.',
  pieces: 'It cannot be cut behind it: one side would fall into pieces. Take the part in front off first, then draw this line again.',
} as const;
/** What stands in the way of the line as it is now, to take off first. */
let inFront: { text: string; shape: PickShape } | null = null;
/** Behind something that is grown together with the part the cut goes along the whole edge of the skin beside it. */
async function planBehind(line: Vec3[], dots: Vec3[], legs: number[]): Promise<void> {
  const { part } = get(), mine = ++asked;
  if (!part) return;
  hidePreview();
  set({ working: 'Working out the cut…', problem: null, line, area: null, cut: null, plug: null, tried: false, smaller: false });
  try {
    const r = await askModel((a) => a.areaBehind(part, dots, legs) as Promise<AreaBehind>);
    if (mine !== asked) return;
    // Nothing in the way any more: over the skin all the way, not through the inside as it was shown.
    if (!r.ok && r.why === 'nothing') return void plan(r.line.map(rounded));
    inFront = r.front;
    if (!r.ok) return set({ working: null, problem: { text: WHY_BEHIND[r.why as keyof typeof WHY_BEHIND], ...(r.front && { fix: 'front' as const }) } });
    set({ working: null, area: { text: r.text, shape: r.shape, front: r.front, ...(r.given.length && { line: r.given }), hold: !(get().join?.by && get().join?.kind === 'none') } });
  } catch (e) {
    if (mine === asked) set({ working: null, problem: { text: wordsOf(e) } });
  }
}
/** Takes off what stands in the way, whole: the line goes, and is drawn again after that. */
export function takeFront(): void {
  const front = inFront;
  if (!front || !get().part) return;
  asked++;
  own(() => clearWork({ selected: get().part! }));
  set({ working: null, problem: null, line: null, cut: null, plug: null, area: { ...front, hold: true } });
}
/** To a thousandth of a millimetre: as it is kept. */
const rounded = (q: Vec3): Vec3 => q.map((v) => Math.round(1000 * v) / 1000) as Vec3;
const lineOf = ({ line }: SeamData): Vec3[] => Array.from({ length: line.length / 3 }, (_, i) => rounded([line[3 * i]!, line[3 * i + 1]!, line[3 * i + 2]!]));
/** Whether a flat cut can take the place of the line. */
const canFlatten = (): boolean => { const seam = model().dots?.seam; return !!seam?.plane && !seam.flat; };
async function plan(line: Vec3[]): Promise<void> {
  const { part, way } = get(), mine = ++asked;
  if (!part) return;
  set({ working: 'Working out the cut…', problem: null, line, area: null });
  try {
    const cut = await askModel((a) => a.cutLine(part, line, way) as Promise<CutLine | CutLineFailed>);
    if (mine !== asked) return;
    if (!cut.ok) {
      hidePreview();
      if (await alongEdge(line, mine)) return;
      return set({ cut: null, plug: null, working: null, problem: refused(line, cut.why.message, cut.why.stretch ?? null, cut.why.code === 'crosses-itself') });
    }
    const before = get().join, join = before?.by ? before : await firstJoin(cut);
    if (mine !== asked) return;
    set({ cut, join, ...(cut.line && { line: cut.line }) });
    toolCut.of = `${TOOL_CUT}${mine}`;
    await preview(mine);
  } catch (e) {
    if (mine === asked) { hidePreview(); set({ cut: null, working: null, problem: { text: wordsOf(e) } }); }
  }
}
/**
 * Where the cut along the line cannot be made, it goes along the whole edge of the skin inside that line: true when it now does, or when
 * something else was asked meanwhile. False where the line goes round no skin of its own: then what was in the way is said.
 */
async function alongEdge(line: Vec3[], mine: number): Promise<boolean> {
  const { kind, part, picked, join } = get();
  if (!part || kind === 'straight' || went === line) return false;
  // What was clicked, as long as its line was not moved by hand.
  const own = kind === 'click' && !flatDots && !dotsPast() && picked?.text ? { text: picked.text, shape: picked.shape } : null, found = own ?? (await askModel((a) => a.areaInside(part, line) as Promise<{ text: string; shape: PickShape } | null>).catch(() => null));
  if (mine !== asked) return true;
  if (!found) return false;
  hidePreview();
  // The connector stays as it was chosen: Undo goes back over it, and a line that is moved again starts from it.
  // What was drawn is cut on the line itself; what was clicked has no line but its own edge.
  set({ cut: null, plug: null, tried: false, smaller: false, working: null, problem: null, area: { ...found, ...(!own && { line: givenOf(line) }), hold: !(join?.by && join.kind === 'none') } });
  return true;
}
/** Whether the parts of a cut along a whole edge get a connector. */
export const holdArea = (hold: boolean): void => { const { area } = get(); if (!area) return; again = null; set({ area: { ...area, hold }, problem: null }); };
/**
 * A cut that cannot be made, with where and the way out. `crossed`: the line crosses itself seen the way the part comes off; with a line
 * that was found by a click, nobody drew that, so it is not said as a fault of the drawing.
 */
function refused(line: readonly Vec3[], message: string, stretch: { from: number; to: number } | null, crossed = false): ToolProblem {
  const flat = canFlatten(), found = crossed && get().kind === 'click';
  return {
    text: found ? `The line round this part winds so much that it crosses itself, seen the way the part comes off. ${flat ? 'Cut flat here, or draw around it yourself.' : 'Draw around it yourself.'}` : message,
    ...(stretch && { at: placesOn(line, stretch) }),
    ...(found ? { fix: flat ? 'both' as const : 'draw' as const } : flat && { fix: 'flat' as const }),
  };
}
/** The dots nearest to a stretch of the line, or that stretch itself. */
function placesOn(line: readonly Vec3[], { from, to }: { from: number; to: number }): Vec3[] {
  const n = line.length, long = ((to - from + n) % n) + 1, some = Array.from({ length: Math.min(3, long) }, (_, i) => line[(from + Math.round((i * (long - 1)) / Math.max(1, Math.min(3, long) - 1))) % n]!), dots = model().dots?.points ?? [];
  if (!dots.length) return some;
  const near = some.map((q) => dots.reduce((a, b) => (Math.hypot(...b.map((v, k) => v - q[k]!)) < Math.hypot(...a.map((v, k) => v - q[k]!)) ? b : a)));
  return [...new Set(near)];
}
/**
 * A taper from the seam itself and then a flat face comes first (owner, 2026-12-28: "I highly prefer taper/bulge infill cuts"), on the part that comes off: that
 * stands on its flat face, and no peg is built on it. Where one straight cut goes through several places, a peg that has room, however small.
 */
async function firstJoin(cut: CutLine): Promise<ToolJoin> {
  const base = { on: 'part' as const, tune: {}, shape: taperShape(), by: false };
  if (oneLine()) return { ...base, kind: 'taper' };
  return withRoomFor(cut, { ...base, on: 'body' });
}
/** Without a taper: a peg where the cut is flat and wide enough, else the taper of a joint or, for an uneven line, none. */
async function withRoomFor(cut: CutLine, base: Omit<ToolJoin, 'kind'>): Promise<ToolJoin> {
  if (!cut.flat) return { ...base, kind: 'none' };
  // A peg that has room on the face, however small; else a taper, and where that has none either, the check says so.
  return { ...base, kind: (await jointFits(cut.on.body, { ...base, kind: 'peg' })) ? 'peg' : 'taper' };
}
/** Whether the plug of the line itself is shown and made, or only its face: any other connector is one of the joint. */
export const ownPlug = (_: CutLine, join: ToolJoin): boolean => join.kind === 'none' || edged(join);
/** The cut goes round one place, and so along one line. */
const oneLine = (): boolean => { const { kind } = get(), { places, kept } = model(); return kind !== 'straight' || (places ?? []).filter((p) => !kept.includes(p.id)).length === 1; };
/** A taper that begins at the seam: made with the cut, not a connector on a face of it. */
const edged = (join: ToolJoin): boolean => join.kind === 'taper' && oneLine();
const plugOf = (part: string, line: Vec3[], way: Vec3 | null, shape: EdgeTaperShape | null, on: 'part' | 'body' | null): Promise<PlugShown | CutLineFailed> => askModel((a) => (shape ? a.cutTaperShown(part, line, way, shape, on ?? 'part') : a.cutPlug(part, line, way, null, on)) as Promise<PlugShown | CutLineFailed>);
/** A piece of filament as it is shown before the cut: the joint finds its place, and whether there is room for two. */
const FILAMENT_ASK: JoinAsk & { kind: 'peg' } = { kind: 'peg', round: true, loose: true, widthMm: D.pegs.loose.filament.widthMm, lengthMm: Math.max(...D.pegs.loose.filament.deepMm), gapMm: (D.pegs.loose.filament.holeMm - D.pegs.loose.filament.widthMm) / 2, turnDeg: 0, at: [0, 0] };
/**
 * Whether a connector of the joint, a peg, a pin or a taper on a flat face, has room on the face it is shown on. Its sliders show it; where
 * it has none they showed the bare face without a word (a taper on a small claw of a figure), or a peg wider than the part (3 mm on a
 * rod of 2.6 mm), and the cut then made a joint without it.
 */
async function jointFits(face: CutLine['on']['body'], join: ToolJoin): Promise<boolean> {
  if (join.kind === 'none') return true;
  try {
    if (join.kind === 'filament') {
      const { fits, got } = await askModel((a) => a.joinShown(face.face, FILAMENT_ASK, 0, null) as Promise<JoinShown>);
      return fits && got.kind === 'peg' && got.widthMm === FILAMENT_ASK.widthMm;
    }
    const { kind } = join;
    const start = await askModel((a) => a.joinStart(face.face, kind, model().pegs.gapMm) as Promise<JoinAsk>);
    if (!isOf(start, join.kind)) return false;
    const shown = await askModel((a) => a.joinShown(face.face, withTune(start, join.tune), 0, null) as Promise<JoinShown>);
    return shown.fits && !!shown.plug;
  } catch { return false; }
}
/**
 * The connector about where it will be, shown before the model is busy with the cut for seconds: a peg or a pin behind a line that is not
 * flat. Its sliders would ask for it too, and only be answered after the cut.
 */
const ABOUT_WAIT_MS = 600;
async function showAbout(face: CutLine['on']['body'], join: ToolJoin, mine: number): Promise<void> {
  const of = toolCut.of;
  if (join.kind === 'none' || !of) return;
  try {
    if (join.kind === 'filament') return void (await showJoin(of, FILAMENT_ASK));
    const { kind } = join;
    const start = await askModel((a) => a.joinStart(face.face, kind, model().pegs.gapMm) as Promise<JoinAsk>);
    if (mine !== asked || !isOf(start, join.kind)) return;
    await showJoin(of, withTune(start, join.tune), start);
    // Its sliders may have asked once more meanwhile: until that one is there as well.
    for (const from = Date.now(); mine === asked && model().joinShown?.of !== of && Date.now() - from < ABOUT_WAIT_MS;) await new Promise((r) => setTimeout(r, 20));
  } catch { /* The cut is tried all the same, and shows the face that it makes. */ }
}
/**
 * Goes on (true) where the connector of the joint fits. Where it does not: one that was not chosen by hand gives way to none, which says
 * that the part is too small for a connector; one that was chosen says so and waits for another choice. False: nothing more to do here.
 */
async function jointOr(cut: CutLine, join: ToolJoin, mine: number): Promise<boolean> {
  const fits = await jointFits(cut.on[join.on], join);
  if (mine !== asked) return false;
  // It has no sliders that would show it.
  if (fits && join.kind === 'filament' && toolCut.of) await showJoin(toolCut.of, FILAMENT_ASK, null);
  if (fits) return mine === asked;
  if (!join.by) { set({ join: { ...join, kind: 'none' } }); await preview(mine); return false; }
  set({ plug: null, smaller: false, working: null, problem: { text: `${join.kind === 'filament' ? 'Filament' : `A ${join.kind === 'pin' || join.kind === 'dowel' ? 'round pin' : join.kind}`} has no room here. Choose another connector, or None.` } });
  return false;
}
/** Shows the cut face and the connector through the model. Those of a joint are shown by their sliders. */
async function preview(mine = ++asked): Promise<void> {
  const { part, line, way, join } = get();
  let { cut } = get();
  if (!part || !line || !cut || !join) return;
  noTry();
  set({ tried: false });
  // A peg or a pin on a line that is not flat stands on the flat floor that the cut makes. Where that lies is only known once the cut is
  // made, so it is made now: shown as it will be cut, not about. Cut then takes what was made here. That takes seconds on a large model,
  // so the face is shown at once about where it will be, said to be checked still, and Cut waits for the one that is exact.
  const step = stepNow();
  if (step && 'loop' in step) {
    if (!cut.exact) {
      toolCut.part = part;
      toolCut.face = cut.on[join.on];
      toolCut.keep = keepTune;
      set({ plug: null, smaller: false, problem: null, working: 'Checking the cut…' });
      await showAbout(cut.on[join.on], join, mine);
      if (mine !== asked) return;
      const r = await tryCut(part, askOf(step));
      if (mine !== asked) return;
      if (r.ok) went = line;
      if (!r.ok) return !r.thin && (await alongEdge(line, mine)) ? undefined : void (hidePreview(false), set({ plug: null, smaller: false, working: null, problem: refused(line, r.message, r.stretch) }));
      // Under a new name: the sliders and the connector start again on the face as it is cut, not on the one shown meanwhile.
      if (toolCut.of) hideJoin(toolCut.of);
      toolCut.of = `${TOOL_CUT}${mine} exact`;
      if (r.on) set({ cut: (cut = { ...cut, on: r.on, exact: true }) });
    }
    toolCut.part = part;
    toolCut.face = cut.on[join.on];
    toolCut.keep = keepTune;
    if (!(await jointOr(cut, join, mine))) return;
    return void set({ plug: null, smaller: false, working: null, problem: null, tried: true });
  }
  toolCut.part = part;
  toolCut.face = cut.on[join.on];
  toolCut.keep = keepTune;
  if (!ownPlug(cut, join)) {
    if (!(await jointOr(cut, join, mine))) return;
    return void (set({ plug: null, smaller: false, working: null, problem: null }), tryLater(mine));
  }
  const { shape } = join, r = await plugOf(part, line, way, join.kind === 'none' ? null : shape, join.on);
  if (mine !== asked) return;
  if (!r.ok) return void (hidePreview(false), set({ plug: null, smaller: false, working: null, problem: { text: r.why.message } }));
  set({ plug: r, smaller: false, working: null, problem: null });
  showPlug(part, r);
  tryLater(mine);
}
/**
 * What Cut would ask for, as the tool stands. A straight cut without a taper has none: it is a cut of the splitter itself, which says what it goes
 * through before it cuts.
 */
function stepNow(): OutlineStep | LoopStep | TaperStep | null {
  const { part, line, way, cut, join, kind } = get();
  if (!part || !line || !cut || !join) return null;
  if (edged(join)) return { part, taper: { line: cut.level ?? line, way: cut.flat ? cut.plane.normal : cut.way, on: join.on, shape: join.shape, sizes: taperSizes() } };
  if (kind === 'straight') return null;
  const plug = ownPlug(cut, join);
  return plug || cut.flat ? { part, outline: { line, ...(way && { way }), shape: null, on: join.on, sizes: outlineSizes() } } : loopStep(part, { loop: line, way: cut.way });
}
const tryCut = (part: string, ask: CutAsked): Promise<CutTried> => askModel((a) => a.cutTry(part, ask) as Promise<CutTried>);
const askOf = (step: OutlineStep | LoopStep | TaperStep): CutAsked => ('taper' in step ? { taper: step.taper, ...(!get().join?.by && { either: true as const }) } : 'outline' in step ? { outline: step.outline } : { loop: step.loop.points, way: step.loop.way });
/** How long the cut that is shown stays as it is before it is tried: a slider that is still moved does not start one. */
const TRY_AFTER_MS = 700;
let trying: ReturnType<typeof setTimeout> | null = null;
function noTry(): void {
  if (trying) clearTimeout(trying);
  trying = null;
}
/**
 * The cut that is shown is made once without keeping it, so that what only the cut itself finds (a piece that is joined beside its line as
 * well, a face that comes out of the part) is said here, with the way out, and not after Cut. Cut can be pressed meanwhile: it waits for
 * this and takes what was made.
 */
function tryLater(mine: number): void {
  noTry();
  trying = setTimeout(() => {
    trying = null;
    const step = stepNow(), { line } = get();
    if (mine !== asked || !step || 'loop' in step || !line || get().step !== 'check' || get().working || get().problem) return;
    void tryCut(step.part, askOf(step)).then(async (r) => {
      if (mine !== asked || get().step !== 'check' || get().working) return;
      if (r.ok) {
        went = line;
        const { plug, join } = get();
        // As it is made now, not about any more; on the other side, where only that has room.
        if (r.taper && plug && join) {
          const shown = { ...plug, plug: r.taper.face, on: r.taper.on, plugMm: r.taper.deepMm };
          set({ plug: shown, smaller: r.taper.deepMm < join.shape.deepMm - 1e-6, join: { ...join, on: r.taper.on } });
          showPlug(step.part, shown);
        }
        return void set({ tried: true });
      }
      if ('taper' in step) return noTaper(line, r, mine);
      if (!r.thin && (await alongEdge(line, mine))) return;
      hidePreview(false);
      set({ plug: null, smaller: false, problem: refused(line, r.message, r.stretch) });
    }, () => undefined);
  }, TRY_AFTER_MS);
}
/**
 * A taper that cannot be made along this line. Chosen by hand it says so and waits. Else, round an uneven line, the cut goes along the whole edge of what
 * is inside it, which has a taper and a flat face of its own where the part comes straight off; and else another connector takes its place.
 */
async function noTaper(line: Vec3[], r: Extract<CutTried, { ok: false }>, mine: number): Promise<void> {
  const { join, cut } = get();
  if (!join || !cut) return;
  if (!r.thin && !join.by) {
    if (!cut.flat && (await alongEdge(line, mine))) return;
    const next = await withRoomFor(cut, { ...join, on: 'body' }), other = edged(next) ? { ...next, kind: 'none' as const } : next;
    if (mine !== asked) return;
    set({ join: other, working: null });
    return preview(mine);
  }
  hidePreview(false);
  set({ working: null, plug: null, smaller: false, problem: r.thin ? refused(line, r.message, r.stretch) : { text: 'A side that slides in has no room here. Make it less deep, put it on the other side, or choose another connector.' } });
}
const showPlug = (part: string, r: PlugShown): void => showShapes(part, r);
function showShapes(part: string, r: Pick<PlugShown, 'face'> & Partial<Pick<PlugShown, 'hole' | 'plug'>>): void {
  const shape = (kind: 'face' | 'plug' | 'hole', { positions, indices }: { positions: Float32Array; indices: Uint32Array }) => ({ kind, parts: [part], positions, indices });
  useModel.setState({ joinShown: { of: toolCut.of!, near: [part], ask: { kind: 'none' } as JoinAsk, live: true, stopped: false, on: null, shapes: [shape('face', r.face), ...(r.hole ? [shape('hole', r.hole)] : []), ...(r.plug ? [shape('plug', r.plug)] : [])] } });
}
function hidePreview(off = true): void {
  if (toolCut.of) hideJoin(toolCut.of);
  if (off) Object.assign(toolCut, { of: null, face: null, keep: null });
}
/** The connector as asked for, one step to take back. */
export function changeJoin(change: Partial<ToolJoin>): void {
  const { join } = get();
  if (!join) return;
  joins = { past: [...joins.past, { join, dots: dotsPast() }], future: [] };
  again = null;
  const { dotEdit } = model();
  if (dotEdit?.future.length) own(() => useModel.setState({ dotEdit: { ...dotEdit, future: [] } }));
  // The numbers of one connector are not those of another.
  putJoin({ ...join, by: true, ...(change.kind && change.kind !== join.kind && { tune: {} }), ...change });
}
function putJoin(join: ToolJoin): void {
  const { cut, line, area } = get();
  hidePreview(false);
  toolCut.of = `${TOOL_CUT}${asked + 1}`;
  set({ join, problem: null });
  // The cut had gone along the whole edge meanwhile: the one along the line is worked out again, with this connector.
  if (!cut && line && area) return void plan(line);
  // A model closed meanwhile closed the tool too: what fails after that is said nowhere.
  void preview().catch((e: unknown) => { if (toolOpen()) set({ working: null, problem: { text: wordsOf(e) } }); });
}
/** The plug as a slider of it stands, before it is let go. */
let sliding: EdgeTaperShape | null = null, slides = false;
export async function slidePlug(change: Partial<EdgeTaperShape>): Promise<void> {
  const { part, line, way, join } = get();
  if (!part || !line || !join) return;
  sliding = { ...join.shape, ...change };
  if (slides) return;
  slides = true;
  try {
    while (sliding) {
      const shape: EdgeTaperShape = sliding, mine = asked;
      sliding = null;
      const r = await plugOf(part, line, way, shape, join.on);
      if (mine !== asked) return;
      if (r.ok) showPlug(part, r);
    }
  } catch { /* shown when it is let go */ } finally { slides = false; }
}
const keepTune = (change: { [K in keyof Tune]: Tune[K] | undefined }): void => {
  const { join } = get();
  if (join) changeJoin({ tune: Object.fromEntries(Object.entries({ ...join.tune, ...change }).filter(([, v]) => v !== undefined)) as Tune });
};
/** The dots go where a level cut through their middle meets the skin. */
export async function flatten(): Promise<void> {
  const { part } = get(), plane = model().dots?.seam?.plane, mine = ++asked;
  if (!part || !plane) return;
  set({ working: 'Working out the cut…', problem: null });
  try {
    const { dots } = await askModel((a) => a.planDots(part, { plane }));
    if (mine === asked) { flatDots = true; own(() => putDots(part, dots)); }
  } catch (e) {
    if (mine === asked) set({ working: null, problem: { text: wordsOf(e) } });
  }
}

/* ------------------------------------------------------------------ Cut, and what comes after */

async function cutNow(): Promise<void> {
  const s = get(), { part, line, cut, join, kind, picked } = s, m = model();
  if (s.area) return cutArea(s, s.area);
  if (!part || !line || !cut || !join) return;
  const round: Before = { tool: s, kept: keptNow(), clicks, joins, flat: flatDots }, chosen = (m.places ?? []).filter((p) => !m.kept.includes(p.id));
  const toolStep = stepNow();
  const step: CutStep = toolStep ?? { part, plane: m.plane!, at: chosen.length === m.places!.length ? null : chosen.map(({ centre, areaMm2, reachMm }) => ({ centre, areaMm2, reachMm })) };
  noTry();
  // What is still being worked out for the check comes too late now.
  const mine = ++asked;
  set({ working: 'Cutting…', problem: null });
  const request = { since: performance.now(), ...(toolStep && !s.tried && { check: askOf(toolStep) }) };
  ours++;
  try {
    const r = await cutWith(step, m.places?.length ?? 0, edged(join) ? null : (piece, body) => { const on = join.on === 'body' ? body : piece; return { ...choiceFor(join.kind, on, join.tune), ...(join.kind === 'peg' && { on }) }; }, request);
    if (!toolOpen()) return;
    if (!r) return backTo(round, model().problem ?? 'The cut could not be made. Move the line a little.');
    if ('places' in r) return backTo(round, `Looked at closely, the cut goes through ${r.places.length} places. Move it a little. Nothing was cut.`);
    hidePreview();
    rounds.push({ ...round, made: r });
    forgetSteps();
    const name = picked?.areas[0]?.name;
    if (name) nameFromCut(r.piece, freeName(name, r.piece));
    set({ ...FRESH, step: 'done', made: r });
    // The rest is looked over meanwhile, for the next one.
    if (kind === 'click') { set({ part: r.body }); look(r.body); }
  } catch (e) {
    if (!(e instanceof RefusedCut)) throw e;
    if (mine !== asked || !toolOpen()) return;
    const r = e.why;
    if (toolStep && 'taper' in toolStep) {
      await noTaper(line, r, mine);
      // Cut was pressed before the taper was tried: another connector stands there now, and nothing was cut. Not without a word.
      const now = get(), kind = now.join?.kind;
      if (toolOpen() && now.step === 'check' && !now.area && !now.problem && kind && kind !== 'taper') toast(`A side that slides in has no room here, so nothing was cut yet. ${kind === 'none' ? 'Without a connector it can be cut' : `It can have a ${kind === 'pin' ? 'round pin' : 'peg'}`}: look at it, then press Cut again.`);
      return;
    }
    if (!r.thin && (await alongEdge(line, mine))) return;
    hidePreview(false);
    set({ working: null, plug: null, smaller: false, problem: refused(line, r.message, r.stretch) });
  } finally { ours--; }
}
/** Whether the lines lie apart everywhere, so that what is inside them does not touch. */
const linesApart = (lines: readonly (readonly Vec3[])[]): boolean => lines.every((a, i) => lines.slice(i + 1).every((b) => a.every((p) => b.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) >= D.cutTools.apartMm))));
/**
 * Several places that were clicked at once, each with one line round it and none beside another, as both arms: each gets the joint it would get alone, a taper from its
 * seam and a flat face, where the cut along their whole edge left them nearly flat (found 2027-01-01). One step to undo. Null, with everything as it was, where one
 * of them has no room for it: then they come off along their whole edge as before.
 */
async function taperEach(s: CutTool, since: number): Promise<Done | null> {
  const part = s.part!, areas = s.picked?.areas ?? [], lines = areas.flatMap(({ line }) => (line ? [line] : []));
  if (s.kind !== 'click' || !s.area?.hold || s.strokes.length || areas.length < 2 || lines.length < areas.length || !linesApart(lines)) return null;
  const tapers: TaperStep['taper'][] = [], { future } = model(), mine = asked;
  for (const { line, way } of areas) {
    const cut = await askModel((a) => a.cutLine(part, line!.map(rounded), way) as Promise<CutLine | CutLineFailed>);
    if (!toolOpen() || mine !== asked || !cut.ok) return null;
    tapers.push({ line: cut.level ?? cut.line ?? line!.map(rounded), way: cut.flat ? cut.plane.normal : cut.way, on: 'part', shape: taperShape(), sizes: taperSizes() });
  }
  let body = part, cuts = 0;
  const pieces: string[] = [], undone = (): void => { for (; cuts; cuts--) own(() => stepModel('past')); own(() => useModel.setState({ future })); };
  /** On the part, or where that has no room on the body; each is tried where Stop ends it. */
  const cutOne = async (taper: TaperStep['taper'], i: number): Promise<{ piece: string; body: string } | null> => {
    for (const on of ['part', 'body'] as const) try {
      const step = { ...taper, on }, r = await cutWith({ part: body, taper: step }, 0, null, { since, check: { taper: step }, ...(i > 0 && { also: true as const }), ...(i === tapers.length - 1 && { last: true as const }) });
      return r && !('places' in r) ? r : null;
    } catch (e) {
      if (!(e instanceof RefusedCut)) throw e;
    }
    return null;
  };
  try {
    for (const [i, taper] of tapers.entries()) {
      const r = await cutOne(taper, i);
      if (!toolOpen()) return null;
      if (!r) { undone(); return null; }
      cuts++;
      pieces.push(r.piece);
      body = r.body;
    }
  } catch (e) {
    if (toolOpen()) undone();
    throw e;
  }
  for (const [i, { name }] of areas.entries()) if (name) nameFromCut(pieces[i]!, freeName(name, pieces[i]!));
  const [piece, ...others] = pieces;
  return { piece: piece!, body, others };
}
/** The cut along a whole edge: with a connector, else without one, and last as it is cut, as a part of a plan is. */
async function cutArea(s: CutTool, area: ToolArea): Promise<void> {
  const part = s.part!, round: Before = { tool: s, kept: keptNow(), clicks, joins, flat: flatDots };
  noTry();
  asked++;
  set({ working: 'Working out where to cut\u2026', problem: null });
  ours++;
  try {
    const since = performance.now(), each = await taperEach(s, since);
    if (!toolOpen()) return;
    let r: Awaited<ReturnType<typeof cutWith>> = null;
    if (!each) for (const [i, tried] of planTries(part, area.text, area.hold ? 'auto' : 'none', model().pegs.gapMm).entries()) {
      const whole = i ? tried : { ...tried, whole: 2 as const }, step = area.line?.length && tried.cleanup !== undefined ? { ...whole, line: area.line } : whole;
      r = await cutWith(step, 0, null, { since });
      if (!toolOpen()) return;
      if (r) break;
    }
    if (!each && (!r || 'places' in r)) {
      const why = model().problem;
      backTo(round, why ?? 'The cut could not be made. Choose a little more or less.');
      if (area.front) set({ problem: { text: 'It cannot be cut cleanly behind it. Take the part in front off first, then draw this line again.', fix: 'front' } });
      return;
    }
    hidePreview();
    const made = each ?? nameArea(s, (r as { piece: string }).piece, (r as { body: string }).body);
    rounds.push({ ...round, made });
    forgetSteps();
    set({ ...FRESH, step: 'done', made });
    useModel.setState({ selected: made.piece });
    if (s.kind === 'click') { set({ part: made.body }); look(made.body); }
  } finally { ours--; }
}
/** Each piece gets the name of the place it was clicked on: places that touch are one piece, and what else came loose is none of them. */
function nameArea(s: CutTool, largest: string, body: string): Done {
  const pieces = model().now.parts.filter((p) => p.key !== body && p.key.startsWith(`${s.part!}.`)), had: string[] = [];
  for (const { at, name } of s.kind === 'click' ? s.picked?.areas ?? [] : []) {
    const near = (p: (typeof pieces)[number]): number => { const q = p.shape.positions; let d = Infinity; for (let i = 0; i < q.length; i += 3) d = Math.min(d, (q[i]! - at[0]) ** 2 + (q[i + 1]! - at[1]) ** 2 + (q[i + 2]! - at[2]) ** 2); return d; };
    const far = pieces.map(near), piece = pieces[far.indexOf(Math.min(...far))];
    if (!piece || had.includes(piece.key)) continue;
    had.push(piece.key);
    if (name) nameFromCut(piece.key, freeName(name, piece.key));
  }
  // Of a drawn line what is inside it comes first (`.1`); a larger lump may have come loose from the rest.
  const [piece = pieces.find((p) => p.key === `${s.part!}.1`)?.key ?? largest, ...others] = had;
  return { piece, body, ...(others.length && { others }) };
}
/** A name that no other part has. */
function freeName(name: string, key: string): string {
  const s = model(), used = new Set(s.now.parts.filter((p) => p.key !== key).map((p) => partNamed(s, p)));
  for (let i = 1; ; i++) if (!used.has(i === 1 ? name : `${name} ${i}`)) return i === 1 ? name : `${name} ${i}`;
}
/** The tool as it was before a cut. */
function backTo(round: Before, problem: string | null = null): void {
  ({ clicks, joins, flat: flatDots } = round);
  const { tool, kept } = round, mine = ++asked;
  // The line comes back as it was, and so does what was worked out from it.
  restoring = true;
  try { own(() => { clearWork({ selected: tool.part }); useModel.setState({ ...kept, problem: null }); }); } finally { restoring = false; }
  set({ ...tool, working: null, problem: null, looked: get().looked && get().part === tool.part });
  toolCut.of = `${TOOL_CUT}${mine}`;
  if (tool.kind === 'click' && !get().looked) look(tool.part!);
  void preview(mine).then(() => { if (problem && mine === asked) set({ problem: { text: problem, ...(canFlatten() && { fix: 'flat' as const }) } }); }, () => undefined);
}
/** On with what is left, in the same tool. */
export function another(): void {
  const { kind, made } = get(), steps = rounds;
  if (!kind || !made) return;
  begin(kind, made.body);
  rounds = steps;
}

/* ------------------------------------------------------------------ back and forth */

/** The dots go a step back or forth; that comes in its turn, after what is still being done to them. */
let stepping = 0;
const stepDots = (go: () => void): void => { stepping++; go(); void dotsDone().finally(() => stepping--); };
const dotsPast = (): number => { const { dots, dotEdit } = model(); return dotEdit && dots && dotEdit.of === dots.points ? dotEdit.past.length : 0; };
/** Whether there is a step to take back, or to make again. */
export function toolSteps(s: CutTool, m: ReturnType<typeof model>): { back: boolean; forth: boolean } {
  if (m.busy) return { back: false, forth: false };
  const dots = dotSteps(m);
  if (s.step === 'done') return { back: rounds.length > 0, forth: !!m.future.at(-1)?.partChoice };
  if (s.step === 'check') return { back: true, forth: dots.forth || joins.future.length > 0 || !!again };
  return { back: (s.kind === 'click' ? clicks.past.length > 0 : dots.back) || rounds.length > 0, forth: s.kind === 'click' ? clicks.future.length > 0 : dots.forth };
}
export function undoTool(): boolean {
  const s = get();
  if (!s.kind) return false;
  if (model().busy) return true;
  if (s.step === 'done') {
    if (model().past.at(-1)?.partChoice) { stepModel('past'); return true; }
    const round = rounds.pop();
    if (!round || !s.made) return true;
    const names = [s.made.piece, ...(s.made.others ?? [])].flatMap((k): [string, string][] => { const name = model().names[k]; return name ? [[k, name]] : []; });
    own(() => stepModel('past'));
    backTo(round);
    again = { made: s.made, names };
  } else if (s.step === 'check') {
    const last = joins.past.at(-1);
    if (last && dotsPast() <= last.dots) {
      joins = { past: joins.past.slice(0, -1), future: [...joins.future, { join: s.join!, dots: last.dots }] };
      putJoin(last.join);
    } else if (dotsPast() && dotSteps(model()).back) stepDots(undoDots);
    else back();
  } else if (s.kind === 'click' && clicks.past.length) {
    const was = clicks.past.at(-1)!;
    clicks = { past: clicks.past.slice(0, -1), future: [...clicks.future, { points: s.points, strokes: s.strokes }] };
    sized = null;
    void choose(was, false);
  } else if (s.kind !== 'click' && dotSteps(model()).back) stepDots(undoDots);
  else if (rounds.length) {
    // Nothing done here yet: back to the cut before.
    const { made } = rounds.at(-1)!;
    const steps = rounds;
    begin(s.kind, made.body);
    rounds = steps;
    own(() => clearWork({ selected: made.piece }));
    set({ step: 'done', made });
  }
  return true;
}
export function redoTool(): boolean {
  const s = get();
  if (!s.kind) return false;
  if (model().busy) return true;
  if (s.step === 'done' && model().future.at(-1)?.partChoice) stepModel('future');
  else if (s.step === 'check') {
    const next = joins.future.at(-1);
    if (next && !(dotSteps(model()).forth && dotsPast() < next.dots)) {
      joins = { past: [...joins.past, { join: s.join!, dots: next.dots }], future: joins.future.slice(0, -1) };
      putJoin(next.join);
    } else if (dotSteps(model()).forth) stepDots(redoDots);
    else if (again) {
      const { made, names } = again, round: Round = { tool: s, kept: keptNow(), clicks, joins, flat: flatDots, made };
      hidePreview();
      own(() => stepModel('future'));
      for (const [key, name] of names) nameFromCut(key, name);
      own(() => useModel.setState({ selected: made.piece }));
      rounds.push(round);
      forgetSteps();
      asked++;
      set({ ...FRESH, step: 'done', made });
      if (s.kind === 'click') { set({ part: made.body }); look(made.body); }
    }
  } else if (s.step === 'choose' && s.kind === 'click' && clicks.future.length) {
    const next = clicks.future.at(-1)!;
    clicks = { past: [...clicks.past, { points: s.points, strokes: s.strokes }], future: clicks.future.slice(0, -1) };
    void choose(next, false);
  } else if (s.step === 'choose' && s.kind !== 'click') stepDots(redoDots);
  return true;
}
/** From the check to step one; what was corrected is kept for when nothing else is chosen. */
function back(): void {
  const { kind, part, points, strokes } = get();
  asked++;
  hidePreview();
  if (kind === 'click') { left = { points, strokes, kept: keptNow() }; own(() => clearWork({ selected: part })); }
  set({ step: 'choose', working: null, problem: null, cut: null, area: null, plug: null });
  if (kind === 'draw') openDots();
}
/** Escape and Cancel: one step back, out of the tool from the first. */
export function cancelTool(): boolean {
  if (stopHandCut()) return true;
  const s = get(), m = model();
  if (!s.kind) return false;
  if (m.busy) return true;
  if (s.asking) set({ asking: false });
  else if (s.step === 'done') closeTool();
  else if (s.step === 'check') back();
  else if ((s.kind === 'click' ? s.points.length + s.strokes.length : (m.dots?.points.length ?? 0)) >= 3) set({ asking: true });
  else closeTool();
  return true;
}
Object.assign(overModel, { plan: () => get().plan?.state ?? null, cancel: cancelTool, undo: undoTool, redo: redoTool, enter: () => { if (!toolOpen()) return false; goOn(); return true; } });
// For tests, on the dev server only: what the tool has now.
if (import.meta.env.DEV && typeof window !== 'undefined') (window.__charmStudio ??= {}).cutTool = useCutTool;

useModel.subscribe((m, was) => {
  const s = get();
  if (!s.kind) return;
  if (m.phase !== 'open') return closeTool();
  // Changed from elsewhere, by an assistant or another window: what the tool had is no longer there.
  if (!ours && m.now !== was.now) return closeTool();
  if (m.dots === was.dots) return;
  // The dots were changed, not stepped through: what was taken back before is not made again.
  if (!ours && !stepping && was.dots && m.dots && m.dots.points !== was.dots.points) { joins = { ...joins, future: [] }; again = null; }
  if (s.kind === 'draw' && s.step === 'choose' && m.dots?.closed) set({ step: 'check', part: m.dots.part, way: null, working: 'Working out the cut…', problem: null, asking: false });
  if (s.kind === 'draw' && s.step === 'check' && m.dots && !m.dots.closed) { asked++; hidePreview(); return set({ step: 'choose', working: null, problem: null, cut: null, area: null, plug: null }); }
  if (restoring || get().step !== 'check' || s.kind === 'straight' || !m.dots?.seam || m.dots.seam === was.dots?.seam) return;
  checkSeam();
});
