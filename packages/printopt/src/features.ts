/**
 * Feature regions (spec §15.1): what each part of a printed object is for, as Z ranges in the
 * object's own frame (Z = 0 on the build plate). Derived from the document's settings, never from
 * fixed heights, so they follow every change of backing, detail, engraving, cutter or handle size.
 */
import { flatHandle, isFixedHandle, takesPlateHandle, handleSeatMm, cutterRevision, printOptDefaults } from '@charm-studio/defaults';
import type { Project, SceneNode } from '@charm-studio/document';

export type FeatureKind =
  | 'stamp-backing'
  | 'handle-recess'
  | 'backing-transition'
  | 'raised-detail'
  | 'engraved-detail'
  | 'cutter-lip'
  | 'cutter-wall'
  | 'cutter-blade'
  | 'handle-base'
  | 'handle'
  | 'raised-text'
  | 'fine-detail'
  | 'structural';

/** structural: fast. precision: fine layers and careful walls. dimensional: walls slowed for size accuracy, layers aligned to the feature's top. */
export type RegionClass = 'structural' | 'precision' | 'dimensional';

export const FEATURE_LABELS: Record<FeatureKind, string> = {
  'stamp-backing': 'Stamp backing',
  'handle-recess': 'Handle recess',
  'backing-transition': 'Backing transition',
  'raised-detail': 'Raised detail',
  'engraved-detail': 'Engraved detail',
  'cutter-lip': 'Gripping lip',
  'cutter-wall': 'Cutter wall',
  'cutter-blade': 'Cutter blade',
  'handle-base': 'Handle base',
  handle: 'Handle',
  'raised-text': 'Raised text',
  'fine-detail': 'Fine detail',
  structural: 'Structural part',
};

export interface FeatureRegion {
  kind: FeatureKind;
  cls: RegionClass;
  minZ: number;
  maxZ: number;
}

export interface ObjectFeatures {
  id: string;
  name: string;
  /** What the object is, for the plan's wording. */
  role: 'stamp' | 'cutter' | 'handle' | 'text' | 'detail' | 'part';
  heightMm: number;
  /** Ranges cover [0, heightMm] without gaps or overlaps, bottom to top. */
  regions: FeatureRegion[];
  /** Why regions could not be derived (the object then prints with structural settings). */
  note: string | null;
}

const EPS = 1e-6;

/** Merge a list of (kind, cls, top) steps into contiguous regions from z = 0. */
function stack(steps: { kind: FeatureKind; cls: RegionClass; top: number }[]): FeatureRegion[] {
  const out: FeatureRegion[] = [];
  let z = 0;
  for (const s of steps) {
    const top = Math.min(s.top, steps[steps.length - 1]!.top);
    if (top <= z + EPS) continue;
    out.push({ kind: s.kind, cls: s.cls, minZ: z, maxZ: top });
    z = top;
  }
  return out;
}

const upright = (n: SceneNode) => Math.abs(n.transform.rotation[0] % 360) < EPS && Math.abs(n.transform.rotation[1] % 360) < EPS && !n.transform.mirror[2];

/**
 * Feature regions of one printed top-level node. `heightMm` is the exact height of its solid
 * (from the kernel's bounds); stamps, cutters and handles also use their own settings.
 */
export function featuresOf(project: Project, node: SceneNode, heightMm: number): ObjectFeatures {
  const base = { id: node.id, name: node.name, heightMm };
  const whole = (kind: FeatureKind, cls: RegionClass, role: ObjectFeatures['role'], note: string | null = null): ObjectFeatures => ({
    ...base,
    role,
    regions: [{ kind, cls, minZ: 0, maxZ: heightMm }],
    note,
  });
  if (node.kind === 'primitive' && node.fitStep !== undefined) return whole('handle-recess', 'precision', 'detail');
  const notUpright = (role: ObjectFeatures['role'], kind: FeatureKind) =>
    whole(kind, 'structural', role, 'Turned away from its printing orientation, so its height ranges cannot be used; it prints with structural settings.');

  // Features that change the height profile (a shell, a vertical pattern) invalidate the part's
  // known height ranges; fillets, chamfers and flat patterns keep them.
  if (node.features?.some((f) => !f.suppressed && (f.kind === 'shell' || (f.kind === 'linearPattern' && f.axis === 'z'))) && (node.kind === 'stamp' || node.kind === 'cutter' || node.kind === 'handle')) {
    return whole('structural', 'structural', node.kind, 'Its feature history changes its height profile, so it prints with structural settings.');
  }
  switch (node.kind) {
    case 'stamp': {
      if (!upright(node)) return notUpright('stamp', 'stamp-backing');
      const s = node.settings;
      const t = printOptDefaults.backingTransitionMm;
      const recess = s.recess.enabled ? s.recess.depthMm : 0;
      if (s.mode === 'deboss') {
        const b = s.backingMm;
        return {
          ...base,
          role: 'stamp',
          note: null,
          regions: stack([
            { kind: 'handle-recess', cls: 'dimensional', top: recess },
            { kind: 'stamp-backing', cls: 'structural', top: Math.max(recess, b - t) },
            { kind: 'backing-transition', cls: 'precision', top: b },
            { kind: 'raised-detail', cls: 'precision', top: heightMm },
          ]),
        };
      }
      const floor = s.backingMm - s.detailMm;
      return {
        ...base,
        role: 'stamp',
        note: null,
        regions: stack([
          { kind: 'handle-recess', cls: 'dimensional', top: recess },
          { kind: 'stamp-backing', cls: 'structural', top: Math.max(recess, floor - t) },
          { kind: 'backing-transition', cls: 'precision', top: floor },
          { kind: 'engraved-detail', cls: 'precision', top: heightMm },
        ]),
      };
    }
    case 'cutter': {
      if (!upright(node)) return notUpright('cutter', 'cutter-wall');
      const c = node.settings;
      const run = Math.max(0, c.heightMm - c.lipHeightMm);
      const taper = c.baseWallMm - c.cuttingEdgeMm;
      // Wall thickness falls linearly from the main wall at the lip height to the cutting edge at the top.
      const thicknessZone = taper > EPS ? (run * printOptDefaults.bladeMarginMm) / taper : run;
      const blade = Math.min(run, c.standard === cutterRevision ? printOptDefaults.cutterPrecisionHeightMm : thicknessZone);
      return {
        ...base,
        role: 'cutter',
        note: null,
        regions: stack([
          { kind: 'cutter-lip', cls: 'structural', top: c.lipHeightMm },
          { kind: 'cutter-wall', cls: 'structural', top: heightMm - blade },
          { kind: 'cutter-blade', cls: 'precision', top: heightMm },
        ]),
      };
    }
    case 'handle': {
      if (!upright(node)) return notUpright('handle', 'handle');
      // Only the part that goes into the stamp needs fine layers (owner, 2026-12-16).
      if (takesPlateHandle(node.settings.standard)) return { ...base, role: 'handle', note: null, regions: stack([{ kind: 'handle-base', cls: 'precision', top: handleSeatMm }, { kind: 'handle', cls: 'structural', top: heightMm }]) };
      if (node.settings.standard === flatHandle.revision) return whole('handle', 'structural', 'handle');
      if (isFixedHandle(node.settings.standard))
        return { ...base, role: 'handle', note: `${node.settings.standard} upright (0.20 first layer, then 0.16). Geometry only. Coupon fit testing pending.`,
          regions: stack([{ kind: 'handle-base', cls: 'dimensional', top: node.settings.baseThicknessMm },
            { kind: 'handle', cls: 'structural', top: heightMm }]) };
      if (node.settings.style === 'fin')
        // Printed on its side: the base's length is the print height, and it must fit the socket.
        return { ...base, role: 'handle', note: 'Prints on its side: its height is the base length, which has to fit the socket.', regions: stack([{ kind: 'handle', cls: 'dimensional', top: heightMm }]) };
      return {
        ...base,
        role: 'handle',
        note: null,
        regions: stack([
          { kind: 'handle-base', cls: 'dimensional', top: node.settings.baseThicknessMm },
          { kind: 'handle', cls: 'structural', top: heightMm },
        ]),
      };
    }
    case 'text':
      return whole('raised-text', 'precision', 'text');
    case 'profile':
      return whole('fine-detail', 'precision', 'detail');
    default:
      return whole('structural', 'structural', 'part');
  }
}

/** Every visible, printed top-level object with exact bounds. */
export function projectFeatures(project: Project, bounds: (id: string) => { min: readonly number[]; max: readonly number[] } | null): ObjectFeatures[] {
  const out: ObjectFeatures[] = [];
  for (const id of project.rootIds) {
    const n = project.nodes[id];
    if (!n || !n.visible || n.role === 'hole') continue;
    const b = bounds(id);
    if (!b) continue;
    out.push(featuresOf(project, n, b.max[2]! - b.min[2]!));
  }
  return out;
}
