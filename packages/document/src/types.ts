import type { Vec3 } from '@webcad/core';
import type { ProfileRegion, ProfileSource } from './profile';
import type { CutterSettings, HandleSettings, StampArtwork, StampSettings } from './stamp';
import type { TextNote, TextSpec } from './text';
import type { PrintingSettings } from './printing';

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
  kind: 'stamp';
  artwork: StampArtwork;
  settings: StampSettings;
}

/** Silhouette cutter fitted around a stamp; its geometry follows that stamp's outline. */
export interface CutterNode extends NodeBase {
  kind: 'cutter';
  /** The stamp it fits. null (or a deleted stamp) leaves the cutter without geometry. */
  stampId: NodeId | null;
  settings: CutterSettings;
}

/** Detachable stamp handle: square mounting base and an editable knob body. */
export interface HandleNode extends NodeBase {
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

export type SceneNode = PrimitiveNode | GroupNode | ProfileNode | StampNode | CutterNode | HandleNode | TextNode;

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
