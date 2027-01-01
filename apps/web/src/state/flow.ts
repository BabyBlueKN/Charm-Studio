/**
 * The cookie-cutter flow (W-13): where the user is on the way from a starting point to an export,
 * read from the document and the kernel results. Nothing is stored: a step is done because the
 * document says so, so undo, redo and opening a file always show the right state.
 */
import { isGluedMount } from '@charm-studio/defaults';
import { setPartsOf, type NodeId, type Project, type StampNode } from '@charm-studio/document';
import type { NodeResult } from '@charm-studio/kernel/browser';
import { joinPieceNotes } from './pieceNotes';
import { CUTTER_MISMATCH, mismatchedCutters, stampsBackwards, wordCheck } from './backwards';
import { thinLinesNote } from './wording';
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
  /** The set the steps describe; null with no stamp, or with several and none chosen (the steps are then about all of them). */
  stamp: StampNode | null;
  cutterId: NodeId | null;
  handleIds: NodeId[];
  steps: FlowStep[];
  issues: FlowIssue[];
  /** There are parts to check and save: one set, all sets while none is chosen, or loose handles and locks. */
  ready: boolean;
  /** The design holds only these, so there is no picture and no cutter to make. */
  loose: Loose | null;
}

export type Loose = 'handles' | 'locks' | 'handles and locks';
/** What a design holds when it is only handles or locks from the Handles page, which belong to no stamp. */
export function looseParts(p: Pick<Project, 'nodes' | 'rootIds'>): Loose | null {
  const kinds = new Set(p.rootIds.map((id) => { const n = p.nodes[id]!; return n.kind === 'lockPart' || (n.kind === 'handle' && !n.stampId) ? n.kind : null; }));
  if (!kinds.size || kinds.has(null)) return null;
  return kinds.size > 1 ? 'handles and locks' : kinds.has('handle') ? 'handles' : 'locks';
}

const LABELS: Record<FlowStepId, string> = { start: 'Start', artwork: 'Artwork', cutter: 'Cutter', check: 'Check', export: 'Export' };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** How many pieces of a stamp's picture have lines too thin to print (`thinLines.ts`). */
export type ThinLines = (n: StampNode) => number;

/** Errors and warnings the kernel reported for these parts, words that would read backwards and pictures with lines too thin to print, errors first. */
export function flowIssues(project: Project, results: ReadonlyMap<NodeId, NodeResult>, ids: readonly NodeId[], thin: ThinLines = () => 0): FlowIssue[] {
  const out: FlowIssue[] = [];
  for (const id of ids) {
    const n = project.nodes[id];
    const r = results.get(id);
    if (!n || !r) continue;
    if (r.error) out.push({ nodeId: id, name: n.name, severity: 'error', message: r.error });
    for (const i of joinPieceNotes(r.issues ?? [])) {
      if (i.severity === 'info') continue;
      out.push({ nodeId: id, name: n.name, severity: i.severity, message: i.message });
    }
    if (n.kind === 'stamp' && mismatchedCutters(project, id).length) out.push({ nodeId: id, name: n.name, severity: 'warning', message: CUTTER_MISMATCH });
    if (n.kind === 'stamp' && stampsBackwards(project, [id]).length) out.push({ nodeId: id, name: n.name, severity: 'warning', message: wordCheck(project, n).message });
    const pieces = n.kind === 'stamp' && !r.error ? thin(n) : 0;
    if (pieces) out.push({ nodeId: id, name: n.name, severity: 'warning', message: thinLinesNote(pieces) });
  }
  return out.sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
}

/** Shown: the part and every group above it are visible (the kernel builds nothing for hidden parts). */
function shown(project: Project, id: NodeId): boolean {
  for (let n = project.nodes[id]; n; n = n.parentId ? project.nodes[n.parentId] : undefined) {
    if (!n.visible) return false;
  }
  return true;
}

/**
 * The flow for the current document. `current` says whether `results` describe this document
 * (false while the kernel is still building after an edit); results that are behind are not used.
 */
export function cookieFlow(project: Project, selection: readonly NodeId[], results: ReadonlyMap<NodeId, NodeResult>, current: boolean, thin?: ThinLines): Flow {
  const nodes = Object.values(project.nodes);
  const stamps = nodes.filter((n): n is StampNode => n.kind === 'stamp');
  const stamp = activeStamp(project, selection);
  const step = (id: FlowStepId, state: FlowState, hint: string): FlowStep => ({ id, label: LABELS[id], state, hint });

  /** The Check and Export steps for these parts, all of them visible. */
  const judge = (required: readonly NodeId[]) => {
    const issues = current ? flowIssues(project, results, required, thin) : [];
    if (current) {
      // A visible part with no geometry and no reported error is still not a part that can be made.
      for (const id of required) {
        if (!results.get(id)?.bounds && !issues.some((i) => i.nodeId === id && i.severity === 'error')) {
          issues.unshift({ nodeId: id, name: project.nodes[id]!.name, severity: 'error', message: 'No geometry was built for this part.' });
        }
      }
      issues.sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
    }
    const errors = issues.filter((i) => i.severity === 'error');
    const warnings = issues.length - errors.length;
    const check = !current
      ? step('check', 'busy', 'Building…')
      : !required.length
        ? step('check', 'off', 'Nothing visible')
        : errors.length
          ? step('check', 'error', plural(errors.length, 'error'))
          : warnings
            ? step('check', 'warn', plural(warnings, 'warning'))
            : step('check', 'done', 'No problems found');
    const exportStep = step('export', 'todo', !current ? 'Building…' : errors.length ? 'Fix the errors first' : !required.length ? 'Nothing visible' : 'Ready');
    const of = (ids: readonly NodeId[]): FlowState => (!current ? 'busy' : ids.some((id) => errors.some((i) => i.nodeId === id)) ? 'error' : 'done');
    return { issues, check, exportStep, of };
  };

  if (!stamp) {
    const none = { stamp: null, cutterId: null, handleIds: [] };
    const loose = looseParts(project);
    if (loose) {
      const { issues, check, exportStep } = judge(project.rootIds.filter((id) => shown(project, id)));
      const label = `${loose[0]!.toUpperCase()}${loose.slice(1)}`;
      return { ...none, issues, ready: true, loose, steps: [{ ...step('start', 'done', plural(project.rootIds.length, 'part')), label }, check, exportStep] };
    }
    if (stamps.length) {
      // No set is chosen for the user; the steps then say how far all of them are.
      const cutters = nodes.filter((n) => n.kind === 'cutter' || n.kind === 'handle').map((n) => n.id);
      const parts = [...stamps.map((n) => n.id), ...cutters], seen = (ids: readonly NodeId[]) => ids.filter((id) => shown(project, id));
      const { issues, check, exportStep, of } = judge(seen(parts));
      const art = seen(stamps.map((n) => n.id)), around = seen(cutters);
      return {
        ...none, issues, ready: true, loose: null,
        steps: [
          step('start', 'done', plural(stamps.length, 'set')),
          step('artwork', art.length ? of(art) : 'off', 'Choose a set'),
          step('cutter', around.length ? of(around) : 'off', 'Choose a set'),
          check, exportStep,
        ],
      };
    }
    return {
      ...none, issues: [], ready: false, loose: null,
      steps: [step('start', 'todo', 'Shape, picture or text'), step('artwork', 'todo', ''), step('cutter', 'todo', ''), step('check', 'todo', ''), step('export', 'todo', '')],
    };
  }

  // Handles made since 2026-12-15 name their stamp; an older one belongs to the only stamp at its level.
  const { cutterIds, handleIds } = setPartsOf(project, stamp.id);
  const alone = stamps.filter((n) => n.parentId === stamp.parentId).length === 1;
  // Hidden parts are not built and not exported (a cutter-only set keeps its stamp hidden).
  const stampShown = shown(project, stamp.id);
  const others = [...cutterIds, ...handleIds].filter((id) => shown(project, id));
  const required = [...(stampShown ? [stamp.id] : []), ...others];

  const { issues, check, exportStep, of } = judge(required);

  const pieces = stamp.artwork.design?.entities.filter((e) => !e.excluded).length;
  const artwork = stampShown
    ? step('artwork', of([stamp.id]), pieces === undefined ? 'Stamp artwork' : plural(pieces, 'piece'))
    : step('artwork', 'off', 'Stamp hidden');
  const hasCutter = cutterIds.length > 0;
  const hasHandle = handleIds.length > 0;
  const handleUnknown = !hasHandle && !alone && nodes.some((n) => n.kind === 'handle' && !n.stampId && !isGluedMount(n.settings.standard) && n.parentId === stamp.parentId);
  const cutterStep = !hasCutter && !hasHandle
    ? step('cutter', 'off', handleUnknown ? 'No cutter' : 'Stamp only')
    : step('cutter', others.length ? of(others) : 'off', !others.length ? 'Hidden' : hasCutter && hasHandle ? 'Cutter and handle' : !hasCutter ? 'Handle, no cutter' : 'Cutter');

  const start = step('start', 'done', stamps.length > 1 ? `1 of ${stamps.length} sets` : 'Set made');
  return { stamp, cutterId: cutterIds[0] ?? null, handleIds, issues, ready: true, loose: null, steps: [start, artwork, cutterStep, check, exportStep] };
}
