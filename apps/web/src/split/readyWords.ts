/** Get your model ready (CX-62): its settings, its buttons, and what it did, in words. Plain functions, without the app around them. */
import { splitterDefaults } from '@charm-studio/defaults';
import { READY_JOBS, readyPlan, type LightenStage, type MeshIssueKind, type ReadyDone, type ReadyJob, type ReadySizes, type TakenShadow, type ThroughStage } from '@charm-studio/mesh';
import type { Found, Repaired } from './readyJob';
import type { CutStep, ReadyStep } from './recipe';

/** What was chosen for two surfaces that nearly touch: that they are one, or that each is closed by itself. */
export type NearShells = 'join' | 'apart';
/** The settings of now. A step keeps those it was made with, so it is made again the same. */
export function readySizes(shells?: NearShells): ReadySizes {
  const { even, ready: { mend, through, loose, facets, simplifyFrom }, enhance: { creaseDeg, smoothDeg, maxLevels, fits, maxTriangles }, colourLines, alongPicture, lighten, filaments } = splitterDefaults;
  return { mend: { ...mend, thin: { ...mend.thin }, ...(shells && { shells }) }, even: { ...even }, through: { ...through }, loose: { ...loose }, facets: { ...facets, limit: { ...facets.limit } }, enhance: { creaseDeg, smoothDeg, maxLevels, fits, maxTriangles }, colourLines: { ...colourLines, grooves: { ...colourLines.grooves }, shadows: { ...colourLines.shadows }, ownShade: { ...colourLines.ownShade }, details: { ...colourLines.details }, hold: { ...colourLines.hold } }, picture: { ...alongPicture, edged: 1 }, mostColours: filaments.most, simplify: { ...lighten }, simplifyFrom, numbers: 1 };
}

/** The buttons, each with the jobs it does. */
export const READY_BUTTONS = [
  { id: 'smooth', title: 'Smooth and repair', jobs: ['repair', 'through', 'smooth'] },
  { id: 'colours', title: 'Fix colors', jobs: ['picture', 'colours'] },
  { id: 'loose', title: 'Remove loose bits', jobs: ['loose'] },
  { id: 'simplify', title: 'Simplify', jobs: ['simplify'] },
] as const satisfies readonly { id: string; title: string; jobs: readonly ReadyJob[] }[];
export type ReadyButton = (typeof READY_BUTTONS)[number]['id'];

const count = (n: number, one: string, more = `${one}s`): string => `${n.toLocaleString('en')} ${n === 1 ? one : more}`;
const readySteps = (cuts: readonly CutStep[]): ReadyStep[] => cuts.filter((c): c is ReadyStep & CutStep => 'ready' in c);
/** Whether the model was simplified or made lighter already: a second time would move the surface further than it may. */
export const simplified = (cuts: readonly CutStep[]): boolean => cuts.some((c) => 'lighten' in c || ('ready' in c && !!c.ready.done?.simplify));
/** The jobs already done to the model. */
export function readyDone(cuts: readonly CutStep[]): ReadyJob[] {
  const done = readySteps(cuts).map((c) => c.ready.done);
  return READY_JOBS.filter((j) => done.some((d) => d?.[j]) || (j === 'simplify' && simplified(cuts)));
}
/** The shadows that Fix colours cleaned away: each can be put back in Touch up colours. */
export const shadowsTaken = (cuts: readonly CutStep[]): TakenShadow[] => readySteps(cuts).flatMap((c) => c.ready.done?.colours?.shadows ?? []);
/** What the button for all of it would do now. Nothing twice, but for a fault that is still there. */
export const readyToDo = (look: Found, cuts: readonly CutStep[]): ReadyJob[] => readyPlan({ ...look, places: {}, faces: [] }, readyDone(cuts));

const percent = (from: number, to: number): number => Math.round(100 * (1 - to / from));
const moved = (mm: number): string => `nothing moved more than ${Math.max(0.01, Math.ceil(mm * 100 - 1e-6) / 100)} mm`;
/** Before and after, in cm3 with as many digits as it takes to tell the two apart. */
const volumes = (from: number, to: number): string => { const say = (d: number): string[] => [from, to].map((v) => (v / 1000).toFixed(d)), d = [1, 2, 3].find((n) => say(n)[0] !== say(n)[1]) ?? 3; return `${say(d)[0]} to ${say(d)[1]} cm³`; };
/** What one step did, a line for each thing. `from`: the triangles before all of it. */
export function doneLines({ repair, through, loose, smooth, coarse, colours, simplify }: ReadyDone, from?: number): string[] {
  const out: string[] = [];
  if (repair) {
    if (repair.holes) out.push(`Filled ${count(repair.holes, 'hole')}`);
    if (repair.doubled) out.push('Took away surface that was there twice');
    if (repair.turned) out.push('Turned surface that was inside out');
    if (repair.joined) out.push(`Joined ${count(repair.joined + 1, 'piece')} that ran into each other`);
    if (!(repair.holes || repair.doubled || repair.turned || repair.joined)) out.push('Closed small gaps in the surface');
    const { thin }: Repaired = repair;
    if (thin) out.push(`${count(thin, 'very thin triangle')} had to stay where a hole was filled`);
  }
  if (through) {
    if (through.places) out.push(`${count(through.places, 'place')} where the surface went through itself: repaired`);
    if (through.joined) out.push(`Joined ${count(through.joined + 1, 'piece')} that ran into each other`);
  }
  if (loose) {
    if (loose.crumbs) out.push(`Removed ${count(loose.crumbs, 'loose crumb')}`);
    if (loose.hollows) out.push(`Filled ${count(loose.hollows, 'hidden hollow')} inside`);
  }
  if (smooth) {
    if (smooth.places) out.push(`${count(smooth.places, 'rough place')} made smooth`);
    if (smooth.stayed) out.push(`${count(smooth.stayed, 'rough place')} left as ${smooth.stayed === 1 ? 'it was' : 'they were'}: smoothing would have changed the shape there`);
    if (smooth.levels) out.push(`Flat facets made round${smooth.round ? `: ${moved(smooth.round.movedMm)}, volume ${volumes(smooth.round.fromMm3, smooth.round.toMm3)}` : ''}`);
  }
  if (coarse) out.push(`Flat faces left flat: rounded, they would move by up to ${coarse.movedMm.toFixed(1)} mm. Enhance can still do it`);
  if (colours) {
    if (colours.lines) out.push(`${count(colours.lines, 'color line')} made even`);
    if (colours.grooves) out.push(`Colors brought into the groove beside them in ${count(colours.grooves, 'place')}`);
    if (colours.specks) out.push(`${count(colours.specks, 'speck')} of color cleaned away`);
    if (colours.shadows) out.push(`${count(colours.shadows.length, 'shadow')} in folds cleaned away`);
    if (!colours.lines && !colours.specks && !colours.grooves && !colours.shadows) out.push('Blended colors cleaned');
    if (colours.unlaid) out.push('Color lines left as they were: moving them would have folded the surface');
  }
  if (simplify) {
    const less = percent(from ?? simplify.before, simplify.after);
    // The jobs before it made triangles too: only what is fewer than at the start is called fewer.
    out.push(less < 1 ? `Kept light: ${count(simplify.after, 'triangle')}, ${moved(simplify.movedMm)}` : `${less >= 45 && less <= 55 ? 'Half as many triangles' : `${less} % fewer triangles`}, ${moved(simplify.movedMm)}`);
  }
  return out;
}
const NAMES: Record<ReadyJob, string> = { repair: 'repairs', through: 'places where the surface goes through itself', loose: 'loose bits', smooth: 'smoothing', picture: 'colors', colours: 'colors', simplify: 'simplifying' };
const listed = (l: string[]): string => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
/** What was done to the model in all, what it did not need, and what was left as it was. */
export function readyReport(cuts: readonly CutStep[]): { done: string[]; not: string | null; left: string | null } | null {
  const steps = readySteps(cuts).filter((c) => c.ready.done);
  if (!steps.length) return null;
  const asked = new Set(steps.flatMap((c) => c.ready.jobs)), did = readyDone(cuts), left = READY_JOBS.filter((j) => !did.includes(j) && steps.some((c) => c.ready.done!.left?.includes(j)));
  // Only after the button for all of it: it looked for everything.
  const not = steps.some((c) => c.ready.all) ? READY_JOBS.filter((j) => j !== 'through' && j !== 'picture' && !did.includes(j) && !left.includes(j) && !asked.has(j) && !(j === 'repair' && did.includes('through'))) : [];
  const stay = Math.max(0, ...steps.map((c) => c.ready.done!.through?.left ?? 0));
  return {
    done: steps.flatMap((c) => doneLines(c.ready.done!, c.ready.from)),
    not: not.length ? `Not needed: ${listed(not.map((j) => NAMES[j]))}.` : null,
    left: left.length || stay ? `Left as it was, as it could not be changed without harm: ${listed([...(stay ? [`${count(stay, 'place')} where the surface goes through itself`] : []), ...left.map((j) => NAMES[j])])}.` : null,
  };
}

export type ButtonState = { text: string; todo: boolean };
/** What stands beside a button: what there is to do, Done, or Not needed. */
export function buttonState(id: ReadyButton, look: Found, cuts: readonly CutStep[]): ButtonState {
  const done = readyDone(cuts), { jobs } = READY_BUTTONS.find((b) => b.id === id)!, was = (jobs as readonly ReadyJob[]).some((j) => done.includes(j));
  const rest = (text: string): ButtonState => (was ? { text: 'Done', todo: false } : { text, todo: !!text });
  const none: ButtonState = { text: was ? 'Done' : 'Not needed', todo: false };
  if (id === 'smooth') {
    if (!look.sound && !look.mendable) return { text: 'Cannot be repaired here', todo: false };
    if (look.repair) {
      const { holes, joined } = look.repair;
      return { text: holes ? count(holes, 'hole') : joined ? 'Pieces run into each other' : 'Broken surface', todo: true };
    }
    if (look.through) return { text: look.through.places ? `Goes through itself in ${count(look.through.places, 'place')}` : 'Pieces run into each other', todo: true };
    if (!look.smooth) return look.coarse && !was ? { text: 'Flat faces stay flat', todo: false } : none;
    return rest(look.smooth.places ? count(look.smooth.places, 'rough place') : 'Flat facets show');
  }
  if (id === 'colours') return look.colours ? rest(look.colours.lines ? count(look.colours.lines, 'uneven line') : look.colours.grooves ? `${count(look.colours.grooves, 'line')} beside a groove` : look.colours.shadows ? `${count(look.colours.shadows, 'shadow')} in folds` : count(look.colours.specks, 'speck')) : none;
  if (id === 'loose') return look.loose ? rest(count(look.loose.crumbs + look.loose.hollows, 'bit')) : none;
  if (simplified(cuts)) return { text: 'Done', todo: false };
  return look.simplify ? { text: count(look.simplify.triangles, 'triangle'), todo: true } : none;
}
/** Why it is worth doing first, in one sentence for Split it for me; null when there is nothing that would spoil a split. */
export function readyFirst(look: Found | null, cuts: readonly CutStep[]): string | null {
  if (!look) return null;
  // What was tried and left as it was is not asked for again: another press would change nothing. A model that cannot be split as it is still says so.
  const tried = look.sound ? readySteps(cuts).flatMap((c) => c.ready.done?.left ?? []) : [], todo = readyToDo(look, cuts).filter((j) => !tried.includes(j)), what = [...(todo.includes('repair') || (!look.sound && todo.includes('through')) ? ['faults to repair'] : todo.includes('through') ? ['places where it goes through itself'] : []), ...(todo.includes('loose') ? ['loose bits'] : []), ...(todo.includes('smooth') ? [look.smooth!.facets ? 'flat facets' : 'rough places'] : []), ...(todo.includes('colours') ? ['uneven color lines'] : [])];
  if (!what.length) return null;
  return `This model has ${listed(what)}. ${look.sound ? 'It splits better when it is made ready first.' : 'It has to be made ready before it can be split.'}`;
}
const STAGES: Record<ReadyJob, string> = { repair: 'Repairing the surface…', through: 'Repairing where the surface goes through itself…', loose: 'Removing loose bits…', smooth: 'Making rough places smooth…', picture: 'Making the color lines even…', colours: 'Making the color lines even…', simplify: 'Simplifying…' };
const THROUGH: Record<ThroughStage, string> = { looking: 'finding the places', cutting: 'cutting along the line', checking: 'checking the result' };
export const readyStage = (job: ReadyJob, pass?: number, stage?: LightenStage | ThroughStage): string => (job === 'through' && stage ? `Repairing where the surface goes through itself: ${THROUGH[stage as ThroughStage]}…` : stage ? `Simplifying, pass ${pass}: ${{ joining: 'joining triangles', measuring: 'measuring how far the surface moved', checking: 'checking the result' }[stage as LightenStage]}…` : STAGES[job]);

/** Why a model was not repaired. */
export const CANNOT_WORDS = {
  'near-shells': 'Two open surfaces nearly touch here. Are they one surface with a crack, or two pieces?',
  other: 'This model could not be repaired here.',
} as const satisfies Record<NonNullable<Found['finding']> | 'other', string>;

/** How many edges of the model have a fault. */
export const faultyEdgeCount = (health: { issues: readonly { kind: MeshIssueKind; count: number }[] } | null): number => (health?.issues ?? []).reduce((n, i) => (i.kind === 'open' || i.kind === 'non-manifold' || i.kind === 'flipped' ? n + i.count : n), 0);

/** What each fault is, for someone who does not know the words, and whether the app gets past it. */
export const FAULT_WORDS: Record<MeshIssueKind, { what: string; blocks: boolean }> = {
  'bad-numbers': { what: 'Damaged numbers in the file', blocks: true },
  open: { what: 'Holes or gaps in the surface', blocks: true },
  'non-manifold': { what: 'Surfaces that meet in a way no real object can', blocks: true },
  flipped: { what: 'Surface turned inside out', blocks: true },
  duplicates: { what: 'Surface that is there twice', blocks: true },
  'inside-out': { what: 'Pieces that are inside out', blocks: true },
  flat: { what: 'Pieces with no thickness', blocks: true },
  'overlapping-shells': { what: 'Pieces that run into each other', blocks: true },
  'self-intersecting': { what: 'Surface that passes through itself', blocks: false },
};
