import { decorateSpool, type SpoolPattern } from './spool';
import { LookInside, seenOf, seenSpan } from './lookInside';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { beforeMoving, depthOf, depthToTurn, turnRoundDepth } from './steadyView';
import { distanceFor, halfHeightAt, stepBack } from './flatView';
import { cubeAngles, cubeTurn, orbitOffset, turnOffset, type CubeTurn } from './viewCube';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { MeshBVH, type SerializedBVH, acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import type { Vec3 } from '@charm-studio/core';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createPlates, createWorkplaneGrid, type PlateLayout } from './plate';
import { viewColours, type ViewColours } from '@charm-studio/defaults';
import { FINISHES, type MaterialFinish } from './materials';
import { PHOTO_EXPOSURE, PHOTO_TONE, ProgressiveRenderer, type PhotorealSettings } from './photoreal';
import { decoratePhoto, type PrintLayers } from './photoSurface';
import { buildCookie } from './cookieMesh';
import { defaultDetail, type DetailFlags, type DetailKey } from './detail';
import { dimensionLines, slideLabel, type ScreenBox } from './dimensions';
import { maskTexture, TintMaterial, type PieceTint } from './pieceTint';
import { FLAT_BELOW } from './partsView';
import { faceIndices, meshFace, vertexFaces, type MeshFace } from './meshFace';

// BVH-accelerated picking for large meshes.
(THREE.BufferGeometry.prototype as unknown as { computeBoundsTree: typeof computeBoundsTree }).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as unknown as { disposeBoundsTree: typeof disposeBoundsTree }).disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/** Geometry buffers produced by the kernel (local space). */
export interface ViewMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  edges: Float32Array;
  /** Triangle ranges per exact face ([start, count, id]), for finding the face under the cursor. */
  faceGroups?: Uint32Array;
  colours?: Uint8Array;
}

/** What the 3D view looks at, from which side, and half the height it shows, in mm. */
export interface CameraView { target: Vec3; direction: Vec3; half: number }

export interface ViewItem {
  id: string;
  meshKey: string;
  mesh: ViewMesh;
  /** Column-major world matrix. */
  matrix: readonly number[];
  color: string;
  role: 'solid' | 'hole';
  selected: boolean;
  locked: boolean;
  /** Pieces on it are chosen, not the part itself: its edges stay plain, whatever is selected or pointed at. */
  quiet?: boolean;
  /** Draw an error tint. */
  error: boolean;
  /** Surface finish (from the filament); standard when absent. */
  finish?: MaterialFinish;
  pattern?: SpoolPattern;
}

/** A plain 2D region (outer ring plus holes), in mm. */
export interface Poly2 {
  outer: readonly (readonly [number, number])[];
  holes: readonly (readonly (readonly [number, number])[])[];
}

/**
 * A display-only cookie: dough cut to `outline`, `thicknessMm` thick, pressed down by
 * `imprintDepthMm` everywhere except `top`. Never picked, never exported.
 */
export interface CookieView {
  id: string;
  key: string;
  outline: readonly Poly2[];
  top: readonly Poly2[];
  /** Parts so narrow that the dough may tear: covered in `thinColour`. */
  thin?: readonly Poly2[];
  thinColour?: string;
  thicknessMm: number;
  imprintDepthMm: number;
  colour: string;
  /** Colour of the pressed areas and the imprint's walls (much darker than the dough, so the design reads clearly). */
  imprintColour: string;
  /** World position of the outline's origin. */
  position: Vec3;
}

export interface PickHit {
  id: string;
  point: Vec3;
  /** World-space face normal at the hit. */
  normal: Vec3;
  /** The surface's own normal there (smooth over the facets of a curved face). */
  smooth?: Vec3;
  /** A vertex of the triangle that was hit, for `faceOf`. */
  vertex?: number;
  /** On the cut through the object that is looked into: it says which object that is, but there is no surface to put anything on. */
  inner?: true;
}

/** The face under the cursor, from the display mesh, in world space. */
export interface PickedFace extends MeshFace {
  /** Same face of the same placed object: same key. */
  key: string;
}

/** Plain triangles. */
export interface GhostMesh {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}
/** Flat outlines raised from z = 0 to `height`. */
export interface GhostExtrusion {
  regions: readonly { outer: readonly (readonly [number, number])[]; holes: readonly (readonly (readonly [number, number])[])[] }[];
  height: number;
}

/**
 * What to draw where a carried or dragged thing would land. `face`, `outline`, `solid` and `grid`
 * are kept on the graphics card while the same array or object is passed again, so following the
 * pointer only changes `matrix` and the few guide lines.
 */
export interface DropPreview {
  /** World point of the middle of its base. */
  at: Vec3;
  /** Outline of the surface it goes on (world, closed loops). */
  face: readonly (readonly Vec3[])[];
  /** A flat piece: its closed loops in its own frame, filled. */
  outline?: readonly (readonly Vec3[])[];
  /** A solid: its triangles in its own frame, or the ID of a displayed object to copy. */
  solid?: GhostMesh | GhostExtrusion | string | null;
  /** The solid's own colour; green when not given. */
  colour?: string;
  /** Places `outline` and `solid` in the world (column-major). */
  matrix: readonly number[];
  /** Grid lines on the surface (world, pairs of points). */
  grid?: readonly Vec3[];
  /** Alignment guides (world, pairs of points). */
  guides?: readonly Vec3[];
  /** Measured gaps, each drawn with its label. */
  gaps?: readonly { from: Vec3; to: Vec3; text: string }[];
}

/**
 * A colour map laid on one part, a view aid only (never picked, never exported): the part's own triangles in world space, as a check
 * read them, each drawn in the colour of its class.
 */
export interface ClassMap {
  /** The part it lies on. Its own surface is not drawn meanwhile; its edges are, and it can still be picked. */
  id: string;
  positions: Float32Array;
  indices: Uint32Array;
  /** Per triangle: an index into `colours` (a larger one takes the last colour). */
  classes: Uint8Array;
  /** One CSS colour per class. */
  colours: readonly string[];
}

export type GizmoMode = 'translate' | 'rotate' | 'scale';

export interface GizmoResult {
  /** World-space delta matrix (pivotEnd · pivotStart⁻¹). */
  delta: number[];
  /** Scale factors along the pivot's local axes (scale mode only). */
  scale: Vec3;
  /** How far it was moved, mm (translate mode only): exactly 0 in a direction that was not dragged. */
  move: Vec3;
  mode: GizmoMode;
}

/** A drag of the handles in progress, as the pointer has it. */
export interface GizmoDrag {
  mode: GizmoMode;
  /** The directions of the grabbed handle: along world axes for a move, along the part's own for a resize. */
  axes: [boolean, boolean, boolean];
  move: Vec3;
  /** Turn about `turnAxis` (world), degrees, and the degrees one screen pixel turns. */
  turnDeg: number;
  turnAxis: Vec3;
  degPerPx: number;
  scale: Vec3;
  /** Alt is held: no snapping. */
  free: boolean;
  /** The furthest the pointer has been from where it was pressed, px. */
  travelPx: number;
}
/** Where the drag goes instead, and what to draw to show why. */
export interface GizmoSnap {
  move?: Vec3;
  turnDeg?: number;
  scale?: Vec3;
  /** Lines (world, pairs of points). */
  guides: readonly Vec3[];
  /** Measured lines, each with its label. */
  gaps: readonly { from: Vec3; to: Vec3; text: string }[];
}

/**
 * performance: flat lighting, coarse tessellation, pixel ratio 1.
 * quality (default): environment + direct lighting, filament finishes, fine adaptive tessellation.
 * photoreal: progressive render with soft shadows, ambient occlusion and physical materials.
 */
export type RenderMode = 'performance' | 'quality' | 'photoreal';

interface Entry {
  group: THREE.Group;
  mesh: THREE.Mesh;
  edges: THREE.LineSegments;
  meshKey: string;
  item: ViewItem;
  /** Render mode + finish the material was made for. */
  materialKey: string;
}

/**
 * Working light, set so that a surface facing up shows its own colour (checked by the "true colour"
 * test in render.spec.ts) and sides are evenly darker. White light only, so hues never shift.
 */
const CAD_LIGHT = { sky: 1.9, skyPerformance: 1.95, key: 1.35, fill: 0.3, head: 0.1, environment: 0.04 };
const AXIS_NAMES = ['x', 'y', 'z'] as const;
/** How light a colour is, 0 to 1, as the eye sees it. */
const seenAs = new THREE.Color();
const lightOf = (colour: string): number => { seenAs.set(colour); return 0.2126 * seenAs.r + 0.7152 * seenAs.g + 0.0722 * seenAs.b; };
/** What is drawn over the model in a colour of the theme says which (`userData.themed`), so that a change of theme reaches it at once. */
type Themed = 'accent' | 'overlay' | 'guide' | 'marks';
/** Model length of the origin axis arrows before scaling, mm. */
const AXIS_ARROW_MM = 30;
/** The arrows keep a constant size on screen: their length is this fraction of the camera distance. */
const AXIS_ARROW_VIEW_FRACTION = 0.1;

const FOV_DEG = 40;
/** The flat view's camera stands this far back, mm: size does not depend on it, and nothing in a design reaches behind it. */
const FLAT_DISTANCE_MM = 5000;

/** Default label text for overlay lengths: mm with up to two decimals. */
const formatMm = (mm: number): string => `${Number(mm.toFixed(2))} mm`;

/** Labels of a detail switch, or of the placement preview and a snap (always shown). */
type LabelKey = DetailKey | 'placing' | 'snapping';

/** An HTML label pinned to a world point; shown while its detail switch is on. */
interface OverlayLabel {
  el: HTMLDivElement;
  at: THREE.Vector3;
  key: LabelKey;
  /** The line it may slide along, to stay clear of what floats over the view. */
  along?: [THREE.Vector3, THREE.Vector3];
}

/** A line or marker overlay drawn over the model (never hidden behind it). */
function overlayMaterial<T extends THREE.Material>(m: T): T {
  m.depthTest = false;
  m.depthWrite = false;
  m.transparent = true;
  return m;
}

/** Triangles (flat xyz list) filling a planar closed loop, whatever plane it lies in. */
function fillLoop(loop: readonly Vec3[]): number[] {
  if (loop.length < 3) return [];
  const n = new THREE.Vector3();
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    n.x += (a[1] - b[1]) * (a[2] + b[2]);
    n.y += (a[2] - b[2]) * (a[0] + b[0]);
    n.z += (a[0] - b[0]) * (a[1] + b[1]);
  });
  if (n.length() < 1e-9) return [];
  n.normalize();
  const u = new THREE.Vector3(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize();
  const v = new THREE.Vector3().crossVectors(n, u);
  const flat = loop.map((q) => { const w = new THREE.Vector3(...q); return new THREE.Vector2(w.dot(u), w.dot(v)); });
  return THREE.ShapeUtils.triangulateShape(flat, []).flatMap((t) => t.flatMap((i) => [...loop[i]!]));
}

/**
 * Three.js viewport. Renders on demand (idle = no GPU work), owns camera controls, selection
 * highlighting, the transform gizmo and picking. It never touches document or kernel state;
 * the app feeds it ViewItems and receives events.
 */
export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly depthCamera = new THREE.PerspectiveCamera(FOV_DEG, 1, 0.5, 20000);
  private readonly flatCamera = new THREE.OrthographicCamera(-100, 100, 100, -100, 0.5, 20000);
  private readonly headLight = new THREE.DirectionalLight('#ffffff', CAD_LIGHT.head);
  /** The camera in use: with perspective, or flat (`setFlat`). */
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera = this.depthCamera;
  readonly controls: OrbitControls;
  private readonly stopLaying: () => void;
  readonly gizmo: TransformControls;
  private readonly pivot = new THREE.Object3D();
  private readonly objects = new THREE.Group();
  private readonly entries = new Map<string, Entry>();
  private readonly buildingTrees = new Map<THREE.BufferGeometry, Worker>();
  private readonly geometryCache = new Map<string, { tri: THREE.BufferGeometry; edges: THREE.BufferGeometry; refs: number }>();
  private plate: THREE.Group;
  private plateKey = '';
  private plateExtent: { min: Vec3; max: Vec3 } = { min: [-128, -128, 0], max: [128, 128, 40] };
  private workplaneGrid: THREE.Group | null = null;
  private needsRender = true;
  private turn: CubeTurn | null = null;
  private turnedListener: ((a: { pitch: number; yaw: number }) => void) | null = null;
  private lastAngles: { pitch: number; yaw: number } | null = null;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private dark = false;
  private colours: ViewColours = viewColours.light;
  private plateLayout: PlateLayout | null = null;
  private gizmoStart: { pivot: THREE.Matrix4; at: THREE.Vector3; turned: THREE.Quaternion; objects: Map<string, THREE.Matrix4> } | null = null;
  /** The drag of the handles as the pointer has it, before snapping. */
  private gizmoRaw: GizmoDrag | null = null;
  private gizmoPointer = { x: 0, y: 0, travelPx: 0, alt: false };
  private snapObj: THREE.Object3D | null = null;
  private drawnBoxes = new Map<string, THREE.Box3>();
  private frameTimes: number[] = [];
  private lastFrame = 0;
  private renderMode: RenderMode = 'quality';
  private readonly cadLights = new THREE.Group();
  /** The light of a room, once something is drawn that it falls on (`lightRoom`). */
  private envMap: THREE.Texture | null = null;
  private readonly photo: ProgressiveRenderer;
  /** Quality mode lowers the pixel ratio while frames are slow, and restores it when idle. */
  private reducedRatio = false;
  private lastRequest = 0;
  private bounds = new THREE.Box3();
  private readonly cookies = new THREE.Group();
  private cookieKeys = new Map<string, THREE.Group>();
  /** Detail level: which overlays are drawn (a view preference only). */
  private detail: DetailFlags = defaultDetail();
  private noPlate = false;
  private readonly overlays = new THREE.Group();
  private readonly labelLayer: HTMLDivElement;
  private labels: OverlayLabel[] = [];
  private dimensionLinesObj: THREE.Object3D | null = null;
  private measureObj: THREE.Object3D | null = null;
  private marksObj: THREE.Object3D | null = null;
  private marksKey = '';
  private highlightObj: THREE.Object3D | null = null;
  /** The size shown is that of chosen pieces: on whatever the detail level. */
  private pieceSizes = false;
  private readonly tints = new Map<'chosen' | 'hover', { spec: PieceTint; texture: THREE.Texture; meshes: THREE.Mesh[] }>();
  /** Kept from one choice to the next. */
  private readonly tintMaterials = new Map<string, TintMaterial>();
  private hoverObj: THREE.Object3D | null = null;
  private dropObj: THREE.Group | null = null;
  /** The parts of the placement preview that stay while the pointer moves, by what they were made from. */
  private dropParts = new Map<string, { from: unknown; obj: THREE.Object3D }>();
  private dropAt: Vec3 = [0, 0, 0];
  /** The object being carried: not drawn in its old place. */
  private hiddenId: string | null = null;
  private placing = false;
  private faceCache = new Map<string, PickedFace>();
  private axisArrows: THREE.Group | null = null;
  /** The colour map and the triangles it was made from; the part under it is not drawn. */
  private classMap: { id: string; mesh: THREE.Mesh; positions: Float32Array; indices: Uint32Array; counts: number[] } | null = null;
  private classFocus: THREE.Mesh | null = null;

  onPick: (hit: PickHit | null, ev: PointerEvent) => void = () => {};
  onBoxSelect: (ids: string[], additive: boolean) => void = () => {};
  /** The handles are about to be dragged; the parts they move. */
  onGizmoStart: (ids: string[]) => void = () => {};
  /** Says where a drag of the handles goes instead, or null to follow the pointer. */
  snapGizmo: (drag: GizmoDrag) => GizmoSnap | null = () => null;
  onGizmoEnd: (r: GizmoResult) => void = () => {};
  onHover: (hit: PickHit | null) => void = () => {};
  /** Photorealistic progress: samples accumulated of the total. */
  onProgress: (samples: number, total: number) => void = () => {};
  /** The photorealistic picture came up, or was put away. */
  onPicture: (on: boolean) => void = () => {};
  /** Photorealistic mode shows the working view until a picture is asked for. */
  private pictureOn = false;
  private pictureAt: string | null = null;
  private printLayers: ReadonlyMap<string, PrintLayers> = new Map();
  private get look(): RenderMode {
    return this.renderMode === 'photoreal' && !this.pictureOn ? 'quality' : this.renderMode;
  }

  constructor(private readonly container: HTMLElement) {
    // No preserveDrawingBuffer: it forces a full framebuffer copy per frame. screenshot()
    // renders synchronously right before reading pixels, so it does not need it.
    this.renderer = new THREE.WebGLRenderer({ stencil: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = PHOTO_TONE;
    this.renderer.toneMappingExposure = PHOTO_EXPOSURE;
    this.renderer.domElement.className = 'viewport-canvas';
    this.renderer.domElement.tabIndex = 0;
    container.appendChild(this.renderer.domElement);
    this.labelLayer = document.createElement('div');
    this.labelLayer.className = 'viewport-labels';
    this.labelLayer.setAttribute('aria-hidden', 'true');
    container.appendChild(this.labelLayer);

    this.scene.background = new THREE.Color(this.colours.ground);
    this.depthCamera.up.set(0, 0, 1);
    this.flatCamera.up.set(0, 0, 1);
    this.camera.position.set(180, -260, 200);

    const hemi = new THREE.HemisphereLight('#ffffff', '#9a9a9a', CAD_LIGHT.sky);
    hemi.position.set(0, 0, 1);
    const key = new THREE.DirectionalLight('#ffffff', CAD_LIGHT.key);
    key.position.set(150, -200, 300);
    const fill = new THREE.DirectionalLight('#ffffff', CAD_LIGHT.fill);
    fill.position.set(-200, 150, 100);
    this.camera.add(this.headLight);
    this.cadLights.add(hemi, key, fill);
    this.scene.add(this.cadLights, this.depthCamera, this.flatCamera, this.objects, this.cookies);
    // A phone takes the graphics memory back while another app is open. The view is drawn again after that.
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.envMap?.dispose();
      this.envMap = null;
      this.applyLighting();
      this.requestRender();
    });
    this.photo = new ProgressiveRenderer(this.renderer);
    this.scene.add(this.photo.lights);

    this.plate = createPlates({ width: 256, depth: 256, pitch: 256, names: ['Plate 1'], excluded: [], reach: null, active: 0 });
    this.scene.add(this.plate);
    this.overlays.name = 'overlays';
    this.scene.add(this.overlays);
    this.buildAxisArrows();
    this.applyLighting();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0, 0);
    this.controls.enableDamping = false;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = true;
    this.controls.mouseButtons = { LEFT: null as unknown as THREE.MOUSE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => { this.turn = null; });
    // The flat view zooms in even steps by itself.
    this.stopLaying = beforeMoving(container, this.renderer.domElement, [1], (at) => this.layTurn(at));

    this.scene.add(this.pivot);
    this.gizmo = new TransformControls(this.camera, this.renderer.domElement);
    this.gizmo.setSize(0.9);
    this.scene.add(this.gizmo.getHelper());
    this.gizmo.addEventListener('change', () => this.requestRender());
    this.gizmo.addEventListener('dragging-changed', (e) => {
      const dragging = (e as unknown as { value: boolean }).value;
      this.controls.enabled = !dragging;
      if (dragging) this.beginGizmo();
      else this.endGizmo();
    });
    this.gizmo.addEventListener('objectChange', () => {
      this.gizmoRaw = this.readGizmo();
      this.previewGizmo();
    });
    // Before the handles see the event.
    container.addEventListener('pointerdown', (ev) => { this.gizmoPointer = { x: ev.clientX, y: ev.clientY, travelPx: 0, alt: ev.altKey }; }, true);
    container.addEventListener('pointermove', (ev) => {
      const p = this.gizmoPointer;
      p.alt = ev.altKey;
      p.travelPx = Math.max(p.travelPx, Math.hypot(ev.clientX - p.x, ev.clientY - p.y));
    }, true);

    this.installPointerHandlers();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.stepTurn();
      const record = () => {
        if (this.lastFrame) this.frameTimes.push(t - this.lastFrame);
        if (this.frameTimes.length > 240) this.frameTimes.shift();
        this.lastFrame = t;
      };
      // Moving the view or changing a part puts the picture away; the next one is made when asked for.
      if (this.pictureOn && this.needsRender) {
        const now = this.pictureOf();
        this.pictureAt ??= now;
        if (now !== this.pictureAt) this.setPicture(false);
        else this.needsRender = false;
      }
      if (this.pictureOn) {
        if (!this.photo.done) {
          this.renderPhotoreal();
          record();
          this.onProgress(this.photo.count, this.photo.settings.samples);
        } else {
          this.lastFrame = 0;
        }
      } else {
        // Idle: render once more at full resolution if motion lowered it.
        if (!this.needsRender && this.reducedRatio && performance.now() - this.lastRequest > 300) {
          this.reducedRatio = false;
          this.applyPixelRatio();
        }
        if (this.needsRender) {
          // Only a view that moves can be too slow: the one sharp frame at rest must not lower it again.
          // Before drawing, because another resolution empties the canvas.
          if (this.lastFrame) this.adaptPixelRatio();
          this.needsRender = false;
          this.scaleAxisArrows();
          this.lightRoom();
          this.inside.draw(this.renderer, this.scene, this.camera, () => [...this.entries.values()]
            .filter((e) => e.group.visible)
            .map(({ mesh, item }) => ({ meshes: [mesh], colour: item.color })));
          this.updateLabels();
          record();
        } else this.lastFrame = 0;
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  requestRender(): void {
    this.needsRender = true;
    this.lastRequest = performance.now();
  }

  private resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.photo.setSize(buf.x, buf.y);
    this.depthCamera.aspect = w / h;
    this.depthCamera.updateProjectionMatrix();
    this.flatCamera.right = this.flatCamera.top * (w / h);
    this.flatCamera.left = -this.flatCamera.right;
    this.flatCamera.updateProjectionMatrix();
    this.requestRender();
  }

  private applyPixelRatio(): void {
    const full = Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(this.renderMode === 'performance' || this.reducedRatio ? 1 : full);
    this.resize();
  }

  /** Quality mode: while frames take longer than 25 ms (under 40 FPS), draw at pixel ratio 1. */
  private adaptPixelRatio(): void {
    if (this.look !== 'quality' || this.reducedRatio || this.renderer.getPixelRatio() <= 1) return;
    const recent = this.frameTimes.slice(-8);
    if (recent.length < 8) return;
    if (recent.reduce((s, x) => s + x, 0) / recent.length > 25) {
      this.reducedRatio = true;
      this.applyPixelRatio();
    }
  }

  /** Background behind the model for the light or dark interface theme (display only). */
  setTheme(theme: 'light' | 'dark'): void {
    this.dark = theme === 'dark';
    this.colours = viewColours[theme];
    this.scene.background = new THREE.Color(this.colours.ground);
    if (this.plateLayout) this.setPlates(this.plateLayout);
    if (this.workplane) this.setWorkplane(this.workplane);
    this.overlays.traverse((o) => {
      const themed = o.userData.themed as Themed | undefined;
      if (themed) ((o as THREE.Line).material as THREE.LineBasicMaterial).color.set(this.colours[themed]);
    });
    this.axisArrows?.children.forEach((a, i) => (a as THREE.ArrowHelper).setColor(this.colours.axes[AXIS_NAMES[i]!]));
    for (const e of this.entries.values()) this.styleEntry(e);
    this.requestRender();
  }

  setRenderMode(mode: RenderMode): void {
    if (mode === this.renderMode) return;
    this.renderMode = mode;
    if (this.pictureOn) this.onPicture((this.pictureOn = false));
    this.restyle();
  }

  /**
   * Make the photorealistic picture of the view as it is now. Only in photorealistic mode. `layers`
   * has the layer heights each part is printed with; a part without them shows no layer lines.
   */
  takePicture(layers: ReadonlyMap<string, PrintLayers> = new Map()): void {
    if (this.renderMode !== 'photoreal') return;
    // A picture that is still up was made with the layers of its own time.
    if (this.pictureOn) this.setPicture(false);
    this.printLayers = layers;
    this.pictureAt = null;
    this.photo.reset();
    this.setPicture(true);
  }

  private setPicture(on: boolean): void {
    if (on !== this.pictureOn) {
      this.pictureOn = on;
      this.restyle();
      this.onPicture(on);
    }
    this.requestRender();
  }

  /** Everything a picture shows: the view, its size and the parts. */
  private pictureOf(): string {
    const parts = [...this.entries.values()].map(({ item, group }) => [item.id, item.meshKey, item.color, item.finish, item.pattern, item.role, item.error, group.visible, ...item.matrix]);
    const c = this.camera;
    // The size of the view is left out: a panel opening beside it makes the same picture again at the new size.
    return JSON.stringify([...c.position.toArray(), ...c.quaternion.toArray(), c.zoom, 'fov' in c ? c.fov : this.flatCamera.top, parts, [...this.cookieKeys.keys()]]);
  }

  private restyle(): void {
    this.reducedRatio = false;
    this.applyLighting();
    for (const e of this.entries.values()) this.styleEntry(e);
    this.syncTints();
    this.updateLabels();
    this.applyPixelRatio();
  }

  /** The soft light of a room, worked out on the graphics card. */
  private roomLight(): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    const light = pmrem.fromScene(room, 0.04).texture;
    room.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    pmrem.dispose();
    return light;
  }

  /**
   * The light of the room is worked out when the first thing is drawn that it falls on. On a computer without a graphics card that takes
   * seconds, and an empty plate, or a view under another page, looks the same without it.
   */
  private lightRoom(): void {
    if (this.envMap || this.look === 'performance' || !takesRoomLight(this.scene)) return;
    this.envMap = this.roomLight();
    this.scene.environment = this.envMap;
  }

  private draw(camera: THREE.Camera = this.camera): void {
    this.lightRoom();
    this.renderer.render(this.scene, camera);
  }

  /** Lights, environment and shadows for the current mode. */
  private applyLighting(): void {
    const mode = this.look;
    const photo = mode === 'photoreal';
    if (this.renderer.shadowMap.enabled !== photo) {
      this.renderer.shadowMap.enabled = photo;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      // Materials compiled without shadow support must be rebuilt.
      this.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true));
        else if (m) m.needsUpdate = true;
      });
    }
    this.scene.environment = mode === 'performance' ? null : this.envMap;
    this.scene.environmentIntensity = photo ? 0.4 : CAD_LIGHT.environment;
    // The room is modelled with Y up. In the picture its ceiling lights belong above the plate, or the
    // fronts of the parts reflect the dark floor.
    this.scene.environmentRotation.set(photo ? Math.PI / 2 : 0, 0, 0);
    // The picture's lights go past white, so it needs a tone curve. The working view has none: there
    // a surface shows exactly the colour that was chosen.
    const tone = photo ? PHOTO_TONE : THREE.NoToneMapping;
    if (this.renderer.toneMapping !== tone) {
      this.renderer.toneMapping = tone;
      this.scene.traverse((o) => {
        for (const m of [(o as THREE.Mesh).material].flat()) if (m) m.needsUpdate = true;
      });
    }
    this.cadLights.visible = !photo;
    const hemi = this.cadLights.children[0] as THREE.HemisphereLight;
    hemi.intensity = mode === 'performance' ? CAD_LIGHT.skyPerformance : CAD_LIGHT.sky;
    this.photo.lights.visible = false;
    this.plate.traverse((o) => (o.receiveShadow = true));
  }

  /** Photorealistic settings (background, samples) for the next picture. */
  setPhotoreal(s: Partial<PhotorealSettings>): void {
    this.photo.settings = { ...this.photo.settings, ...s };
    if (this.pictureOn) this.setPicture(false);
    this.requestRender();
  }

  get photoreal(): { settings: PhotorealSettings; on: boolean; samples: number; done: boolean } {
    return { settings: { ...this.photo.settings }, on: this.pictureOn, samples: this.photo.count, done: this.pictureOn && this.photo.done };
  }

  private renderPhotoreal(): void {
    const ground = this.photo.showGround;
    const plateVisible = this.plate.visible;
    const grid = this.workplaneGrid?.visible ?? false;
    const helper = this.gizmo.getHelper();
    const helperVisible = helper.visible;
    // Overlays (dimensions, arrows) are view aids, never part of the image.
    this.overlays.visible = false;
    this.plate.visible = !ground && plateVisible;
    if (this.workplaneGrid) this.workplaneGrid.visible = false;
    helper.visible = false;
    this.photo.lights.visible = true;
    (this.photo.lights.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh).visible = ground;
    this.lightRoom();
    this.photo.step(this.scene, this.camera);
    this.photo.present();
    // Gizmo on top of the image, if something is selected.
    this.photo.lights.visible = false;
    this.plate.visible = false;
    if (this.gizmo.object && helperVisible) {
      this.objects.visible = false;
      helper.visible = true;
      const bg = this.scene.background;
      this.scene.background = null;
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(this.scene, this.camera);
      this.renderer.autoClear = true;
      this.scene.background = bg;
      this.objects.visible = true;
    }
    helper.visible = helperVisible;
    this.plate.visible = plateVisible;
    this.overlays.visible = true;
    if (this.workplaneGrid) this.workplaneGrid.visible = grid;
  }

  get mode(): RenderMode {
    return this.renderMode;
  }

  setBuildPlate(width: number, depth: number): void {
    this.setPlates({ width, depth, pitch: width, names: ['Plate 1'], excluded: [], reach: null, active: 0 });
  }

  /** Draw the project's plates (size from the printer, one per project plate). */
  setPlates(layoutIn: PlateLayout): void {
    this.plateLayout = layoutIn;
    const layout: PlateLayout = { ...layoutIn, dark: this.dark };
    const key = JSON.stringify(layout);
    if (key === this.plateKey) return;
    this.plateKey = key;
    this.plateExtent = { min: [-layout.width / 2, -layout.depth / 2, 0], max: [(layout.names.length - 1) * layout.pitch + layout.width / 2, layout.depth / 2, 40] };
    const visible = this.plate.visible;
    this.scene.remove(this.plate);
    disposeObject(this.plate);
    this.plate = createPlates(layout);
    this.plate.visible = visible;
    this.plate.traverse((o) => (o.receiveShadow = true));
    this.scene.add(this.plate);
    this.applyDetail();
  }

  private workplane: { origin: Vec3; normal: Vec3; xDir: Vec3 } | null = null;
  setWorkplane(wp: { origin: Vec3; normal: Vec3; xDir: Vec3 } | null): void {
    this.workplane = wp;
    if (this.workplaneGrid) {
      this.scene.remove(this.workplaneGrid);
      disposeObject(this.workplaneGrid);
      this.workplaneGrid = null;
    }
    this.plate.visible = true;
    if (wp) {
      this.workplaneGrid = createWorkplaneGrid(wp, this.dark);
      this.scene.add(this.workplaneGrid);
    }
    this.applyDetail();
  }

  // ---------------------------------------------------------------- detail level and overlays

  /** Which overlays to draw. Only the view changes; the model and exports never do. */
  setDetail(flags: DetailFlags): void {
    this.detail = { ...flags };
    this.applyDetail();
  }

  /** Without the plate: a page that only shows the parts (the phone, W-27). */
  showPlate(on: boolean): void {
    this.noPlate = !on;
    this.plate.visible = on;
    this.applyDetail();
  }

  get detailFlags(): DetailFlags {
    return { ...this.detail };
  }

  private shown(key: LabelKey): boolean {
    if (key === 'placing' || key === 'snapping') return true;
    // Dimensions describe committed geometry: hide them while a drag moves the objects.
    return (this.detail[key] || (key === 'dimensions' && this.pieceSizes)) && !(key === 'dimensions' && (this.gizmoStart || this.placing));
  }

  /** Overlay visibility only (cheap; used around drags). */
  private refreshOverlays(): void {
    this.overlays.traverse((o) => {
      const key = o.userData.detail as DetailKey | undefined;
      if (key) o.visible = this.shown(key);
    });
    this.requestRender();
  }

  private applyDetail(): void {
    const apply = (o: THREE.Object3D) => {
      const key = o.userData.detail as DetailKey | undefined;
      if (key) o.visible = this.shown(key);
    };
    if (this.noPlate) this.plate.visible = false;
    this.plate.traverse(apply);
    this.workplaneGrid?.traverse(apply);
    this.overlays.traverse(apply);
    for (const e of this.entries.values()) {
      e.edges.visible = this.look !== 'photoreal' && this.detail.edges;
      this.tintEntry(e);
    }
    this.syncGizmo();
    this.requestRender();
  }

  private addLabel(key: LabelKey, text: string, at: Vec3, className: string, testId: string, along?: [Vec3, Vec3]): void {
    const el = document.createElement('div');
    el.className = `vp-label ${className}`;
    el.textContent = text;
    el.dataset.testid = testId;
    el.hidden = true;
    this.labelLayer.appendChild(el);
    this.labels.push({ el, at: new THREE.Vector3(...at), key, ...(along ? { along: [new THREE.Vector3(...along[0]), new THREE.Vector3(...along[1])] } : {}) });
  }

  private removeLabels(key: LabelKey): void {
    for (const l of this.labels) if (l.key === key) l.el.remove();
    this.labels = this.labels.filter((l) => l.key !== key);
  }

  /** The flat box of the chosen pieces, whose size is shown, and then those of their neighbours (world corners). */
  private pieceCorners: Vec3[][] = [];
  private piecesOnScreen(): ScreenBox[] {
    return this.pieceCorners.map((corners) => {
      const p = corners.map((q) => this.screenPoint(q)), x = p.map((q) => q[0]), y = p.map((q) => q[1]);
      return { left: Math.min(...x), right: Math.max(...x), top: Math.min(...y), bottom: Math.max(...y) };
    });
  }

  /** What floats over the view, for the sizes of chosen pieces to keep clear of. */
  floating: () => Iterable<Element> = () => [];
  private covered(): ScreenBox[] {
    const v = this.container.getBoundingClientRect();
    return [...this.floating()].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0)
      .map((r) => ({ left: r.left - v.left, right: r.right - v.left, top: r.top - v.top, bottom: r.bottom - v.top }));
  }

  /** Place the HTML labels over their world points after a render. */
  private updateLabels(): void {
    const show = this.look !== 'photoreal';
    this.labelLayer.hidden = !show;
    if (!show) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    const v = new THREE.Vector3();
    let taken: ScreenBox[] | null = null, shapes: ScreenBox[] | null = null;
    for (const l of this.labels) {
      if (!this.shown(l.key)) {
        l.el.hidden = true;
        continue;
      }
      if (l.along) {
        taken ??= this.covered();
        l.el.hidden = false;
        const size: [number, number] = [l.el.offsetWidth, l.el.offsetHeight];
        const [a, b] = l.along.map((q) => this.screenPoint([q.x, q.y, q.z])) as [[number, number], [number, number]];
        const at = v.copy(l.at).project(this.camera).z > 1 ? null : slideLabel(a, b, size, [w, h], taken, (shapes ??= this.piecesOnScreen()));
        l.el.hidden = !at;
        if (!at) continue;
        l.el.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -50%)`;
        taken.push({ left: at[0] - size[0] / 2, right: at[0] + size[0] / 2, top: at[1] - size[1] / 2, bottom: at[1] + size[1] / 2 });
        continue;
      }
      v.copy(l.at);
      if (l.key === 'axes' && this.axisArrows) v.multiplyScalar(this.axisArrows.scale.x);
      v.project(this.camera);
      const off = v.z < -1 || v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1;
      l.el.hidden = off;
      if (!off) l.el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
    }
  }

  private buildAxisArrows(): void {
    const g = new THREE.Group();
    g.userData.detail = 'axes';
    const dirs: Vec3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    dirs.forEach((d, i) => {
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(...d), new THREE.Vector3(0, 0, 0.05), AXIS_ARROW_MM, this.colours.axes[AXIS_NAMES[i]!], 5, 2.5);
      arrow.traverse((o) => {
        o.renderOrder = 10;
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m) overlayMaterial(m);
      });
      g.add(arrow);
      const tip = AXIS_ARROW_MM + 5;
      this.addLabel('axes', AXIS_NAMES[i]!.toUpperCase(), [d[0] * tip, d[1] * tip, d[2] * tip], `vp-label-axis vp-axis-${AXIS_NAMES[i]}`, `axis-label-${AXIS_NAMES[i]}`);
    });
    this.axisArrows = g;
    this.overlays.add(g);
  }

  private scaleAxisArrows(): void {
    if (!this.axisArrows) return;
    const s = ((this.flat ? distanceFor(this.halfHeight(), FOV_DEG) : this.camera.position.length()) * AXIS_ARROW_VIEW_FRACTION) / AXIS_ARROW_MM;
    this.axisArrows.scale.setScalar(Math.max(1e-3, s));
  }

  /**
   * Dimension lines for a world box (the selection's exact bounds), or none. `format` turns a
   * length in mm into label text, so labels match the rest of the app. `pieces`: the box is that of the chosen pieces, in the frame of
   * `matrix` (column-major). Their size is always shown, as in the 2D view, in `colour`, along the edges `far` names and off the
   * neighbours `near` where there is room.
   */
  setDimensions(box: { min: Vec3; max: Vec3 } | null, format: (mm: number) => string = formatMm, pieces: { matrix: readonly number[]; colour: string; far?: readonly [boolean, boolean]; near?: readonly { min: Vec3; max: Vec3 }[] } | null = null): void {
    this.pieceSizes = !!pieces && !!box;
    if (this.dimensionLinesObj) {
      this.overlays.remove(this.dimensionLinesObj);
      disposeObject(this.dimensionLinesObj);
      this.dimensionLinesObj = null;
    }
    this.removeLabels('dimensions');
    if (box) {
      const d = dimensionLines(box, undefined, pieces?.far), m = pieces && new THREE.Matrix4().fromArray(pieces.matrix as number[]);
      const w = (q: Vec3): Vec3 => (m ? new THREE.Vector3(...q).applyMatrix4(m).toArray() : q);
      this.pieceCorners = pieces ? [box, ...(pieces.near ?? [])].map((b) => [b.min[0], b.max[0]].flatMap((x) => [b.min[1], b.max[1]].map((y) => w([x, y, b.max[2]])))) : [];
      if (d.segments.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(d.segments, 3));
        if (m) geo.applyMatrix4(m);
        const obj = new THREE.LineSegments(geo, overlayMaterial(new THREE.LineBasicMaterial({ color: pieces?.colour ?? this.colours.overlay })));
        obj.renderOrder = 10;
        obj.userData.detail = 'dimensions';
        if (!pieces?.colour) obj.userData.themed = 'overlay' satisfies Themed;
        this.dimensionLinesObj = obj;
        this.overlays.add(obj);
      }
      for (const l of d.labels) {
        const axis = AXIS_NAMES[l.axis];
        const end = (sign: number): Vec3 => w(l.at.map((v, i) => (i === l.axis ? v + (sign * l.value) / 2 : v)) as Vec3);
        this.addLabel('dimensions', format(l.value), w(l.at), pieces ? 'vp-label-measure' : `vp-label-dim vp-axis-${axis}`, `dimension-${axis}`, pieces ? [end(-1), end(1)] : undefined);
      }
    }
    this.applyDetail();
  }

  /** The Measure tool's picked points: markers, the line between them and its length. */
  setMeasure(a: Vec3 | null, b: Vec3 | null, format: (mm: number) => string = formatMm): void {
    if (this.measureObj) {
      this.overlays.remove(this.measureObj);
      disposeObject(this.measureObj);
      this.measureObj = null;
    }
    this.removeLabels('measurements');
    const pts = [a, b].filter((p): p is Vec3 => !!p);
    if (pts.length) {
      const g = new THREE.Group();
      g.userData.detail = 'measurements';
      const markers = new THREE.BufferGeometry();
      markers.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
      const dots = new THREE.Points(markers, overlayMaterial(new THREE.PointsMaterial({ color: this.colours.accent, size: 8, sizeAttenuation: false })));
      dots.renderOrder = 11;
      dots.userData.themed = 'accent' satisfies Themed;
      g.add(dots);
      if (a && b) {
        const seg = new THREE.BufferGeometry();
        seg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([...a, ...b]), 3));
        const line = new THREE.LineSegments(seg, overlayMaterial(new THREE.LineBasicMaterial({ color: this.colours.accent })));
        line.renderOrder = 11;
        line.userData.themed = 'accent' satisfies Themed;
        g.add(line);
        const dist = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        this.addLabel('measurements', format(dist), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], 'vp-label-measure', 'measure-label');
      }
      this.measureObj = g;
      this.overlays.add(g);
    }
    this.applyDetail();
  }

  /**
   * Edit marks drawn over the model (always on top): polylines and points in world space, for an
   * edit in progress such as the part of an artwork line a cut will remove. Empty clears them.
   * Points in a colour of their `own` point something out and are larger.
   */
  setMarks(lines: readonly (readonly Vec3[])[], points: readonly Vec3[] = [], own?: string): void {
    const colour = own ?? this.colours.marks;
    const key = JSON.stringify([lines, points, own]);
    if (key === this.marksKey) return;
    this.marksKey = key;
    if (this.marksObj) {
      this.overlays.remove(this.marksObj);
      disposeObject(this.marksObj);
      this.marksObj = null;
    }
    if (lines.length || points.length) {
      const g = new THREE.Group();
      g.name = 'edit-marks';
      for (const l of lines) {
        if (l.length < 2) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(l.flat()), 3));
        const line = new THREE.Line(geo, overlayMaterial(new THREE.LineBasicMaterial({ color: colour })));
        line.renderOrder = 12;
        g.add(line);
      }
      if (points.length) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points.flat()), 3));
        const dots = new THREE.Points(geo, overlayMaterial(new THREE.PointsMaterial({ color: colour, size: own ? 15 : 9, sizeAttenuation: false })));
        dots.renderOrder = 12;
        g.add(dots);
      }
      if (!own) for (const o of g.children) o.userData.themed = 'marks' satisfies Themed;
      this.marksObj = g;
      this.overlays.add(g);
    }
    this.requestRender();
  }

  /**
   * Outlines of the artwork pieces selected in the 2D view, drawn over the model (world-space
   * closed loops; null or empty clears them), or of the chosen side of a part, which `fill` (world
   * triangles, see `faceTriangles`) also tints. With `colour` the outlines are those of tinted pieces (`setPieceTint`): in that colour,
   * and hidden behind other parts like the pieces. A view aid only.
   */
  setHighlight(loops: readonly (readonly Vec3[])[] | null, hover = false, fill?: Float32Array | null, colour?: string): void {
    const key = hover ? 'hoverObj' : 'highlightObj';
    if (this[key]) {
      this.overlays.remove(this[key]);
      disposeObject(this[key]);
      this[key] = null;
    }
    const segs: number[] = [];
    for (const loop of loops ?? [])
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i]!, b = loop[(i + 1) % loop.length]!;
        segs.push(a[0], a[1], a[2], b[0], b[1], b[2]);
      }
    if (segs.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(segs), 3));
      const plain = new THREE.LineBasicMaterial({ color: colour ?? (hover ? '#009eca' : '#ff8a00') });
      const line = new THREE.LineSegments(g, colour ? plain : overlayMaterial(plain));
      line.renderOrder = 12;
      line.name = hover ? 'piece-hover' : 'piece-highlight';
      let shown: THREE.Object3D = line;
      if (fill?.length) {
        const tint = new THREE.BufferGeometry();
        tint.setAttribute('position', new THREE.BufferAttribute(fill, 3));
        // Hidden behind other parts like the side itself, and drawn just in front of it.
        const mesh = new THREE.Mesh(tint, new THREE.MeshBasicMaterial({ color: '#ff8a00', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        mesh.name = 'face-highlight';
        shown = new THREE.Group().add(mesh, line);
      }
      this[key] = shown;
      this.overlays.add(shown);
    }
    this.requestRender();
  }

  /**
   * Show pieces of a stamp's picture in a colour of their own, top and walls; null puts it back. `hover`: the pieces under the pointer.
   * Nothing is rebuilt: the part's own triangles are drawn once more (see `pieceTint`).
   */
  setPieceTint(which: 'chosen' | 'hover', spec: PieceTint | null): void {
    const was = this.tints.get(which);
    if (was) {
      for (const m of was.meshes) m.removeFromParent();
      was.texture.dispose();
      this.tints.delete(which);
    }
    if (spec) this.tints.set(which, { spec, texture: maskTexture(spec.mask), meshes: [] });
    this.syncTints();
    this.requestRender();
  }


  /** Lay the tints on what is drawn now: a part that was built anew has other triangles. Their geometry stays the part's own. */
  private syncTints(): void {
    for (const [which, t] of this.tints) {
      const { spec } = t;
      for (const m of t.meshes.splice(0)) m.removeFromParent();
      if (this.look === 'photoreal') continue;
      const e = this.entries.get(spec.id);
      const lay = (on: THREE.Object3D, geometry: THREE.BufferGeometry, s: PieceTint) => {
        const key = `${which}:${t.meshes.length}`, material = this.tintMaterials.get(key) ?? new TintMaterial();
        this.tintMaterials.set(key, material);
        const m = new THREE.Mesh(geometry, material.show(s, t.texture, on !== e?.group));
        m.name = `pieces-${which}`;
        m.renderOrder = which === 'hover' ? 2 : 1;
        m.raycast = () => {};
        on.add(m);
        t.meshes.push(m);
      };
      if (e && e.item.id !== this.classMap?.id) lay(e.group, e.mesh.geometry, spec);
      for (const g of this.cookieKeys.values()) {
        if (!spec.cookies?.ids.includes(g.userData.cookie as string)) continue;
        const { base, height } = g.userData as { base: number; height: number }, { x, y, z } = g.position;
        const between: [number, number] = spec.cookies.raised ? [base + 0.02, height + 0.1] : [base - 0.05, height - 0.02];
        const toArt = new THREE.Matrix4().makeTranslation(-x, -y, -z).toArray();
        for (const m of [...g.children] as THREE.Mesh[]) if (m.name === 'cookie-dough') lay(g, m.geometry, { ...spec, toArt, between, rest: null });
      }
    }
  }

  /** The pieces now drawn in a colour of their own (for tests): the colour, how much the rest of the part is quietened, and on how many cookie surfaces. */
  tintDrawn(which: 'chosen' | 'hover'): { id: string; colour: string; rest: number; cookies: number } | null {
    const t = this.tints.get(which), on = t && this.entries.get(t.spec.id)?.group;
    if (!t || !t.meshes.length) return null;
    return { id: t.spec.id, colour: t.spec.colour, rest: t.spec.rest?.opacity ?? 0, cookies: t.meshes.filter((m) => m.parent !== on).length };
  }

  /** The colour of a part's edges as drawn now (for tests). */
  edgeColour(id: string): string | null {
    const e = this.entries.get(id);
    return e ? `#${(e.edges.material as THREE.LineBasicMaterial).color.getHexString()}` : null;
  }

  /** Show where a carried or dragged thing would land; null clears it. */
  setDropPreview(p: DropPreview | null): void {
    this.removeLabels('placing');
    if (!p) {
      if (this.dropObj) {
        for (const k of [...this.dropParts.keys()]) this.dropPart(k, null, null);
        this.overlays.remove(this.dropObj);
        this.dropObj = null;
      }
      return this.requestRender();
    }
    if (!this.dropObj) {
      this.dropObj = new THREE.Group();
      this.dropObj.name = 'drop-preview';
      this.overlays.add(this.dropObj);
    }
    const { place: colour, guide, grid } = this.colours.drop;
    this.dropAt = p.at;
    const loopSegments = (loops: readonly (readonly Vec3[])[]): Vec3[] => loops.flatMap((l) => l.flatMap((q, i) => [q, l[(i + 1) % l.length]!]));
    const lines = (pts: readonly Vec3[], color: string, opacity = 1, overlay = true): THREE.LineSegments | null => {
      if (!pts.length) return null;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
      const m = new THREE.LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false });
      const line = new THREE.LineSegments(geo, overlay ? overlayMaterial(m) : m);
      line.renderOrder = 12;
      return line;
    };
    this.dropPart('face', p.face, () => lines(loopSegments(p.face), colour));
    this.dropPart('grid', p.grid ?? null, () => lines(p.grid!, grid, 0.28, false));
    this.dropPart('outline', p.outline ?? null, () => {
      const g = new THREE.Group();
      const edge = lines(loopSegments(p.outline!), colour);
      if (!edge) return null;
      edge.name = 'ghost-lines';
      g.add(edge);
      // Filled, so it reads as a piece against the stamp and its selection outline.
      const tris = p.outline!.flatMap((l) => fillLoop(l));
      const fill = new THREE.BufferGeometry();
      fill.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
      const mesh = new THREE.Mesh(fill, overlayMaterial(new THREE.MeshBasicMaterial({ color: colour, opacity: 0.5, side: THREE.DoubleSide })));
      mesh.renderOrder = 11;
      g.add(mesh);
      return g;
    });
    this.dropPart('solid', p.solid ?? null, () => this.solidGhost(p.solid!, p.colour ?? colour));
    for (const k of ['outline', 'solid']) {
      const o = this.dropParts.get(k)?.obj;
      if (!o) continue;
      o.matrixAutoUpdate = false;
      o.matrix.fromArray(p.matrix as number[]);
      o.matrixWorldNeedsUpdate = true;
    }
    // New arrays on every move, and only a few points each.
    this.dropPart('guides', p.guides ?? null, () => lines(p.guides!, guide));
    this.dropPart('gaps', p.gaps ?? null, () => lines(p.gaps!.flatMap((g) => [g.from, g.to]), guide, 0.7));
    for (const g of p.gaps ?? []) this.addLabel('placing', g.text, [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2, (g.from[2] + g.to[2]) / 2], 'vp-label-gap', 'placing-gap');
    this.dropPart('at', p.at, () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p.at), 3));
      const dot = new THREE.Points(geo, overlayMaterial(new THREE.PointsMaterial({ color: colour, size: 7, sizeAttenuation: false })));
      dot.renderOrder = 12;
      return dot;
    });
    this.requestRender();
  }

  /** Keep, remake or remove one part of the placement preview. */
  private dropPart(name: string, from: unknown, make: (() => THREE.Object3D | null) | null): void {
    const old = this.dropParts.get(name);
    if (old && old.from === from) return;
    if (old) {
      this.dropObj!.remove(old.obj);
      disposeObject(old.obj);
      this.dropParts.delete(name);
    }
    const obj = from === null ? null : make?.();
    if (!obj) return;
    obj.name = `drop-${name}`;
    this.dropObj!.add(obj);
    this.dropParts.set(name, { from, obj });
  }

  /** A see-through copy of a solid with its edges. */
  private solidGhost(solid: GhostMesh | GhostExtrusion | string, colour: string): THREE.Object3D | null {
    let tri: THREE.BufferGeometry, edges: THREE.BufferGeometry;
    if (typeof solid === 'string') {
      const e = this.entries.get(solid);
      if (!e) return null;
      // A second geometry over the same buffers: the ghost can be freed without touching the object's.
      const share = (g: THREE.BufferGeometry) => {
        const c = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(g.attributes)) c.setAttribute(k, (a as THREE.BufferAttribute).clone());
        if (g.index) c.setIndex(g.index.clone());
        return c;
      };
      tri = share(e.mesh.geometry);
      edges = share(e.edges.geometry);
    } else if ('regions' in solid) {
      const path = (r: readonly (readonly [number, number])[]) => r.map(([x, y]) => new THREE.Vector2(x, y));
      const shapes = solid.regions.map((g) => {
        const s = new THREE.Shape(path(g.outer));
        s.holes = g.holes.map((h) => new THREE.Path(path(h)));
        return s;
      });
      tri = new THREE.ExtrudeGeometry(shapes, { depth: solid.height, bevelEnabled: false, steps: 1 });
      edges = new THREE.EdgesGeometry(tri, 25);
    } else {
      tri = new THREE.BufferGeometry();
      tri.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(solid.positions), 3));
      tri.setIndex(new THREE.BufferAttribute(Uint32Array.from(solid.indices), 1));
      edges = new THREE.EdgesGeometry(tri, 25);
      // Each triangle gets its own corners, so flat faces are shaded flat.
      const flat = tri.toNonIndexed();
      tri.dispose();
      tri = flat;
      tri.computeVertexNormals();
    }
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(tri, new THREE.MeshLambertMaterial({ color: colour, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    mesh.renderOrder = 9;
    const line = new THREE.LineSegments(edges, overlayMaterial(new THREE.LineBasicMaterial({ color: colour })));
    line.renderOrder = 11;
    line.name = 'ghost-lines';
    g.add(mesh, line);
    return g;
  }

  /** The drop preview now drawn (for tests): its centre, the ghost's place and how much of each part. */
  dropPreviewDrawn(): { at: Vec3; face: number; ghost: number; solid: boolean; matrix: number[]; grid: number; guides: number } | null {
    if (!this.dropObj) return null;
    const count = (o: THREE.Object3D | undefined) => ((o as THREE.LineSegments | undefined)?.geometry?.getAttribute('position')?.count ?? 0) / 2;
    const part = (n: string) => this.dropParts.get(n)?.obj;
    const ghost = part('solid') ?? part('outline');
    return { at: this.dropAt, face: count(part('face')), ghost: count(ghost?.getObjectByName('ghost-lines')), solid: !!part('solid'), matrix: ghost ? ghost.matrix.toArray() : [], grid: count(part('grid')), guides: count(part('guides')) };
  }

  /**
   * Something is being placed: the move handles and dimensions are put away, and the object being
   * carried (`hidden`) is not drawn in its old place.
   */
  setPlacing(on: boolean, hidden: string | null): void {
    this.placing = on;
    this.hiddenId = hidden;
    for (const [k, e] of this.entries) e.group.visible = k !== hidden;
    this.applyDetail();
  }

  /**
   * Lay a colour map on a part (null takes it away). The part's own surface is hidden under it and comes back with null. The map is
   * shaded like a part, its triangles sorted by class with one material each. A photorealistic picture on show is put away.
   */
  setClassMap(map: ClassMap | null): void {
    this.setClassFocus(null);
    const was = this.classMap?.id ?? null;
    if (this.classMap) {
      this.objects.remove(this.classMap.mesh);
      disposeObject(this.classMap.mesh);
      this.classMap = null;
    }
    if (map && map.colours.length && map.indices.length >= 3) {
      const tris = Math.floor(map.indices.length / 3), last = map.colours.length - 1, of = (t: number) => Math.min(map.classes[t] ?? 0, last);
      const counts = map.colours.map(() => 0);
      for (let t = 0; t < tris; t++) counts[of(t)]!++;
      // Corners of their own, in the order of their class: flat shading, and one draw group per class.
      const at = counts.map((_, c) => counts.slice(0, c).reduce((s, n) => s + n, 0)), pos = new Float32Array(9 * tris), p = map.positions, x = map.indices;
      for (let t = 0; t < tris; t++) {
        const o = 9 * at[of(t)]!++;
        for (let k = 0; k < 3; k++) {
          const i = 3 * x[3 * t + k]!;
          pos[o + 3 * k] = p[i]!;
          pos[o + 3 * k + 1] = p[i + 1]!;
          pos[o + 3 * k + 2] = p[i + 2]!;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      let first = 0;
      counts.forEach((n, c) => {
        if (n) geo.addGroup(3 * first, 3 * n, c);
        first += n;
      });
      // Pushed back like the parts' own surfaces, so their edges stay in front.
      const materials = map.colours.map((color) => new THREE.MeshLambertMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      const mesh = new THREE.Mesh(geo, materials);
      mesh.name = 'class-map';
      // With the parts, so it is drawn, and put away, as they are.
      this.objects.add(mesh);
      this.classMap = { id: map.id, mesh, positions: map.positions, indices: map.indices, counts };
      if (this.pictureOn) this.setPicture(false);
    }
    for (const id of new Set([was, this.classMap?.id ?? null])) {
      const e = id ? this.entries.get(id) : undefined;
      if (e) e.mesh.visible = e.item.id !== this.classMap?.id;
    }
    this.syncTints();
    this.requestRender();
  }

  private posedId: string | null = null;
  /** A part that is drawn as it is being bent instead (`posedPart.ts`); null for none. It can still be clicked. */
  hidePosed(id: string | null): void {
    this.posedId = id;
    for (const e of this.entries.values()) e.mesh.visible = e.item.id !== id && e.item.id !== this.classMap?.id;
    this.requestRender();
  }
  /** A material like the one a part is drawn with. */
  lookOf(id: string): THREE.MeshStandardMaterial | null { return (this.entries.get(id)?.mesh.material as THREE.MeshStandardMaterial | undefined)?.clone() ?? null; }

  /** Draw triangles of the colour map over everything, in `colour`: the place being shown. Null or none shows none. */
  setClassFocus(triangles: ArrayLike<number> | null, colour = '#e0457b'): void {
    if (this.classFocus) {
      this.overlays.remove(this.classFocus);
      disposeObject(this.classFocus);
      this.classFocus = null;
    }
    const map = this.classMap, tris = map ? map.indices.length / 3 : 0;
    const list = triangles ? Array.from(triangles).filter((t) => t >= 0 && t < tris) : [];
    if (map && list.length) {
      const pos = new Float32Array(9 * list.length);
      list.forEach((t, n) => {
        for (let k = 0; k < 3; k++) {
          const i = 3 * map.indices[3 * t + k]!;
          pos.set(map.positions.subarray(i, i + 3), 9 * n + 3 * k);
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mesh = new THREE.Mesh(geo, overlayMaterial(new THREE.MeshBasicMaterial({ color: colour, opacity: 0.6, side: THREE.DoubleSide })));
      mesh.renderOrder = 11;
      mesh.name = 'class-focus';
      this.classFocus = mesh;
      this.overlays.add(mesh);
    }
    this.requestRender();
  }

  /** The colour map now drawn (for tests): its part, triangles per class, triangles shown over it, and whether the part is hidden. */
  classMapDrawn(): { id: string; triangles: number[]; focus: number; hidden: boolean } | null {
    const m = this.classMap;
    if (!m) return null;
    const e = this.entries.get(m.id);
    return { id: m.id, triangles: [...m.counts], focus: (this.classFocus?.geometry.getAttribute('position')?.count ?? 0) / 3, hidden: !!e && !e.mesh.visible };
  }

  /** The edit marks now drawn (for tests): polyline and point counts. */
  marksDrawn(): { lines: number; points: number } {
    let lines = 0, points = 0;
    this.marksObj?.traverse((o) => {
      if ((o as THREE.Line).isLine) lines++;
      if ((o as THREE.Points).isPoints) points += ((o as THREE.Points).geometry.getAttribute('position')?.count ?? 0);
    });
    return { lines, points };
  }

  // ---------------------------------------------------------------- scene sync

  private acquireGeometry(key: string, m: ViewMesh) {
    let g = this.geometryCache.get(key);
    if (!g) {
      const tri = new THREE.BufferGeometry();
      tri.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      tri.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      if (m.colours) tri.setAttribute('color', new THREE.BufferAttribute(m.colours, 3, true));
      tri.setIndex(new THREE.BufferAttribute(m.indices, 1));
      // Before the picking tree reorders the triangles.
      vertexFaces(m);
      tri.computeBoundingSphere();
      tri.computeBoundingBox();
      if (key.startsWith('mesh-') && m.indices.length > 300000) {
        // Keep rendering while the worker builds the picking tree, without reordering the source.
        const worker = new Worker(new URL('./picking.worker.ts', import.meta.url), { type: 'module' });
        this.buildingTrees.set(tri, worker);
        worker.onmessage = ({ data }: MessageEvent<SerializedBVH>) => {
          if (!this.buildingTrees.delete(tri)) return;
          worker.terminate();
          tri.boundsTree = MeshBVH.deserialize(data, tri, { setIndex: false });
        };
        worker.onerror = () => { this.buildingTrees.delete(tri); worker.terminate(); };
        worker.postMessage({ positions: m.positions, indices: m.indices });
      } else (tri as unknown as { computeBoundsTree: () => void }).computeBoundsTree();
      const edges = new THREE.BufferGeometry();
      edges.setAttribute('position', new THREE.BufferAttribute(m.edges, 3));
      g = { tri, edges, refs: 0 };
      this.geometryCache.set(key, g);
    }
    g.refs++;
    return g;
  }

  private releaseGeometry(key: string): void {
    const g = this.geometryCache.get(key);
    if (!g) return;
    g.refs--;
    if (g.refs <= 0) {
      this.buildingTrees.get(g.tri)?.terminate();
      this.buildingTrees.delete(g.tri);
      (g.tri as unknown as { disposeBoundsTree: () => void }).disposeBoundsTree();
      g.tri.dispose();
      g.edges.dispose();
      this.geometryCache.delete(key);
    }
  }

  /** Replace the displayed items. Only changed entries are rebuilt. */
  setItems(items: readonly ViewItem[]): void {
    const seen = new Set<string>();
    for (const item of items) {
      seen.add(item.id);
      let e = this.entries.get(item.id);
      if (e && e.meshKey !== item.meshKey) {
        this.removeEntry(item.id);
        e = undefined;
      }
      if (!e) {
        const g = this.acquireGeometry(item.meshKey, item.mesh);
        const mesh = new THREE.Mesh(g.tri, this.makeMaterial(item, g.tri));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const edges = new THREE.LineSegments(g.edges, new THREE.LineBasicMaterial({ color: this.colours.edge.line }));
        const group = new THREE.Group();
        group.matrixAutoUpdate = false;
        group.add(mesh, edges);
        group.userData.id = item.id;
        mesh.userData.id = item.id;
        this.objects.add(group);
        e = { group, mesh, edges, meshKey: item.meshKey, item, materialKey: this.materialKey(item) };
        this.entries.set(item.id, e);
      }
      e.item = item;
      e.group.visible = item.id !== this.hiddenId;
      // Under a colour map its own surface is not drawn (setClassMap).
      e.mesh.visible = item.id !== this.classMap?.id && item.id !== this.posedId;
      e.group.matrix.fromArray(item.matrix as number[]);
      e.group.matrixWorldNeedsUpdate = true;
      this.styleEntry(e);
    }
    for (const id of [...this.entries.keys()]) if (!seen.has(id)) this.removeEntry(id);
    this.updateBounds();
    this.syncTints();
    this.syncGizmo();
    this.requestRender();
  }

  /** Number of cookie previews shown (tests). */
  cookieCount(): number {
    return this.cookieKeys.size;
  }

  /** The room the cookie previews take, or null when none is shown. */
  cookieBox(): { min: Vec3; max: Vec3 } | null {
    const box = new THREE.Box3();
    for (const g of this.cookieKeys.values()) box.union(new THREE.Box3().setFromObject(g));
    return box.isEmpty() ? null : { min: box.min.toArray(), max: box.max.toArray() };
  }

  /** Replace the display-only cookie previews. Unchanged keys keep their meshes. */
  setCookies(list: readonly CookieView[]): void {
    const keep = new Map<string, THREE.Group>();
    for (const c of list) {
      let g = this.cookieKeys.get(c.key);
      if (!g) {
        g = buildCookie(c);
        this.cookies.add(g);
      }
      g.position.set(c.position[0], c.position[1], c.position[2]);
      keep.set(c.key, g);
    }
    for (const [k, g] of this.cookieKeys) if (!keep.has(k)) {
      this.cookies.remove(g);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = m.material as THREE.Material | THREE.Material[] | undefined;
        for (const x of Array.isArray(mats) ? mats : mats ? [mats] : []) x.dispose();
      });
    }
    this.cookieKeys = keep;
    this.syncTints();
    this.requestRender();
  }

  /** World box of the solid objects (for photorealistic shadows). */
  private updateBounds(): void {
    const box = new THREE.Box3();
    for (const e of this.entries.values()) {
      const bb = e.mesh.geometry.boundingBox;
      if (bb && e.item.role !== 'hole') box.union(bb.clone().applyMatrix4(e.group.matrix));
    }
    if (box.equals(this.bounds)) return;
    this.bounds = box;
    this.photo.setBounds(box.clone());
  }

  private materialKey(item: ViewItem): string {
    return JSON.stringify([this.look, item.finish, item.role, item.pattern]);
  }

  private makeMaterial(item: ViewItem, geometry: THREE.BufferGeometry) {
    const material = this.baseMaterial(item, geometry);
    const box = geometry.boundingBox;
    if (item.role === 'hole' || !box) return material;
    if (this.look === 'photoreal') {
      decorateSpool(material, box, item.pattern);
      decoratePhoto(material, item.finish, this.printLayers.get(item.id), box.clone().applyMatrix4(new THREE.Matrix4().fromArray(item.matrix)).min.z);
    } else decorateSpool(material, box, item.pattern, item.finish);
    return material;
  }

  private baseMaterial(item: ViewItem, geometry: THREE.BufferGeometry): THREE.MeshLambertMaterial | THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial {
    const f = FINISHES[item.finish ?? 'basic'];
    // As in the other steps (`partsView.ts`): only a model of few triangles is a technical shape with hard edges.
    const common = { flatShading: item.meshKey.startsWith('mesh-') && (geometry.index?.count ?? 0) / 3 < FLAT_BELOW, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 };
    if (this.look === 'performance' && !f.metalness && !f.sheen) return new THREE.MeshLambertMaterial(common);
    if (this.look !== 'photoreal') {
      // A plain plastic sheen would lay white over the chosen colour; shiny finishes keep theirs.
      const shiny = f.metalness > 0 || f.sheen > 0 || f.clearcoat > 0.2;
      return new THREE.MeshPhysicalMaterial({ ...common, roughness: f.roughness, metalness: f.metalness, sheen: item.finish === 'silk' ? f.sheen : 0, sheenRoughness: 0.5, specularIntensity: shiny ? 1 : 0.1 });
    }
    return new THREE.MeshPhysicalMaterial({
      ...common,
      roughness: f.roughness,
      metalness: f.metalness,
      clearcoat: f.clearcoat,
      clearcoatRoughness: f.clearcoatRoughness,
      sheen: f.sheen,
      sheenRoughness: 0.5,
      transmission: f.transmission,
      thickness: f.transmission > 0 ? 2 : 0,
      ior: 1.5,
    });
  }

  /**
   * Errors are red. The outline shows the selection, so the colour being chosen stays true; a
   * selected object is tinted only while outlines are off.
   */
  private tintEntry(e: Entry): void {
    const tint = e.item.selected && !e.item.quiet && this.look !== 'photoreal' && !this.detail.edges;
    const pointed = e.item.id === this.pointedId && !e.item.selected && !e.item.quiet;
    (e.mesh.material as THREE.MeshStandardMaterial).emissive.set(e.item.error ? '#7a0000' : tint ? this.colours.selectedTint : pointed ? this.colours.pointedTint : '#000000');
  }

  private pointedId: string | null = null;
  /** Make one part stand out because it is pointed at in a list; null for none. A view aid only. */
  setPointed(id: string | null): void {
    if (id === this.pointedId) return;
    const was = this.pointedId;
    this.pointedId = id;
    for (const k of [was, id]) { const e = k ? this.entries.get(k) : undefined; if (e) this.styleEntry(e); }
    this.requestRender();
  }

  private styleEntry(e: Entry): void {
    const key = this.materialKey(e.item);
    if (key !== e.materialKey) {
      (e.mesh.material as THREE.Material).dispose();
      e.mesh.material = this.makeMaterial(e.item, e.mesh.geometry);
      e.materialKey = key;
    }
    const m = e.mesh.material as THREE.MeshStandardMaterial;
    const lm = e.edges.material as THREE.LineBasicMaterial;
    const { item } = e;
    const f = FINISHES[item.finish ?? 'basic'];
    const photo = this.look === 'photoreal';
    if (item.role === 'hole') {
      m.color.set('#9aa3b2');
      m.transparent = true;
      m.opacity = 0.35;
      m.depthWrite = false;
    } else {
      m.vertexColors = e.mesh.geometry.hasAttribute('color');
      m.color.set(m.vertexColors ? '#ffffff' : item.color);
      const seeThrough = !photo && f.opacity < 1;
      m.transparent = seeThrough;
      m.opacity = seeThrough ? f.opacity : 1;
      m.depthWrite = true;
      if (photo || item.finish === 'silk') (m as THREE.MeshPhysicalMaterial).sheenColor?.set(item.pattern ? '#ffffff' : item.color);
    }
    e.mesh.castShadow = item.role !== 'hole';
    e.edges.visible = !photo && this.detail.edges;
    // A clean image in photorealistic mode: only errors are tinted (the gizmo shows the selection).
    this.tintEntry(e);
    const { edge, selected, pointed } = this.colours, plain = !m.vertexColors && lightOf(item.color) < edge.darkBelow ? edge.onDark : edge.line;
    lm.color.set(item.quiet ? plain : item.selected ? selected : item.id === this.pointedId ? pointed : plain);
    lm.linewidth = 1;
    m.needsUpdate = true;
  }

  private removeEntry(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    this.objects.remove(e.group);
    (e.mesh.material as THREE.Material).dispose();
    (e.edges.material as THREE.Material).dispose();
    this.releaseGeometry(e.meshKey);
    this.entries.delete(id);
  }

  // ---------------------------------------------------------------- gizmo

  private gizmoTargets: string[] = [];
  private gizmoMode: GizmoMode = 'translate';
  private gizmoPivotMatrix: number[] | null = null;

  /**
   * Attach the gizmo to selected items. `pivotMatrix` places the gizmo (translation + rotation
   * of the pivot frame); scale mode uses the pivot's local axes. The handles follow the pointer;
   * `snapGizmo` decides where that goes.
   */
  setGizmo(ids: readonly string[], mode: GizmoMode, pivotMatrix: readonly number[] | null): void {
    this.gizmoTargets = [...ids];
    this.gizmoMode = mode;
    this.gizmoPivotMatrix = pivotMatrix ? [...pivotMatrix] : null;
    this.gizmo.setMode(mode);
    this.gizmo.setSpace(mode === 'translate' ? 'world' : 'local');
    this.syncGizmo();
  }

  private syncGizmo(): void {
    if (this.gizmoStart) return; // never move the pivot mid-drag
    // Hidden handles (detail level) also cannot be dragged: the gizmo is detached.
    if (this.placing || !this.detail.handles || this.gizmoTargets.length === 0 || !this.gizmoPivotMatrix || !this.gizmoTargets.every((id) => this.entries.has(id))) {
      this.gizmo.detach();
    } else {
      const m = new THREE.Matrix4().fromArray(this.gizmoPivotMatrix);
      m.decompose(this.pivot.position, this.pivot.quaternion, this.pivot.scale);
      this.pivot.scale.set(1, 1, 1);
      this.pivot.updateMatrixWorld(true);
      this.gizmo.attach(this.pivot);
    }
    this.requestRender();
  }

  private beginGizmo(): void {
    this.pivot.updateMatrixWorld(true);
    const objects = new Map<string, THREE.Matrix4>();
    for (const id of this.gizmoTargets) {
      const e = this.entries.get(id);
      if (e) objects.set(id, e.group.matrix.clone());
    }
    this.gizmoStart = { pivot: this.pivot.matrixWorld.clone(), at: this.pivot.position.clone(), turned: this.pivot.quaternion.clone(), objects };
    this.gizmoRaw = null;
    window.addEventListener('keydown', this.onGizmoKey, true);
    window.addEventListener('keyup', this.onGizmoKey, true);
    this.refreshOverlays();
    this.onGizmoStart([...objects.keys()]);
  }

  /** Alt pressed or released without moving the pointer: snapping goes off or on at once. */
  private readonly onGizmoKey = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Alt') return;
    // Alt alone would move the focus to the browser's menu.
    ev.preventDefault();
    this.gizmoPointer.alt = ev.type === 'keydown';
    this.previewGizmo();
  };

  /** What the handles made of the pointer. */
  private readGizmo(): GizmoDrag | null {
    const start = this.gizmoStart, axis = this.gizmo.axis;
    if (!start || !axis) return null;
    const own = axis === 'X' || axis === 'Y' || axis === 'Z', at = start.at.toArray();
    const move = this.pivot.position.clone().sub(start.at), turning = this.gizmo as unknown as { rotationAxis: THREE.Vector3; rotationAngle: number }, turnAxis = turning.rotationAxis.clone();
    if (own) turnAxis.applyQuaternion(start.turned);
    let turnDeg = THREE.MathUtils.radToDeg(turning.rotationAngle);
    // The handles turn by 20 / distance per mm of the pointer. The flat camera stands far away
    // whatever it shows, so there the distance is the one a view with perspective would have.
    const real = this.camera.position.distanceTo(start.at), seen = this.flat ? distanceFor(this.halfHeight(), FOV_DEG) : real;
    if (axis !== 'E') turnDeg *= real / seen;
    return {
      mode: this.gizmoMode,
      axes: [axis.includes('X'), axis.includes('Y'), axis.includes('Z')],
      move: move.toArray(), turnDeg, turnAxis: turnAxis.normalize().toArray(),
      degPerPx: THREE.MathUtils.radToDeg((20 / seen) * this.mmPerPixel(at)),
      scale: this.pivot.scale.toArray(), free: false, travelPx: 0,
    };
  }

  private currentDelta(): THREE.Matrix4 {
    this.pivot.updateMatrixWorld(true);
    return this.pivot.matrixWorld.clone().multiply(this.gizmoStart!.pivot.clone().invert());
  }

  private previewGizmo(): void {
    const start = this.gizmoStart, raw = this.gizmoRaw;
    if (!start || !raw) return;
    raw.free = this.gizmoPointer.alt;
    raw.travelPx = this.gizmoPointer.travelPx;
    const to = this.snapGizmo(raw), move = to?.move ?? raw.move;
    if (raw.mode === 'translate') this.pivot.position.set(start.at.x + move[0], start.at.y + move[1], start.at.z + move[2]);
    else if (raw.mode === 'rotate') this.pivot.quaternion.setFromAxisAngle(new THREE.Vector3(...raw.turnAxis), THREE.MathUtils.degToRad(to?.turnDeg ?? raw.turnDeg)).multiply(start.turned);
    else this.pivot.scale.set(...(to?.scale ?? raw.scale));
    this.drawSnap(to);
    const delta = this.currentDelta();
    for (const [id, was] of start.objects) {
      const e = this.entries.get(id);
      if (e) e.group.matrix.copy(delta.clone().multiply(was));
    }
    this.requestRender();
  }

  private endGizmo(): void {
    if (!this.gizmoStart) return;
    const delta = this.currentDelta();
    const s = this.pivot.scale;
    const p = this.pivot.position, from = this.gizmoStart.at;
    const result: GizmoResult = { delta: delta.toArray(), scale: [s.x, s.y, s.z], move: [p.x - from.x, p.y - from.y, p.z - from.z], mode: this.gizmoMode };
    this.gizmoStart = null;
    this.gizmoRaw = null;
    window.removeEventListener('keydown', this.onGizmoKey, true);
    window.removeEventListener('keyup', this.onGizmoKey, true);
    this.drawSnap(null);
    this.pivot.scale.set(1, 1, 1);
    // Not applyDetail: re-syncing the gizmo here would jump it back before the edit commits.
    this.refreshOverlays();
    this.onGizmoEnd(result);
  }

  get isDragging(): boolean {
    return this.gizmoStart !== null;
  }

  /** Show what a drag of the handles lines up with; null clears it. */
  private drawSnap(s: GizmoSnap | null): void {
    if (this.snapObj) {
      this.overlays.remove(this.snapObj);
      disposeObject(this.snapObj);
      this.snapObj = null;
    }
    this.removeLabels('snapping');
    const pts = [...(s?.guides ?? []), ...(s?.gaps ?? []).flatMap((g) => [g.from, g.to])];
    if (pts.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.flat()), 3));
      const line = new THREE.LineSegments(geo, overlayMaterial(new THREE.LineBasicMaterial({ color: this.colours.guide })));
      line.name = 'snap-guides';
      line.userData.themed = 'guide' satisfies Themed;
      line.renderOrder = 12;
      this.snapObj = line;
      this.overlays.add(line);
    }
    for (const g of s?.gaps ?? []) this.addLabel('snapping', g.text, [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2, (g.from[2] + g.to[2]) / 2], 'vp-label-gap', 'snap-label-3d');
    this.requestRender();
  }

  /** The snap lines now drawn (for tests): world points in pairs. */
  snapDrawn(): number[][] {
    const p = (this.snapObj as THREE.LineSegments | null)?.geometry.getAttribute('position');
    return p ? Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]) : [];
  }

  /** World box of a part as it is drawn, for when its exact one is not known yet. */
  drawnBox(id: string): { min: Vec3; max: Vec3 } | null {
    const e = this.entries.get(id);
    if (!e) return null;
    const turn = e.group.matrix.clone().setPosition(0, 0, 0), key = `${e.meshKey}|${turn.elements.join()}`;
    let box = this.drawnBoxes.get(key);
    if (!box) {
      box = new THREE.Box3().setFromBufferAttribute((e.mesh.geometry.getAttribute('position') as THREE.BufferAttribute).clone().applyMatrix4(turn));
      if (this.drawnBoxes.size > 256) this.drawnBoxes.clear();
      this.drawnBoxes.set(key, box);
    }
    const at = new THREE.Vector3().setFromMatrixPosition(e.group.matrix), min = box.min.clone().add(at), max = box.max.clone().add(at);
    return { min: min.toArray(), max: max.toArray() };
  }

  // ---------------------------------------------------------------- picking

  private raycaster = new THREE.Raycaster();

  private ndc(ev: { clientX: number; clientY: number }): THREE.Vector2 {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  }

  /** All that the ray now set meets and that is seen, nearest first: not what is cut away (`inside`). */
  private seenHits(meshes: THREE.Mesh[], both = false): { hits: THREE.Intersection[]; inner: PickHit | null } {
    const { origin, direction } = this.raycaster.ray, cut = this.inside.cut, span = seenSpan(cut, origin, direction);
    // Surfaces that face away are only hit when both sides count; nothing is drawn in between.
    const sides = meshes.map((m) => (m.material as THREE.Material).side);
    if (both || cut) meshes.forEach((m) => { (m.material as THREE.Material).side = THREE.DoubleSide; });
    const met = this.raycaster.intersectObjects(meshes, false);
    meshes.forEach((m, i) => { (m.material as THREE.Material).side = sides[i]!; });
    if (!cut) return { hits: met, inner: null };
    const { hits, inner } = seenOf(met, span, direction);
    const front = hits.filter((h) => both || !h.face || h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(direction) < 0);
    const at = origin.clone().addScaledVector(direction, span?.near ?? 0), n = cut.normal;
    return { hits: front, inner: inner ? { id: hits[0]!.object.userData.id as string, point: [at.x, at.y, at.z], normal: [-n.x, -n.y, -n.z], inner: true } : null };
  }

  /** `only`: hit this object alone, through anything in front of it. `except`: look through this one. */
  pick(ev: { clientX: number; clientY: number }, includeHoles = true, only: string | null = null, except: string | null = null): PickHit | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    (this.raycaster as unknown as { firstHitOnly: boolean }).firstHitOnly = false;
    // Prefer solids over translucent holes when both are hit at nearly the same depth.
    const { hits, inner } = this.seenHits(this.targets(includeHoles, only, except));
    // To choose by a click the cut will do; a place to put something needs a surface.
    if (inner) return includeHoles && only === null ? inner : null;
    return hits[0] ? this.pickHit(hits[0]) : null;
  }

  /** The view turns round a point as deep as what is under the pointer, so that zooming and moving stay as quick from close by. */
  private layTurn([x, y]: readonly [number, number]): void {
    if (this.flat) return;
    const camera = this.camera as THREE.PerspectiveCamera, meshes = this.targets(true, null, null).filter((m) => m.visible), box = new THREE.Box3();
    for (const m of meshes) { m.updateWorldMatrix(true, false); const b = m.geometry.boundingBox; if (b) box.union(b.clone().applyMatrix4(m.matrixWorld)); }
    turnRoundDepth(camera, this.controls, depthToTurn(camera, box, () => {
      const el = this.renderer.domElement;
      this.raycaster.setFromCamera(new THREE.Vector2((2 * x) / el.clientWidth - 1, 1 - (2 * y) / el.clientHeight), camera);
      (this.raycaster as unknown as { firstHitOnly: boolean }).firstHitOnly = !this.inside.cut;
      const { hits, inner } = this.seenHits(meshes), at = inner ? new THREE.Vector3(...inner.point) : hits[0]?.point;
      return at ? depthOf(camera, at) : Infinity;
    }));
  }

  /** Every surface along the view ray, nearest first, the far sides and undersides too. */
  pickAll(ev: { clientX: number; clientY: number }, only: string | null = null, except: string | null = null): PickHit[] {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    (this.raycaster as unknown as { firstHitOnly: boolean }).firstHitOnly = false;
    return this.seenHits(this.targets(false, only, except), true).hits.map((h) => this.pickHit(h)).filter((h): h is PickHit => !!h);
  }

  private targets(includeHoles: boolean, only: string | null, except: string | null): THREE.Mesh[] {
    return [...this.entries.values()].filter((e) => (includeHoles || e.item.role !== 'hole') && (only === null || e.mesh.userData.id === only) && (except === null || e.mesh.userData.id !== except)).map((e) => e.mesh);
  }

  private pickHit(hit: THREE.Intersection): PickHit | null {
    if (!hit.face) return null;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize();
    const mesh = hit.object as THREE.Mesh, { a, b, c } = hit.face, s = new THREE.Vector3();
    const [va, vb, vc] = [a, b, c].map((i) => mesh.getVertexPosition(i, new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3, THREE.Vector3];
    const bary = THREE.Triangle.getBarycoord(mesh.worldToLocal(hit.point.clone()), va, vb, vc, new THREE.Vector3());
    const normals = mesh.geometry.getAttribute('normal');
    if (bary && normals) {
      [a, b, c].forEach((i, k) => s.addScaledVector(new THREE.Vector3().fromBufferAttribute(normals, i), bary.getComponent(k)));
      s.transformDirection(mesh.matrixWorld);
    } else s.copy(n);
    return { id: mesh.userData.id as string, point: [hit.point.x, hit.point.y, hit.point.z], normal: [n.x, n.y, n.z], smooth: [s.x, s.y, s.z], vertex: a };
  }

  /** The whole face a pick landed on, from the display mesh; null when the mesh does not say. */
  faceOf(hit: PickHit): PickedFace | null {
    const e = this.entries.get(hit.id);
    const of = e && vertexFaces(e.item.mesh);
    if (!e || !of || hit.vertex === undefined) return null;
    const key = `${hit.id}|${e.meshKey}|${of[hit.vertex]}|${e.group.matrix.elements.join()}`;
    const known = this.faceCache.get(key);
    if (known) return known;
    const f = meshFace(e.item.mesh, hit.vertex);
    if (!f) return null;
    const w = (q: Vec3): Vec3 => { const v = new THREE.Vector3(...q).applyMatrix4(e.group.matrix); return [v.x, v.y, v.z]; };
    const n = new THREE.Vector3(...f.normal).transformDirection(e.group.matrix);
    const out: PickedFace = { key, planar: f.planar, normal: [n.x, n.y, n.z], middle: w(f.middle), loops: f.loops.map((l) => l.map(w)) };
    if (this.faceCache.size > 64) this.faceCache.clear();
    this.faceCache.set(key, out);
    return out;
  }

  /** The triangles (flat world xyz list) of the face under a pick, for `setHighlight`. Display mesh only. */
  faceTriangles(hit: PickHit): Float32Array | null {
    const e = this.entries.get(hit.id);
    if (!e || hit.vertex === undefined) return null;
    const v = new THREE.Vector3();
    const own = faceIndices(e.item.mesh, hit.vertex), out = new Float32Array(own.length * 3);
    own.forEach((k, i) => v.fromArray(e.item.mesh.positions, k * 3).applyMatrix4(e.group.matrix).toArray(out, i * 3));
    return out;
  }

  /** Millimetres one screen pixel covers at a world point. */
  mmPerPixel(at: Vec3): number {
    const depth = new THREE.Vector3(...at).sub(this.camera.position).dot(this.camera.getWorldDirection(new THREE.Vector3()));
    const half = this.flat ? this.halfHeight() : halfHeightAt(Math.max(depth, this.camera.near), FOV_DEG);
    return (2 * half) / Math.max(1, this.container.clientHeight);
  }

  /**
   * Millimetres along a direction that one screen pixel covers at a world point. A direction that
   * points at the viewer covers any number of them; it counts as a fifth of its length at least.
   */
  mmPerPixelAlong(at: Vec3, direction: Vec3): number {
    const step = 10 * this.mmPerPixel(at), a = this.screenPoint(at);
    const b = this.screenPoint([at[0] + direction[0] * step, at[1] + direction[1] * step, at[2] + direction[2] * step]);
    return step / Math.max(2, Math.hypot(b[0] - a[0], b[1] - a[1]));
  }

  /** Point on the build plate (Z=0) under the cursor, or null if looking away from it. */
  pickPlate(ev: { clientX: number; clientY: number }): Vec3 | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    const p = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p);
    return hit ? [p.x, p.y, p.z] : null;
  }

  /** Point under the cursor on any plane, or null when the view ray does not reach it. */
  pickPlane(ev: { clientX: number; clientY: number }, origin: Vec3, normal: Vec3): Vec3 | null {
    this.raycaster.setFromCamera(this.ndc(ev), this.camera);
    const n = new THREE.Vector3(...normal).normalize();
    const p = new THREE.Vector3();
    const hit = this.raycaster.ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(...origin)), p);
    return hit ? [p.x, p.y, p.z] : null;
  }

  screenPoint(point: Vec3): [number, number] {
    const v = new THREE.Vector3(...point).project(this.camera);
    return [(1 + v.x) * this.container.clientWidth / 2, (1 - v.y) * this.container.clientHeight / 2];
  }

  private installPointerHandlers(): void {
    const el = this.renderer.domElement;
    let down: { x: number; y: number; ev: PointerEvent } | null = null;
    el.addEventListener('pointerleave', () => this.onHover(null));
    let marquee: HTMLDivElement | null = null;
    const drop = (): void => {
      down = null;
      marquee?.remove();
      marquee = null;
    };
    el.addEventListener('pointerdown', (ev) => {
      // A second finger, or a hand beside the pen: whatever the first one began is given up.
      if (down) return drop();
      if (!ev.isPrimary || ev.button !== 0 || (this.gizmo as unknown as { axis: string | null }).axis) return;
      down = { x: ev.clientX, y: ev.clientY, ev };
    });
    for (const what of ['pointercancel', 'lostpointercapture'] as const) el.addEventListener(what, (ev) => { if (ev.pointerId === down?.ev.pointerId) drop(); });
    el.addEventListener('pointermove', (ev) => {
      if (!down) {
        if (ev.buttons === 0) this.onHover(this.pick(ev));
        return;
      }
      if (ev.pointerId !== down.ev.pointerId) return;
      const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
      if (!marquee && Math.hypot(dx, dy) > 5) {
        // A finger turns the view.
        if (ev.pointerType === 'touch') return drop();
        marquee = document.createElement('div');
        marquee.className = 'viewport-marquee';
        this.container.appendChild(marquee);
        el.setPointerCapture(ev.pointerId);
      }
      if (marquee) {
        const r = this.container.getBoundingClientRect();
        marquee.style.left = `${Math.min(ev.clientX, down.x) - r.left}px`;
        marquee.style.top = `${Math.min(ev.clientY, down.y) - r.top}px`;
        marquee.style.width = `${Math.abs(dx)}px`;
        marquee.style.height = `${Math.abs(dy)}px`;
      }
    });
    el.addEventListener('pointerup', (ev) => {
      if (!down || ev.button !== 0 || ev.pointerId !== down.ev.pointerId) return;
      const start = down;
      down = null;
      if (marquee) {
        marquee.remove();
        marquee = null;
        this.onBoxSelect(this.idsInRect(start, ev), ev.shiftKey || ev.ctrlKey || ev.metaKey);
        return;
      }
      if (this.isDragging) return;
      this.onPick(this.pick(ev), ev);
    });
  }

  /** Items whose projected bounding box lies fully inside the screen rectangle. */
  private idsInRect(a: { x: number; y: number }, b: { clientX: number; clientY: number }): string[] {
    const r = this.renderer.domElement.getBoundingClientRect();
    const x0 = Math.min(a.x, b.clientX) - r.left, x1 = Math.max(a.x, b.clientX) - r.left;
    const y0 = Math.min(a.y, b.clientY) - r.top, y1 = Math.max(a.y, b.clientY) - r.top;
    const out: string[] = [];
    const v = new THREE.Vector3();
    for (const [id, e] of this.entries) {
      const bb = e.mesh.geometry.boundingBox;
      if (!bb) continue;
      let inside = true;
      for (let i = 0; i < 8 && inside; i++) {
        v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z);
        v.applyMatrix4(e.group.matrix).project(this.camera);
        const sx = ((v.x + 1) / 2) * r.width, sy = ((1 - v.y) / 2) * r.height;
        inside = sx >= x0 && sx <= x1 && sy >= y0 && sy <= y1 && v.z < 1;
      }
      if (inside) out.push(id);
    }
    return out;
  }

  // ---------------------------------------------------------------- camera

  /** Called with the cube angles (degrees) whenever the view has turned; also once when set. */
  set onTurned(listener: ((a: { pitch: number; yaw: number }) => void) | null) {
    this.turnedListener = listener;
    this.lastAngles = null;
  }

  /** Turn the view to look from a direction. What it looks at and the distance stay. */
  lookFrom(direction: Vec3, animate = true): void {
    this.turn = cubeTurn(this.camera.position.clone().sub(this.controls.target), [...direction], performance.now(), animate ? undefined : 0);
    this.stepTurn();
  }

  /** The same by the name both 3D views have. */
  lookTo(direction: Vec3, animate = true): void { this.lookFrom(direction, animate); }

  /** Small square pictures of the parts alone, from these sides; the view stays as it is. Empty without parts. */
  sidePictures(ways: readonly Vec3[], size: number): string[] {
    const boxes = this.objects.children.filter((o) => o.visible).map((o) => new THREE.Box3().setFromObject(o)).filter((b) => !b.isEmpty());
    if (!boxes.length || this.pictureOn) return [];
    const box = boxes.reduce((a, b) => a.union(b), new THREE.Box3()), { center, radius } = box.getBoundingSphere(new THREE.Sphere());
    const eye = new THREE.PerspectiveCamera(35, 1, radius / 50, radius * 20), canvas = this.renderer.domElement, light = this.headLight.parent;
    const helpers = [this.overlays, this.plate, this.workplaneGrid, this.gizmo.getHelper(), this.cookies].filter((o): o is NonNullable<typeof o> => !!o?.visible);
    const px = Math.min(canvas.width, canvas.height), c = document.createElement('canvas');
    c.width = c.height = size;
    eye.up.set(0, 0, 1);
    eye.add(this.headLight);
    this.scene.add(eye);
    for (const o of helpers) o.visible = false;
    this.renderer.setViewport(0, 0, px / this.renderer.getPixelRatio(), px / this.renderer.getPixelRatio());
    try {
      return ways.map((way) => {
        eye.position.copy(center).addScaledVector(new THREE.Vector3(...way).normalize(), (radius * 1.02) / Math.sin(THREE.MathUtils.degToRad(eye.fov / 2)));
        eye.lookAt(center);
        this.draw(eye);
        c.getContext('2d')!.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, size, size);
        return c.toDataURL('image/jpeg', 0.8);
      });
    } finally {
      for (const o of helpers) o.visible = true;
      eye.removeFromParent();
      light?.add(this.headLight);
      const at = this.renderer.getSize(new THREE.Vector2());
      this.renderer.setViewport(0, 0, at.x, at.y);
      this.requestRender();
    }
  }

  /** Turn the view by a drag on the view cube, in pixels. */
  orbitBy(dx: number, dy: number): void {
    this.turn = null;
    this.placeCamera(orbitOffset(this.camera.position.clone().sub(this.controls.target), dx, dy));
  }

  private placeCamera(offset: THREE.Vector3): void {
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.requestRender();
  }

  private stepTurn(): void {
    if (this.turn) {
      const { offset, done } = turnOffset(this.turn, performance.now());
      if (done) this.turn = null;
      this.placeCamera(offset);
    }
    if (!this.turnedListener) return;
    const a = cubeAngles(this.camera.position.clone().sub(this.controls.target));
    if (this.lastAngles && Math.abs(a.pitch - this.lastAngles.pitch) + Math.abs(a.yaw - this.lastAngles.yaw) < 0.01) return;
    this.lastAngles = a;
    this.turnedListener(a);
  }

  /**
   * Frame a world box as `fit` does, with its middle at `at` (px from the view's top left) instead of the middle of the view: for a
   * place beside a panel that covers part of the view.
   */
  fitAt(box: { min: Vec3; max: Vec3 }, direction: Vec3 | undefined, at: readonly [number, number]): void {
    this.fit(box, direction);
    const w = this.container.clientWidth, h = Math.max(1, this.container.clientHeight), per = (2 * this.halfHeight()) / h;
    this.camera.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    // Moving the camera left moves what it sees to the right.
    const shift = right.multiplyScalar(-(at[0] - w / 2) * per).add(up.multiplyScalar((at[1] - h / 2) * per));
    this.controls.target.add(shift);
    this.camera.position.add(shift);
    this.controls.update();
    this.requestRender();
  }

  /** Frame a world-space box (or all plates when null). */
  fit(box: { min: Vec3; max: Vec3 } | null, direction?: Vec3): void {
    this.turn = null;
    const b = box ?? this.plateExtent;
    const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    const radius = Math.max(5, new THREE.Vector3(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]).length() / 2);
    const dir = direction
      ? new THREE.Vector3(...direction).normalize()
      : this.camera.position.clone().sub(this.controls.target).normalize();
    // OrbitControls keeps Z up; looking straight down is nudged slightly toward -Y so the
    // view stays well defined (top view shows +Y up on screen).
    if (Math.abs(dir.z) > 0.9999) dir.set(0, -0.002, Math.sign(dir.z)).normalize();
    const dist = (radius / Math.sin(THREE.MathUtils.degToRad(FOV_DEG / 2))) * 1.1;
    this.controls.target.copy(c);
    this.frame(dir, halfHeightAt(dist, FOV_DEG));
    if (!box) return;
    stepBack(this.camera, b, (by) => this.frame(dir, this.halfHeight() * by));
  }

  /**
   * Everything that is drawn, with the cookies beside the parts, as large as this view can show it. `fit`
   * leaves room for any direction in a wide window; in the narrow view of a phone the parts get tiny.
   */
  fitShown(): void {
    const boxes = [this.objects, this.cookies].flatMap((g) => g.children).filter((o) => o.visible).map((o) => new THREE.Box3().setFromObject(o)).filter((b) => !b.isEmpty());
    if (!boxes.length) return this.fit(null);
    const all = boxes.reduce((a, b) => a.union(b), new THREE.Box3());
    this.fit({ min: all.min.toArray(), max: all.max.toArray() });
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    const aspect = this.container.clientWidth / Math.max(1, this.container.clientHeight);
    // Coming closer, near corners grow faster than far ones: a few rounds settle it.
    for (let round = 0; round < 4; round++) {
      this.camera.updateMatrixWorld();
      const seen = new THREE.Box2(), corner = new THREE.Vector3();
      for (const { min, max } of boxes) for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(this.camera);
        seen.expandByPoint(new THREE.Vector2(corner.x, corner.y));
      }
      const half = this.halfHeight(), middle = seen.getCenter(new THREE.Vector2()), size = seen.getSize(new THREE.Vector2());
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      this.controls.target.addScaledVector(right, middle.x * half * aspect).addScaledVector(up, middle.y * half);
      this.frame(dir, half * (Math.max(size.x, size.y) / 2) * 1.06);
    }
  }

  get flat(): boolean {
    return this.camera === this.flatCamera;
  }

  /**
   * Draw without perspective, or with it again. The direction, and the size of what is looked at,
   * stay: only what is nearer or further away changes size.
   */
  setFlat(flat: boolean): void {
    if (flat === this.flat) return;
    // A turn under way keeps the distance of the camera it started with.
    this.turn = null;
    const half = this.halfHeight();
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.camera = flat ? this.flatCamera : this.depthCamera;
    this.camera.add(this.headLight);
    this.controls.object = this.camera;
    this.gizmo.camera = this.camera;
    this.frame(dir, half);
  }

  /** Where the view looks from, to come back to it later. */
  cameraView(): CameraView {
    const d = this.camera.position.clone().sub(this.controls.target).normalize();
    return { target: this.controls.target.toArray(), direction: d.toArray(), half: this.halfHeight() };
  }

  setCameraView(v: CameraView): void {
    this.turn = null;
    this.controls.target.set(...v.target);
    this.frame(new THREE.Vector3(...v.direction), v.half);
  }

  /** Half the height, in mm, that the view shows where it looks. */
  private halfHeight(): number {
    return this.flat ? this.flatCamera.top / this.flatCamera.zoom : halfHeightAt(this.camera.position.distanceTo(this.controls.target), FOV_DEG);
  }

  /** Look at the target from a direction, showing `half` mm above and below it. */
  private frame(dir: THREE.Vector3, half: number): void {
    if (this.flat) {
      this.flatCamera.zoom = this.flatCamera.top / half;
      this.flatCamera.updateProjectionMatrix();
    }
    this.camera.position.copy(this.controls.target).addScaledVector(dir, this.flat ? FLAT_DISTANCE_MM : distanceFor(half, FOV_DEG));
    this.camera.lookAt(this.controls.target);
    this.controls.update();
    this.requestRender();
  }

  /** Measured frame times while the viewport was actively rendering. */
  frameStats(): { frames: number; avgMs: number; p95Ms: number; fps: number } {
    const t = [...this.frameTimes].filter((x) => x > 0 && x < 1000);
    if (t.length === 0) return { frames: 0, avgMs: 0, p95Ms: 0, fps: 0 };
    const avg = t.reduce((s, x) => s + x, 0) / t.length;
    const sorted = [...t].sort((a, b) => a - b);
    return { frames: t.length, avgMs: avg, p95Ms: sorted[Math.floor(sorted.length * 0.95)] ?? avg, fps: 1000 / avg };
  }

  /** Benchmark: orbit the camera continuously for `ms` and report frame statistics. */
  async benchmarkOrbit(ms = 3000): Promise<{ frames: number; avgMs: number; p95Ms: number; fps: number; triangles: number }> {
    this.frameTimes = [];
    const start = performance.now();
    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    await new Promise<void>((resolve) => {
      const step = () => {
        const t = performance.now() - start;
        if (t >= ms) return resolve();
        const a = (t / ms) * Math.PI * 2;
        const o = offset.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), a);
        this.camera.position.copy(target.clone().add(o));
        this.camera.lookAt(target);
        this.requestRender();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    this.camera.position.copy(target.clone().add(offset));
    this.controls.update();
    return { ...this.frameStats(), triangles: this.renderer.info.render.triangles };
  }

  /** PNG of the view. In photorealistic mode, the image accumulated so far (without the gizmo). */
  screenshot(): string {
    if (this.pictureOn) {
      if (this.photo.count === 0) this.renderPhotoreal();
      this.photo.present();
    } else {
      this.draw();
    }
    return this.renderer.domElement.toDataURL('image/png');
  }

  readonly inside = new LookInside(() => this.requestRender());

  dispose(): void {
    this.inside.dispose();
    this.disposed = true;
    this.resizeObserver.disconnect();
    this.setPieceTint('chosen', null);
    this.setPieceTint('hover', null);
    for (const m of this.tintMaterials.values()) m.dispose();
    for (const id of [...this.entries.keys()]) this.removeEntry(id);
    this.setClassMap(null);
    window.removeEventListener('keydown', this.onGizmoKey, true);
    window.removeEventListener('keyup', this.onGizmoKey, true);
    this.gizmo.dispose();
    this.stopLaying();
    this.controls.dispose();
    disposeObject(this.plate);
    disposeObject(this.overlays);
    this.labelLayer.remove();
    this.photo.dispose();
    this.envMap?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** Whether anything shown is lit by `scene.environment`: Three.js uses it for these three kinds of material. */
export function takesRoomLight(o: THREE.Object3D): boolean {
  if (!o.visible) return false;
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  const lit = (x: THREE.Material): boolean => (x as THREE.MeshStandardMaterial).isMeshStandardMaterial || (x as THREE.MeshLambertMaterial).isMeshLambertMaterial || (x as THREE.MeshPhongMaterial).isMeshPhongMaterial;
  return (m ? (Array.isArray(m) ? m.some(lit) : lit(m)) : false) || o.children.some(takesRoomLight);
}

function disposeObject(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else mat?.dispose();
  });
}
