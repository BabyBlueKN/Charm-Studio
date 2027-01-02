import type { MechanicalPart } from './mechParts';
import type { MeshHoles } from './meshHoles';
import type { SolidZone } from './solidZones';
import type { MeshTexts } from './modelText';
import type { LockPartId } from '@charm-studio/defaults';
import type { Vec3 } from '@charm-studio/core';
import type { ProfileRegion, ProfileSource } from './profile';
import type { CutterSettings, HandleSettings, StampArtwork, StampSettings } from './stamp';
import type { TextNote, TextSpec } from './text';
import type { FilePartSettings, PrintingSettings } from './printing';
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
  | 'polygon'
  /** Schema 25: a round hole with a pointed top, lying along local X (W-62c). */
  | 'teardrop';

export type PrimitiveParams = Record<string, number>;

export type PartSupport = 'off' | 'normal' | 'tree';
/** How a part is helped to stick to the plate. Absent: as the slicer's preset decides. */
export type PartBrim = 'none' | 'ears' | 'full';
/** Where each layer's line starts. Absent: the slicer's preset (lined up). */
export type PartSeam = 'aligned' | 'nearest' | 'back' | 'random';
/** Smoothing the top with the hot nozzle. Absent: the slicer's preset (off). */
export type PartIroning = 'off' | 'topmost' | 'top';
/** The standard prints handles and lock parts with no brim. */
export const brimFixed = (kind: SceneNode['kind']) => ['handle', 'lockPart'].includes(kind);
export const fixedPrintPart = (kind: SceneNode['kind']) => ['stamp', 'cutter', 'handle', 'lockPart'].includes(kind);

interface NodeBase {
  /** Schema 20. Absent means supports off. */
  support?: PartSupport;
  /** Schema 22. Absent: as the slicer decides. Never on handles or lock parts. */
  brim?: PartBrim;
  /** Schema 22. Absent: as the slicer decides. */
  seam?: PartSeam;
  /** Schema 23. Absent: as the slicer decides. */
  ironing?: PartIroning;
  /** Schema 27. Print settings of this part in the 3MF file it was opened from, when the user chose to use them. */
  filePrint?: FilePartSettings;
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
  /** Fixed V7.1 receiver cut into a box blank. */
  fitStep?: number;
  kind: 'primitive';
  primitive: PrimitiveKind;
  params: PrimitiveParams;
}

export type GroupOp = 'union' | 'intersect';

export interface GroupNode extends NodeBase {
  kind: 'group';
  op: GroupOp;
  childIds: NodeId[];
  /**
   * A piece made by `cutStraight`: its children are the part and the box that keeps one side of it.
   * All pieces of one cut have the same value. Schema 18.
   */
  cut?: string;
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
  /** The stamp this handle fits (sets made from 2026-12-15 on); older handles have none and are matched by `setPartsOf`. */
  stampId?: NodeId;
}

/** One loose part of the lock between a stamp and its cutter (R23.5 section 3), as it prints. Schema 16. */
export interface LockPartNode extends NodeBase {
  kind: 'lockPart';
  part: LockPartId;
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

/** A bolt, a nut and the like (schema 33): made from the numbers it carries, standing the way it prints. */
export interface MechanicalNode extends NodeBase {
  kind: 'mechanical';
  part: MechanicalPart;
}

/**
 * A colour of a painted model and the filament it prints with. `near`: the colour of the filament that was put in by itself, as the nearest. While it is that one,
 * the model is shown in its own colour; once another is chosen, or the same one by hand, in that of the filament. A file without it opens as before.
 */
export interface PaintedColour { hex: string; filamentId: string | null; near?: string }
/** Packed local millimetre coordinates and triangle indices. No B-rep. */
export interface MeshNode extends NodeBase {
  /** Edit sampled a picture for this mesh. Older designs have no record of it. */
  hadPicture?: true;
  kind: 'mesh';
  positions: string;
  indices: string;
  /** One hexadecimal palette digit per triangle, in source order. */
  paint?: { of: string; colours: PaintedColour[] };
  /** Texts on its surface. The triangles above have the letters in them. */
  texts?: MeshTexts;
  /** Holes for hardware (schema 32). The triangles above have them in them. */
  holes?: MeshHoles;
  /** Where the plastic round threads and inserts prints solid (schema 35), in its own coordinates: of holes it had in the 3D Splitter or in a part joined with it, of which nothing else is known any more. */
  solid?: SolidZone[];
}

/** An exact solid opened from a STEP file (schema 26). It is edited like our own shapes; the file is not needed again. */
export interface ImportedNode extends NodeBase {
  kind: 'imported';
  /** The solid in millimetres with its origin in the middle of its base: OpenCascade's binary B-rep, deflated, as base64. */
  shape: string;
  /** Size compared with the file; 1 is the size in the file. All directions alike, so round stays round and exact. */
  scale: number;
  /** `unit`: what the file was drawn in, in words; null when it did not say. */
  source: { fileName: string; unit: string | null };
}

export type SceneNode = ImportedNode | MeshNode | PrimitiveNode | GroupNode | ProfileNode | StampNode | CutterNode | HandleNode | LockPartNode | TextNode | SketchNode | LoftNode | SweepNode | MechanicalNode;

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

export interface FitResult {
  printer: string;
  filament: string;
  colour: string;
  step: number;
  date: string;
}

export interface Project {
  fitResults?: FitResult[];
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
