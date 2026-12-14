import { validateTextSpec, type TextSpec } from './text';
import { stableStringify } from '@charm-studio/core';
import type { DocumentStore } from './store';

export interface TransferFill {
  /** Current preview only supports a cavity down to the backing plane. */
  floorMm: 0;
  fillThicknessMm: number;
  colour: string;
}

export interface Treatment {
  transfer?: TransferFill;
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
/** One editable text run can produce several glyphs and disconnected islands.
 * Store identical metadata on every island. Coordinates are in readable
 * artwork space: scale, rotate CCW, then translate the layout origin.
 * Contours remain authoritative until an explicit replacement edit. */
export interface ReliefText {
  version: 1;
  runId: string;
  spec: TextSpec;
  originMm: [number, number];
  rotationDeg: number;
  scale: number;
}
export interface ReliefEntity {
  text?: ReliefText;
  id: string;
  glyphId?: string;
  excluded?: boolean;
  locked?: boolean;
  source?: {
    origin: 'trace' | 'svg' | 'text' | 'shape' | 'ai';
    label?: string;
    colour?: string;
    confidence?: number;
  };
  treatmentId: string;
  outer: ReliefContour;
  holes: ReliefContour[];
}
export interface ReliefArtwork {
  /** Last requested size, checked again on the generated backing. */
  sizing?: {basis:'stamp';longestMm:number;explicit:boolean};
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
  /** Readable artwork coordinates, in mm. Preview only. */
  corners?: [number, number][];
  code: 'invalid' | 'locked' | 'stale' | 'history' | 'geometry' | 'unsupported';
  message: string;
  entityId?: string;
}
export type ReliefReply = ReliefRevision & { issues: ReliefIssue[] };
export interface ReliefRequest extends ReliefRevision {
  artwork: ReliefArtwork;
  pressMm: number;
  /** Preview only. Inspect positive local angle changes, never authorize export. */
  reviewLocalDraft?: boolean;
  /** Opt in to a balanced backing and matching cutter. No rear cut in this preview. */
  reviewMount?: 'V6.1';
  backingMm?: number;
  sheetThicknessMm?: number;
  cutter?: { mode: 'regenerate' } | { mode: 'locked'; bore: [number,number][] };
}
/**
 * One run of consecutive wall facets whose draft differs from nominal (review mode only).
 * `reduced` runs are below the nominal draft, `over` runs above it. `localGapMm` is the
 * measured distance from the run's root to the nearest other root (absent when over 1 mm).
 * `decision` marks a reduced run below the review threshold: a design decision is needed
 * before export (R23.5 §2.4).
 */
export interface DraftRun {
  entityId: string; kind: 'reduced' | 'over'; fromFace: number; toFace: number; faces: number;
  minDeg: number; maxDeg: number; at: [number,number]; cause: string; localGapMm?: number; decision: boolean;
}
export interface ReliefPreview extends ReliefReply {
  draftReview?: { entityId: string; face: number; at: [number,number]; actualDeg: number; nominalDeg: number; reason: string }[];
  /** The same facets grouped into runs along the wall, with cause and local gap. */
  draftRuns?: DraftRun[];
  otherRootGapMm?: number;
  /** CAD backing perimeter in the working-face frame. */
  backing?: [number,number][];
  mountReview?: { center: [number,number]; grew: boolean; angleDeg: 0 };
  /** Local display triangles map to contacts by index. 0xffffffff denotes backing. */
  mesh?: { positions: Float32Array; indices: Uint32Array; faceGeometry: Uint32Array };
  contacts: { entityId: string; geometryId: string; penetrationMm: number; transfer?: {
    contactTravelMm: number; signedOverlapMm: number; capacityMm3: number;
    opening: [number,number][]; floor: [number,number][];
  } }[];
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
  if (a.sizing !== undefined && (a.sizing?.basis !== 'stamp' || !finite(a.sizing.longestMm) ||
      a.sizing.longestMm <= 0 || a.sizing.longestMm > 300 || typeof a.sizing.explicit !== 'boolean')) return invalid;
  for (const t of a.treatments) {
    const fill = t?.transfer;
    if (fill !== undefined && (!fill || t.mode !== 'hollow' || fill.floorMm !== 0 ||
        !finite(fill.fillThicknessMm) || fill.fillThicknessMm <= 0 ||
        typeof fill.colour !== 'string' || !fill.colour.trim() || fill.colour.length > 64)) return invalid;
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
  const runs = new Map<string,string>();
  const glyphs = new Set<string>();
  for (const e of a.entities) {
    if (e?.glyphId !== undefined && !glyphs.has(e.glyphId)) {
      if (!claim(e.glyphId)) return invalid;
      glyphs.add(e.glyphId);
    }
    if (e?.locked !== undefined && typeof e.locked !== 'boolean') return invalid;
    if (e?.excluded !== undefined && typeof e.excluded !== 'boolean') return invalid;
    const source = e?.source;
    const text = e?.text;
    if (text !== undefined) {
      if (source?.origin !== 'text' || text?.version !== 1 || validateTextSpec(text.spec)
          || !text.spec.content.trim() || !finite(text.rotationDeg) || !finite(text.scale) || text.scale <= 0
          || !Array.isArray(text.originMm) || text.originMm.length !== 2
          || !finite(text.originMm[0]) || !finite(text.originMm[1])) return invalid;
      const value = stableStringify(text);
      if (runs.has(text.runId)) {
        if (runs.get(text.runId) !== value) return invalid;
      } else {
        if (!claim(text.runId)) return invalid;
        runs.set(text.runId,value);
      }
    }
    if (source !== undefined && (!source || !['trace','svg','text','shape','ai'].includes(source.origin)
      || (source.label !== undefined && (typeof source.label !== 'string' || source.label.length > 256))
      || (source.colour !== undefined && (typeof source.colour !== 'string' || source.colour.length > 64))
      || (source.confidence !== undefined && (!finite(source.confidence) || source.confidence < 0 || source.confidence > 1)))) return invalid;
    if (!claim(e?.id)
      || !treatments.has(e.treatmentId) || !valid(e.outer) || !Array.isArray(e.holes)
      || !e.holes.every(valid)) return invalid;
  }
  return [];
}

/** A lock also protects the effective content of referenced treatments. */
function violatesLocks(previous?: ReliefArtwork, next?: ReliefArtwork): boolean {
  if (!previous?.entities.some(e => e.locked)) return false;
  if (!next) return true;
  const entities = new Map(next.entities.map(e => [e.id,e]));
  const protectedIds = new Set<string>();
  for (const e of previous.entities) {
    if (!e.locked) continue;
    const replacement = entities.get(e.id);
    if (!replacement || stableStringify(e) !== stableStringify({ ...replacement, locked: true })) return true;
    protectedIds.add(e.treatmentId);
    for (const c of [e.outer,...e.holes]) {
      for (const s of c.segments) if (s.treatmentId) protectedIds.add(s.treatmentId);
    }
  }
  const treatments = new Map(next.treatments.map(t => [t.id,t]));
  return previous.treatments.some(t => protectedIds.has(t.id) && stableStringify(t) !== stableStringify(treatments.get(t.id)));
}

export function applyRelief(store: DocumentStore, command: ReliefCommand): ReliefReply {
  const projectId = store.project.id;
  const reply = (issues: ReliefIssue[]) => ({ projectId, revision: store.revision, issues });
  if (command?.version !== 1) return reply([{ code: 'invalid', message: 'Expected command v1.' }]);
  if (command.projectId !== projectId || command.revision !== store.revision)
    return reply([{ code: 'stale', message: 'Refresh the project before editing.' }]);
  const locked: ReliefIssue = { code: 'locked', message: 'Unlock protected artwork in a separate edit first.' };
  switch (command.op) {
    case 'replace': {
      const issues = validateRelief(command.artwork);
      if (issues.length) return reply(issues);
      if (violatesLocks(store.project.relief, command.artwork)) return reply([locked]);
      const artwork = structuredClone(command.artwork);
      store.transact('Replace relief artwork', p => { p.relief = artwork; });
      break;
    }
    case 'clear':
      if (violatesLocks(store.project.relief)) return reply([locked]);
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