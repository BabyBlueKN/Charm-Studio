import type { DocumentStore } from './store';

export interface Treatment {
  id: string;
  mode: 'raised' | 'recessed' | 'hollow';
  heightMm: number;
  draftDeg: number;
  /** Inward rim width for hollow features. Solid crowns follow the supplied contours. */
  crownMm: number;
}
export interface ReliefContour {
  id: string;
  /** Closed implicitly. Each segment starts at its vertex. */
  segments: { id: string; start: [number, number]; treatmentId?: string }[];
}
export interface ReliefEntity {
  id: string;
  glyphId?: string;
  treatmentId: string;
  outer: ReliefContour;
  holes: ReliefContour[];
}
export interface ReliefArtwork {
  version: 1;
  treatments: Treatment[];
  entities: ReliefEntity[];
}
export interface ReliefRevision { projectId: string; revision: number }
export type ReliefCommand = ReliefRevision & { version: 1 } & (
  | { op: 'replace'; artwork: ReliefArtwork }
  | { op: 'clear' | 'undo' | 'redo' }
);
export interface ReliefIssue {
  code: 'invalid' | 'stale' | 'history' | 'geometry' | 'unsupported';
  message: string;
  entityId?: string;
}
export type ReliefReply = ReliefRevision & { issues: ReliefIssue[] };
export interface ReliefRequest extends ReliefRevision {
  artwork: ReliefArtwork;
  pressMm: number;
  cutter?: { mode: 'regenerate' } | { mode: 'locked'; bore: [number,number][] };
}
export interface ReliefPreview extends ReliefReply {
  mesh?: { positions: Float32Array; indices: Uint32Array };
  contacts: { entityId: string; geometryId: string; penetrationMm: number }[];
  volumeMm3?: number;
  cutter?: { bore: [number,number][]; mesh?: { positions: Float32Array; indices: Uint32Array } };
}

const finite = (x: number) => Number.isFinite(x) && Math.abs(x) <= 10000;
export function validateRelief(raw: unknown): ReliefIssue[] {
  const a = raw as ReliefArtwork;
  const ids = new Set<string>();
  const claim = (id: string) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,96}$/.test(id)
    && !ids.has(id) && !!ids.add(id);
  const invalid: ReliefIssue[] = [{ code: 'invalid', message: 'Check artwork version, IDs, references and dimensions.' }];
  if (a?.version !== 1 || !Array.isArray(a.treatments) || !Array.isArray(a.entities)
      || !a.entities.length || a.entities.length > 1000 || a.treatments.length > 10000) return invalid;
  for (const t of a.treatments) {
    if (!claim(t?.id) || !['raised','recessed','hollow'].includes(t.mode)
        || !finite(t.heightMm) || t.heightMm <= 0 || !finite(t.crownMm) || t.crownMm <= 0
        || !finite(t.draftDeg) || t.draftDeg <= 0 || t.draftDeg >= 90) return invalid;
  }
  const treatments = new Set(ids);
  let count = 0;
  function valid(c: ReliefContour) {
    if (!claim(c?.id) || !Array.isArray(c.segments) || c.segments.length < 3) return false;
    count += c.segments.length;
    return count <= 100000 && c.segments.every(s => claim(s?.id)
      && Array.isArray(s.start) && s.start.length === 2 && finite(s.start[0]) && finite(s.start[1])
      && (s.treatmentId === undefined || treatments.has(s.treatmentId)));
  }
  for (const e of a.entities) {
    if (!claim(e?.id) || (e.glyphId !== undefined && !claim(e.glyphId))
      || !treatments.has(e.treatmentId) || !valid(e.outer) || !Array.isArray(e.holes)
      || !e.holes.every(valid)) return invalid;
  }
  return [];
}

export function applyRelief(store: DocumentStore, command: ReliefCommand): ReliefReply {
  const projectId = store.project.id;
  const reply = (issues: ReliefIssue[]) => ({ projectId, revision: store.revision, issues });
  if (command?.version !== 1) return reply([{ code: 'invalid', message: 'Expected command v1.' }]);
  if (command.projectId !== projectId || command.revision !== store.revision)
    return reply([{ code: 'stale', message: 'Refresh the project before editing.' }]);
  switch (command.op) {
    case 'replace': {
      const issues = validateRelief(command.artwork);
      if (issues.length) return reply(issues);
      const artwork = structuredClone(command.artwork);
      store.transact('Replace relief artwork', p => { p.relief = artwork; });
      break;
    }
    case 'clear':
      store.transact('Clear relief artwork', p => { delete p.relief; });
      break;
    case 'undo':
    case 'redo':
      if (!store[command.op]()) return reply([{ code: 'history', message: 'No history in this direction.' }]);
      break;
    default: return reply([{ code: 'invalid', message: 'Unknown relief command.' }]);
  }
  return reply([]);
}