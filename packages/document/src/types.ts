import type { Vec3 } from '@charm-studio/core';
import type { ProfileRegion, ProfileSource } from './profile';
import type { CutterSettings, HandleSettings, StampArtwork, StampSettings } from './stamp';
import type { TextNote, TextSpec } from './text';
import type { PrintingSettings } from './printing';
import type { Feature, LoftSection, SketchOperation } from './features';
import type { SketchData } from '@charm-studio/sketch';

export type NodeId = string;

/** Rigid placement + optional mirroring. world = T(position) · R(rotation) · M(mirror). */
export interface Transform {
  /** Position of the node's local origin, mm, in parent space. */
  position: Vec3;
  /** Intrinsic XYZ Euler angles, degrees. */
  rotation: Vec3;
  /** Mirror flags per local axis. */
  mirror: [boolean, boolean, boolean];
}

export type Role = 'solid' | 'hole';

export type PrimitiveKind =
  | 'box'
  | 'roundedBox'
  | 'cylinder'
  | 'tube'
  | 'sphere'
  | 'cone'
  | 'pyramid'
  | 'torus'
  | 'wedge'
  | 'polygon';

export type PrimitiveParams = Record<string, number>;

interface NodeBase {
  id: NodeId;
  name: string;
  parentId: NodeId | null;
  transform: Transform;
  visible: boolean;
  locked: boolean;
  role: Role;
  /** sRGB hex, e.g. "#4f8cff". */
  color: string;
  /** Filament slot this part prints with (top-level parts); absent or null = the first filament. */
  filamentId?: string | null;
  /** Feature history applied to this object's own geometry, in order (schema 7). Absent = none. */
  features?: Feature[];
}

export interface PrimitiveNode extends NodeBase {
  kind: 'primitive';
  primitive: PrimitiveKind;
  params: PrimitiveParams;
}

export type GroupOp = 'union' | 'intersect';

export interface GroupNode extends NodeBase {
  kind: 'group';
  op: GroupOp;
  childIds: NodeId[];
}

/** Imported outline (closed regions with holes) extruded along local Z from 0 to height. */
export interface ProfileNode extends NodeBase {
  kind: 'profile';
  regions: ProfileRegion[];
  height: number;
  source: ProfileSource | null;
}

/** A cookie stamp made from artwork (debossing or embossing), in print orientation. */
export interface StampNode extends NodeBase {
  /** Explicit command inputs. Values live in settings, including overrides equal to defaults. */
  overrideKeys?: string[];
  kind: 'stamp';
  artwork: StampArtwork;
  settings: StampSettings;
}

/** Silhouette cutter fitted around a stamp; its geometry follows that stamp's outline. */
export interface CutterNode extends NodeBase {
  /** Explicit command inputs. Values live in settings, including overrides equal to defaults. */
  overrideKeys?: string[];
  kind: 'cutter';
  /** The stamp it fits. null (or a deleted stamp) leaves the cutter without geometry. */
  stampId: NodeId | null;
  settings: CutterSettings;
}

/** Detachable stamp handle: square mounting base and an editable knob body. */
export interface HandleNode extends NodeBase {
  /** Explicit command inputs. Values live in settings, including overrides equal to defaults. */
  overrideKeys?: string[];
  kind: 'handle';
  settings: HandleSettings;
}

/** Text as an extruded solid (spec §12): the settings are the truth; regions are generated from them. */
export interface TextNode extends NodeBase {
  kind: 'text';
  text: TextSpec;
  /** Outlines generated from `text` (mm, XY); empty when the text has no visible letters. */
  regions: ProfileRegion[];
  heightMm: number;
  /** Messages from the last generation (missing letters, closed counters…). */
  notes: TextNote[];
}

/** A parametric sketch made solid by extruding (with optional draft) or revolving it (schema 7). */
export interface SketchNode extends NodeBase {
  kind: 'sketch';
  sketch: SketchData;
  operation: SketchOperation;
}

/** A solid through closed sketch sections at increasing heights (schema 7). */
export interface LoftNode extends NodeBase {
  kind: 'loft';
  sections: LoftSection[];
  /** Straight (ruled) sides between sections instead of smooth ones. */
  ruled: boolean;
}

/**
 * A closed profile swept along a path (schema 7). The path is drawn in the local XZ plane
 * (sketch x → X, sketch y → Z) and starts at its first point; the profile is drawn in its own
 * plane and placed square to the path at its start, with the profile's origin on the path.
 */
export interface SweepNode extends NodeBase {
  kind: 'sweep';
  profile: SketchData;
  path: SketchData;
}

export type SceneNode = PrimitiveNode | GroupNode | ProfileNode | StampNode | CutterNode | HandleNode | TextNode | SketchNode | LoftNode | SweepNode;

/** A user workplane: origin + orthonormal frame. null means the build plate (XY at Z=0). */
export interface Workplane {
  origin: Vec3;
  normal: Vec3;
  xDir: Vec3;
}

export interface ProjectSettings {
  snapMm: number;
  rotationSnapDeg: number;
  snapEnabled: boolean;
  workplane: Workplane | null;
}

export interface Project {
  /** Null for migrated projects with unknown provenance. Each part pins its own settings.standard. */
  manufacturing: { revision: string; sourceCommit: string; profileVersion: number } | null;
  relief?: import('./relief').ReliefArtwork;
  schemaVersion: number;
  id: string;
  name: string;
  units: 'mm';
  nodes: Record<NodeId, SceneNode>;
  /** Top-level node order. */
  rootIds: NodeId[];
  settings: ProjectSettings;
  /** Printer, filaments and plates (schema 5). */
  printing: PrintingSettings;
  createdAt: string;
  modifiedAt: string;
}
