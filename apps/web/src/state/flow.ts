/**
 * The cookie-cutter flow (W-13): where the user is on the way from a starting point to an export,
 * read from the document and the kernel results. Nothing is stored: a step is done because the
 * document says so, so undo, redo and opening a file always show the right state.
 */
import type { NodeId, Project, StampNode } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { activeStamp } from './workspace';

export type FlowStepId = 'start' | 'artwork' | 'cutter' | 'check' | 'export';
/** todo: not reached; done: in order; warn: usable, with warnings; error: must be fixed; off: left out on purpose; busy: being built. */
export type FlowState = 'todo' | 'done' | 'warn' | 'error' | 'off' | 'busy';

export interface FlowStep {
  id: FlowStepId;
  label: string;
  state: FlowState;
  /** A few words under the label: what is there, or what is missing. */
  hint: string;
}

export interface FlowIssue {
  nodeId: NodeId;
  name: string;
  severity: 'warning' | 'error';
  message: string;
}

export interface Flow {
  /** The set the steps describe; null with no stamp, or with several and none chosen. */
  stamp: StampNode | null;
  cutterId: NodeId | null;
  handleIds: NodeId[];
  steps: FlowStep[];
  issues: FlowIssue[];
}

const LABELS: Record<FlowStepId, string> = { start: 'Start', artwork: 'Artwork', cutter: 'Cutter and handle', check: 'Check', export: 'Export' };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Errors and warnings the kernel reported for these parts, errors first. */
export function flowIssues(project: Project, results: ReadonlyMap<NodeId, NodeResult>, ids: readonly NodeId[]): FlowIssue[] {
  const out: FlowIssue[] = [];
  for (const id of ids) {
    const n = project.nodes[id];
    const r = results.get(id);
    if (!n || !r) continue;
    if (r.error) out.push({ nodeId: id, name: n.name, severity: 'error', message: r.error });
    for (const i of r.issues ?? []) {
      if (i.severity === 'info') continue;
      out.push({ nodeId: id, name: n.name, severity: i.severity, message: i.message });
    }
  }
  return out.sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
}

/**
 * The flow for the current document. `current` says whether `results` describe this document
 * (false while the kernel is still building after an edit).
 */
export function cookieFlow(project: Project, selection: readonly NodeId[], results: ReadonlyMap<NodeId, NodeResult>, current: boolean): Flow {
  const nodes = Object.values(project.nodes);
  const stamps = nodes.filter((n): n is StampNode => n.kind === 'stamp');
  const stamp = activeStamp(project, selection);
  const step = (id: FlowStepId, state: FlowState, hint: string): FlowStep => ({ id, label: LABELS[id], state, hint });

  if (!stamp) {
    const chosen = stamps.length > 0;
    const wait = chosen ? 'Choose a set' : '';
    return {
      stamp: null, cutterId: null, handleIds: [], issues: [],
      steps: [
        step('start', chosen ? 'done' : 'todo', chosen ? plural(stamps.length, 'set') : 'Shape, picture or text'),
        step('artwork', 'todo', wait), step('cutter', 'todo', wait), step('check', 'todo', wait), step('export', 'todo', wait),
      ],
    };
  }

  const cutter = nodes.find((n) => n.kind === 'cutter' && n.stampId === stamp.id) ?? null;
  // A handle carries no reference to its stamp; the handles beside this stamp belong to its set.
  const handleIds = nodes.filter((n) => n.kind === 'handle' && n.parentId === stamp.parentId).map((n) => n.id);
  const parts = [stamp.id, ...(cutter ? [cutter.id] : []), ...handleIds];
  const issues = flowIssues(project, results, parts);
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.length - errors.length;
  const failed = (id: NodeId) => errors.some((i) => i.nodeId === id);
  const built = (id: NodeId) => current && !!results.get(id)?.bounds;
  const of = (ids: NodeId[]): FlowState => (ids.some(failed) ? 'error' : ids.every(built) ? 'done' : 'busy');

  const pieces = stamp.artwork.design?.entities.filter((e) => !e.excluded).length;
  const artwork = step('artwork', of([stamp.id]), pieces === undefined ? 'Stamp artwork' : plural(pieces, 'piece'));
  const cutterStep = cutter
    ? step('cutter', of([cutter.id, ...handleIds]), handleIds.length ? 'Cutter and handle' : 'Cutter, no handle')
    : step('cutter', handleIds.length ? of(handleIds) : 'off', handleIds.length ? 'Handle, no cutter' : 'Stamp only');
  const check = !current
    ? step('check', 'busy', 'Building…')
    : errors.length
      ? step('check', 'error', plural(errors.length, 'error'))
      : warnings
        ? step('check', 'warn', plural(warnings, 'warning'))
        : step('check', 'done', 'No problems found');
  const exportStep = step('export', 'todo', errors.length ? 'Fix the errors first' : !current ? 'Building…' : 'Ready');

  return { stamp, cutterId: cutter?.id ?? null, handleIds, issues, steps: [step('start', 'done', stamps.length > 1 ? `1 of ${stamps.length} sets` : 'Set made'), artwork, cutterStep, check, exportStep] };
}
