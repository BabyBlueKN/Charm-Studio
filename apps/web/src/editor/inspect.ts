/**
 * Inspect & Repair (offline): finds problems in a relief draft and proposes fixes with the editor's
 * own commands. Nothing here changes geometry by itself. Each finding names the features, says why,
 * and carries one action:
 * - `exclude`: leave the features out of the stamp (restorable with Include);
 * - `fillHoles`: fill a hollow feature's inner outlines so it becomes one cavity (erases artwork, so
 *   it is never pre-checked);
 * - `select`: select the features and point to the reviewed command that fixes them (Reinforce,
 *   Clean outlines, text editing, or a design decision); those commands keep their own reviews.
 * Accepted `exclude` and `fillHoles` findings are applied together as one revisioned, undoable edit.
 */
import { offset, ringArea } from '@charm-studio/contours';
import type { ReliefArtwork, ReliefContour, ReliefEntity, ReliefPreview } from '@charm-studio/document';
import { fillHoles, setExcluded } from './artworkTree';

export type RepairAction = 'exclude' | 'fillHoles' | 'select';
export type FindingKind = 'fragment' | 'thin' | 'hollowHoles' | 'geometry' | 'slit' | 'decision';

export interface Finding {
  /** Stable within one draft: kind plus the features it covers. */
  id: string;
  kind: FindingKind;
  entityIds: string[];
  message: string;
  action: RepairAction;
  /** For `select`: the command or decision that resolves it. */
  next?: string;
  /** The action erases artwork (not just a treatment or exclusion change). */
  destructive: boolean;
  /** Pre-checked in the review: only non-destructive, restorable actions. */
  suggested: boolean;
}

export interface InspectOptions {
  /** Minimum crown width (mm): features narrower everywhere cannot press a line. */
  minCrownMm: number;
  /** Too-thin features smaller than this (mm²) are fragments to exclude rather than reinforce. */
  fragmentMm2?: number;
  /** The kernel preview of this exact draft, when available (whole design, not one feature). */
  preview?: ReliefPreview;
}

const ring = (c: ReliefContour): [number, number][] => c.segments.map((s) => [s.start[0], s.start[1]]);
const netArea = (e: ReliefEntity) => Math.abs(ringArea(ring(e.outer))) - e.holes.reduce((t, h) => t + Math.abs(ringArea(ring(h))), 0);
const mm2 = (v: number) => (v < 10 ? v.toFixed(2) : v.toFixed(0));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const name = (e: ReliefEntity) => e.source?.label ? `"${e.source.label}"` : e.text ? `text "${e.text.spec.content}"` : `feature ${e.id}`;

/** Inspect a draft. Findings are ordered: geometry blockers first, then repairs, then decisions. */
export function inspectDraft(draft: ReliefArtwork, o: InspectOptions): Finding[] {
  if (!(o.minCrownMm > 0)) throw new Error('The minimum crown width must be positive');
  const fragmentMm2 = o.fragmentMm2 ?? 4 * o.minCrownMm * o.minCrownMm;
  const byId = new Map(draft.entities.map((e) => [e.id, e]));
  const hollow = new Set(draft.treatments.filter((t) => t.mode === 'hollow').map((t) => t.id));
  const out: Finding[] = [];
  const add = (f: Omit<Finding, 'id'>) => out.push({ ...f, id: `${f.kind}:${f.entityIds.join(',')}` });

  // Kernel geometry issues tied to a feature (whole-design preview of this draft only).
  const seen = new Set<string>();
  for (const i of o.preview?.issues ?? []) {
    const e = i.entityId ? byId.get(i.entityId) : undefined;
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id);
    add({ kind: 'geometry', entityIds: [e.id], message: `${name(e)}: ${i.message}`, action: 'select',
      next: 'Review the marked spot; Clean outlines, Reinforce or Exclude may resolve it', destructive: false, suggested: false });
  }

  const included = draft.entities.filter((e) => !e.excluded);
  // A hollow rim needs one solid outline: inner outlines must be filled (or the feature changed).
  for (const e of included) {
    if (!hollow.has(e.treatmentId) || !e.holes.length) continue;
    const lost = e.holes.reduce((t, h) => t + Math.abs(ringArea(ring(h))), 0);
    const base = `${name(e)} is a hollow cavity with ${plural(e.holes.length, 'inner outline')} (${mm2(lost)} mm²); a cavity needs one solid outline.`;
    if (e.locked) add({ kind: 'hollowHoles', entityIds: [e.id], message: `${base} It is locked.`, action: 'select', next: 'Unlock it, or change its treatment', destructive: false, suggested: false });
    else if (e.text) add({ kind: 'hollowHoles', entityIds: [e.id], message: base, action: 'select', next: 'Convert to outlines first, or give the text a raised treatment', destructive: false, suggested: false });
    else add({ kind: 'hollowHoles', entityIds: [e.id], message: `${base} Filling erases the inner artwork.`, action: 'fillHoles', destructive: true, suggested: false });
  }

  // Narrower than the crown everywhere: cannot press a line. Small ones are fragments.
  const fragments: string[] = [];
  for (const e of included) {
    if (offset([{ outer: ring(e.outer), holes: e.holes.map(ring) }], -o.minCrownMm / 2).length) continue;
    const a = netArea(e);
    if (e.locked) add({ kind: 'thin', entityIds: [e.id], message: `${name(e)} is narrower than ${o.minCrownMm} mm everywhere (${mm2(a)} mm²) and locked.`, action: 'select', next: 'Unlock it to reinforce or exclude it', destructive: false, suggested: false });
    else if (e.text) add({ kind: 'thin', entityIds: [e.id], message: `Part of ${name(e)} is narrower than ${o.minCrownMm} mm everywhere.`, action: 'select', next: 'Edit the text: larger letters or a bolder font', destructive: false, suggested: false });
    else if (a < fragmentMm2) fragments.push(e.id);
    else add({ kind: 'thin', entityIds: [e.id], message: `${name(e)} is narrower than ${o.minCrownMm} mm everywhere (${mm2(a)} mm²).`, action: 'select', next: 'Reinforce (reviewed), or Exclude', destructive: false, suggested: false });
  }
  if (fragments.length) {
    const a = fragments.reduce((t, k) => t + netArea(byId.get(k)!), 0);
    add({ kind: 'fragment', entityIds: fragments, message: `${plural(fragments.length, 'small fragment')} under ${mm2(fragmentMm2)} mm² and narrower than ${o.minCrownMm} mm (${mm2(a)} mm² in all) would not press cleanly.`,
      action: 'exclude', destructive: false, suggested: true });
  }

  // Wall runs from the kernel's local draft review (review mode only).
  const runs = o.preview?.draftRuns ?? [];
  const group = (pick: (r: (typeof runs)[number]) => boolean) => {
    const m = new Map<string, number>();
    for (const r of runs) if (pick(r) && byId.has(r.entityId)) m.set(r.entityId, (m.get(r.entityId) ?? 0) + 1);
    return m;
  };
  const slit = (r: (typeof runs)[number]) => r.kind === 'reduced' && /opening would close/.test(r.cause);
  for (const [id, n] of group(slit)) {
    const e = byId.get(id)!;
    add({ kind: 'slit', entityIds: [id], message: `${name(e)} has ${plural(n, 'opening')} that would close at full draft.`, action: 'select',
      next: e.text ? 'Edit the text (spacing or size), or accept the reduced walls' : 'Clean outlines… closes slits and keeps 5° walls; or accept the reduced walls', destructive: false, suggested: false });
  }
  for (const [id, n] of group((r) => r.decision && !slit(r))) {
    const e = byId.get(id)!;
    add({ kind: 'decision', entityIds: [id], message: `${name(e)} has ${plural(n, 'wall run')} below the provisional decision angle.`, action: 'select',
      next: 'Decide: accept near-vertical walls there, or change the artwork', destructive: false, suggested: false });
  }
  return out;
}

/**
 * Apply accepted `exclude` and `fillHoles` findings to the draft (pure). Findings that no longer
 * match the draft (feature gone, locked, already excluded) are refused rather than skipped.
 */
export function applyRepairs(draft: ReliefArtwork, accepted: readonly Finding[]): ReliefArtwork {
  const byId = new Map(draft.entities.map((e) => [e.id, e]));
  const exclude: string[] = [], fill: string[] = [];
  for (const f of accepted) {
    if (f.action === 'select') throw new Error(`"${f.message}" is resolved with ${f.next ?? 'another command'}, not here`);
    for (const id of f.entityIds) {
      const e = byId.get(id);
      if (!e) throw new Error('A feature in the proposal no longer exists; inspect again');
      if (e.locked) throw new Error(`${name(e)} is locked`);
      if (e.excluded) throw new Error(`${name(e)} is already excluded; inspect again`);
    }
    (f.action === 'exclude' ? exclude : fill).push(...f.entityIds);
  }
  let next = draft;
  if (fill.length) next = fillHoles(next, fill);
  if (exclude.length) next = setExcluded(next, exclude, true);
  return next;
}
