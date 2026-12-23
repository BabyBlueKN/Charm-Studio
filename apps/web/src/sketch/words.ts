/** What the drawing window says, in plain words (docs/design/FRIENDLY_UI.md, SKETCH_WORKSPACE.md). */
import { drawnRules, sketchProfile, solveSketch, type Constraint, type ConstraintKind, type DrawnShape, type RuleName, type SketchData, type SolveResult } from '@charm-studio/sketch';

export const RULE_WORDS: Record<ConstraintKind, string> = {
  coincident: 'Join the points',
  horizontal: 'Level',
  vertical: 'Upright',
  fixed: 'Pin it here',
  distance: 'Length',
  distanceX: 'Distance across',
  distanceY: 'Distance up',
  radius: 'Radius',
  equal: 'Same size',
  parallel: 'Side by side',
  perpendicular: 'Square corner',
  angle: 'Angle',
  pointOnLine: 'Point on the line',
  pointOnCircle: 'Point on the circle',
  tangent: 'Smooth join',
};

/** The same rules by what they do to what is chosen. */
export const RULE_NAMES: Record<RuleName, string> = {
  sameLength: 'Same length',
  sameSize: RULE_WORDS.equal,
  sideBySide: RULE_WORDS.parallel,
  squareCorner: RULE_WORDS.perpendicular,
  level: RULE_WORDS.horizontal,
  upright: RULE_WORDS.vertical,
  sameMiddle: 'Same middle',
  mirror: 'Mirror image',
  smooth: RULE_WORDS.tangent,
  onLine: RULE_WORDS.pointOnLine,
  onCircle: RULE_WORDS.pointOnCircle,
  join: RULE_WORDS.coincident,
  pin: 'Pinned here',
};

/** What a rule of the drawing is called. */
export function ruleName(s: SketchData, c: Constraint): string {
  if (c.kind === 'equal') return s.entities.find((e) => e.id === c.e1)?.kind === 'line' ? RULE_NAMES.sameLength : RULE_NAMES.sameSize;
  const r = drawnRules(s).find((k) => k.ids.length === 1 && k.ids[0] === c.id);
  return r ? RULE_NAMES[r.name] : c.kind === 'distanceY' && !c.value ? RULE_NAMES.level : c.kind === 'distanceX' && !c.value ? RULE_NAMES.upright : RULE_WORDS[c.kind];
}

export const CLASH = 'The sizes and rules do not go together. Take one away under More.';

/** Why a size or rule was not taken. `other` is the typed size in the way, `rule` the rule; `way` another way out. */
export const clashText = (asked: string, other: string | null, way: string | null = null, rule: string | null = null): string =>
  other ? `${asked} does not go with the ${other} you typed. Nothing was changed.`
    : rule ? `${asked} does not go with the rule “${rule}”. Nothing was changed.`
      : `${asked} does not go with the rules of this drawing. Nothing was changed. ${way ?? 'The rules are under More.'}`;

/** A problem of the profile, as someone who draws would say it. */
export function plainProblem(issue: string): string {
  if (issue.includes('more than two')) return 'Three or more lines meet at one corner. A shape has two at each corner.';
  if (issue.includes('no area')) return 'A shape has nothing inside: its lines lie on each other or cross.';
  if (issue.includes('crosses itself')) return 'The lines of a shape cross each other.';
  if (issue.includes('touch or overlap')) return 'Two shapes touch or overlap. Keep a gap between them, or draw them as one.';
  if (issue === 'Some lines do not close.') return 'Not closed yet.';
  return issue;
}

export interface SketchState {
  text: string;
  tone: 'none' | 'ok' | 'warn' | 'error';
  /** A line is open where a closed shape is wanted. */
  open: boolean;
}

/** One line about the drawing. For a path an open line is what is wanted. */
export function describeSketch(s: SketchData, r: SolveResult = solveSketch(s), path = false): SketchState {
  if (r.status === 'invalid') return { text: r.message ?? 'This drawing cannot be read.', tone: 'error', open: false };
  if (r.status === 'conflict') return { text: CLASH, tone: 'error', open: false };
  const p = sketchProfile(r.sketch);
  const shapes = p.regions.length, holes = p.regions.reduce((k, g) => k + g.holes.length, 0), lines = p.chains.length;
  const issue = p.issues[0] ? plainProblem(p.issues[0]) : null;
  const closed = shapes ? `${shapes === 1 ? 'The shape is closed' : `${shapes} closed shapes`}${holes ? `, with ${holes === 1 ? 'a hole' : `${holes} holes`}` : ''}.` : '';
  if (path) {
    if (issue) return { text: issue, tone: 'warn', open: false };
    if (lines + shapes > 1) return { text: 'The path must be one line. This is more than one.', tone: 'warn', open: false };
    return lines + shapes ? { text: shapes ? 'The path is a closed line.' : 'The path is one line.', tone: 'ok', open: false } : { text: 'Nothing drawn yet.', tone: 'none', open: false };
  }
  if (issue && !lines) return { text: `${closed ? `${closed} ` : ''}${issue}`, tone: 'warn', open: false };
  if (lines) return { text: closed ? `${closed} ${lines === 1 ? 'One line is' : `${lines} lines are`} not part of a closed shape.` : 'Not closed yet.', tone: 'warn', open: true };
  return closed ? { text: closed, tone: 'ok', open: false } : { text: 'Nothing drawn yet.', tone: 'none', open: false };
}

/** How much the rules leave open; shown under More only. */
export function freedomWords(dof: number): string {
  return dof === 0 ? 'Nothing can move any more.' : `The drawing can still change in ${dof} ${dof === 1 ? 'way' : 'ways'}.`;
}

/** What the rows of the list of shapes are called. */
export function shapeNames(shapes: ReadonlyArray<Pick<DrawnShape, 'state' | 'circle'>>): string[] {
  const circles = shapes.filter((s) => s.state === 'closed' && s.circle).length;
  let shape = 0, circle = 0;
  return shapes.map((s) => (s.state === 'open' ? 'Not closed yet' : s.state === 'bad' ? 'Lines cross or touch' : s.circle ? (circles > 1 ? `Circle ${++circle}` : 'Circle') : `Shape ${++shape}`));
}
