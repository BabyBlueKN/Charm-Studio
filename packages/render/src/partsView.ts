/**
 * The 3D view of a split model: its parts in their own colours, the plane about to cut, the places it goes through, and the
 * parts moved apart. Separate from `Viewport`, which shows the exact solids of a design. It only draws: it never changes a part.
 */
import { LookInside, seenSpan, type SeenSpan } from './lookInside';
import * as THREE from 'three';
import type { Vec3 } from '@charm-studio/core';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { beforeMoving, depthToTurn, turnRoundDepth } from './steadyView';
import { SEE_INSIDE, SeeInside, type Focus, type PlannedCut } from './seeInside';
import { cubeAngles, cubeTurn, orbitOffset, turnOffset, type CubeVec, type TurnedView } from './viewCube';
import { createBuildPlate } from './plate';
import { viewColours, workspaceDefaults, type ViewColours } from '@charm-studio/defaults';
import { ChosenRim } from './chosenRim';
import type { CameraView } from './viewport';
import { BEFORE, LightUp, LIT, PULL, seamLines, skinLine, type LitPoint, type LitShape } from './lightUp';
import { flatColours, flatShape, type PrintedPaint } from './printedLook';
import { placeUniforms, setPlaces, shadePlaces, type PartPlaces, type PlaceUniforms } from './placeColours';
import { goesOn, sendGoes, type Goes } from './goes';
import { linear, reached, roomFor } from './skinRoom';
import { SizeBox, type Note, type SizeShown } from './sizeBox';
import { behindFirst, DOT_REACH, dotMeant, dotsNear, dotsOnLine, gapOf, LINE_REACH, piecesNear, type Px } from './dotsHit';

export interface PartShape {
  positions: Float32Array;
  normals: Float32Array;
  colours?: Uint8Array;
  /** Place in the model's picture (`setPicture`), from the top left. */
  uv?: Float32Array;
  indices: Uint32Array;
  cut: { positions: Float32Array; indices: Uint32Array };
  /** While it is brushed there may be room for more: so many points and triangles of it are in use. */
  used?: { points: number; triangles: number };
  /** Its points go a share of this way (`setShare`). */
  goes?: Goes;
}
/** What changed on the skin of a part that is brushed. `at`: which points, in order, and what is known of each of them. */
export interface SkinMoved {
  at: Uint32Array;
  positions: Float32Array;
  normals: Float32Array;
  /** A 1 for each that is protected, shown in stripes. */
  kept?: Uint8Array;
  colours?: Uint8Array;
  uv?: Float32Array;
  /** How many points and triangles there are now, and the corners of the triangles that are others than before. */
  used?: { points: number; triangles: number };
  faces?: { at: Uint32Array; corners: Uint32Array };
}
export interface PartItem {
  id: string;
  shape: PartShape;
  /** Where the part goes when everything is fully apart, in mm. */
  way: Vec3;
  visible: boolean;
  /** Colour when parts are shown each in one colour, and of its cut faces. */
  tint: string;
  /** Places in colours of their own, over any others: only these change while a slider is dragged. */
  places?: PartPlaces | undefined;
  /** Only shown: clicks go through it. */
  loose?: boolean;
  /** Loose, but a plain click on it still counts (a peg): not while choosing, drawing or putting dots. */
  clickable?: boolean;
  /** A connector (a peg): drawn in cyan over the model with See through. */
  connector?: boolean;
  /** On a plate it can be taken hold of and moved (`onPartDrag`). */
  movable?: boolean;
  /** Shown in these filaments, as it will be printed, instead of the colours of the model. */
  printed?: PrintedPaint | null;
}
export interface PlaceItem { id: number; positions: Float32Array; indices: Uint32Array; chosen: boolean; /** Instead of the red of a cut. */ colour?: string; /** It can be dragged this way (`onPlaceDrag`), a unit vector. */ slides?: Vec3; /** The part it goes with; missing: the one being cut, or selected. */ part?: string }
export interface CutPlane { normal: Vec3; offset: number }

/** A plane as [x, y, z, d]: what gives less than 0 with it is cut away. */
export type CutAway = [number, number, number, number];
/** Cuts nothing away. */
const UNCUT = new THREE.Vector4(0, 0, 0, 1);
/** A place that slides is seen too much from straight before it to be dragged: the sine between the eye's way and its own. */
const STRAIGHT = 0.15;
/** So near the cut counts as on it, mm. */
const AWAY_MM = 1e-4;
const CUT_VARYING = 'varying float beyond;', CUT_VERTEX = `uniform vec4 cut; ${CUT_VARYING}`, CUT_AT = 'beyond = dot(cut, modelMatrix * vec4(position, 1.0));', CUT_AWAY = 'if (beyond < 0.0) discard;';
/** What a click means. `inner`: the cut through a part that is looked into, not its skin. */
type Picked = { place: number } | { part: string; inner?: boolean };

export interface PartsViewEvents {
  /** A click on a part, or on nothing. */
  onPart(id: string | null): void;
  /** A click on one of the places the plane goes through. */
  onPlace(id: number): void;
  /** A place that slides is dragged: how far along its way from where it was taken hold of. `done`: let go. */
  onPlaceDrag?(id: number, by: Vec3, done: boolean): void;
  /** The chosen connector is dragged: how far from where it was taken hold of, in the model's own place. `done`: let go. */
  onConnectorDrag?(by: Vec3, done: boolean): void;
  /** Its handle is dragged, to lean it: where the handle is held now, in the model's own place. */
  onConnectorTilt?(to: Vec3, done: boolean): void;
  /** A movable part is dragged over the plate: how far from where it was taken hold of. `done`: let go. `back`: given up, it is where it was. */
  onPartDrag?(id: string, by: Vec3, done: boolean, back?: boolean): void;
  /** A line drawn across the view, as the plane through it, seen from the camera; null when it was too short. */
  onLine(plane: { normal: Vec3; point: Vec3 } | null): void;
  /** While choosing: a click on a part, as a ray from the eye in the part's own place. */
  onSpot(id: string, from: Vec3, way: Vec3, /** Ctrl, Cmd or Shift was held. */ more: boolean): void;
  /** A click beside everything while clicks choose. */
  onSpotMissed?(more: boolean): void;
  /** A click on one of the points of `setLit`, while choosing. */
  onLit?(index: number): void;
  /** While hovering is on (`setHovering`): the pointer rests on a part, as a ray like `onSpot`; `id` is empty off all parts, and when the pointer left. */
  onHover?(id: string, from: Vec3, way: Vec3): void;
  /** While looping: a loop drawn around a place of a part, as the eye and the ways from it through the loop, in the part's own place. */
  onLoop?(id: string, eye: Vec3, ways: Vec3[]): void;
  /** While stroking: a line drawn across a part, as the eye and the ways from it through the line's points, in the part's own place. */
  onStroke?(id: string, eye: Vec3, ways: Vec3[]): void;
  /** While brushing: a stroke over the model, as the eye and the ways from it, close together, in the place of the part it began on. `cut`: what is cut away of the view there, which it does not meet. */
  onBrush?(id: string, eye: Vec3, ways: Vec3[], cut?: CutAway): void;
  /** While brushing `live`: the same bit by bit as the pointer goes on. `drop`: the stroke is given up. */
  onBrushLive?(id: string, eye: Vec3, ways: Vec3[], when: 'down' | 'move' | 'up' | 'drop', cut?: CutAway): void;
  /** While stroking: a line was drawn that does not cross a part from outside it to outside it again. */
  onStrokeMissed?(): void;
  /** While looping: a new loop is being drawn, so the last one no longer counts, whatever comes of the new one. */
  onLoopStart?(): void;
  /** While putting dots: a click on a dot chooses it (`choose`); a right-click takes it away (`remove`). */
  onDot?(index: number, act: 'choose' | 'remove'): void;
  /** While choosing or brushing: a right click that did not turn or move the view. */
  onTakeBack?(): void;
  /**
   * While putting dots: a dot is dragged, as the ray from the eye through the pointer to the part under it, in the part's own place;
   * `done` when let go. `id` is empty when it was let go off the part (or the drag was broken off): the dot stays where it last was.
   */
  onDotDrag?(index: number, id: string, from: Vec3, way: Vec3, done: boolean, /** Alt is held: not to an edge. */ free: boolean, /** It goes back to where it was, as if it had never been held. */ back?: boolean): void;
  /** While putting dots: a click on the line between dot `gap` and the next one, as a ray, for a dot there. */
  onSeamInsert?(gap: number, id: string, from: Vec3, way: Vec3): void;
  /** While putting dots: a click on the second edge number `k` of those shown beside the line. */
  onSeamOther?(k: number): void;
  /** While putting dots, once one is there: where the pointer rests, for the line to it; `id` is empty off the parts, over a dot or the line, and when it left. */
  onSeamAim?(id: string, from: Vec3, way: Vec3): void;
  /** Look behind: whether there was something behind the place that was asked for. */
  onBehind?(found: boolean): void;
}
/** A seam drawn dot by dot, as `setSeam` shows it: in the part's own place, x, y, z one after the other. `chosen`: the dot lit up. */
export interface SeamShown { line: Float32Array; dots: Float32Array; closed: boolean; chosen?: number | null; /** The dots the line was worked out for, when those are no longer `dots`: gaps are told by them. */ through?: Float32Array; /** A click on the first dot closes the loop: it is larger, and grows when the pointer is near. */ closes?: boolean; /** Second edges beside it, to choose by a click. */ others?: readonly Float32Array[]; /** Stretches of the line, by its points, shown in amber. */ amber?: readonly { from: number; to: number }[]; /** Stretches that go behind something, through the inside: dashed, and seen through what stands so far before them. */ dashed?: readonly { from: number; to: number; deepMm: number }[] }
/** Two parts that were one before, and where they met. */
export interface PartLink { between: readonly [string, string]; at: Vec3 }
/** Parts as they lie on the plates: turned by the rows of `turn`, then moved to `at`. Plates by their middle. */
export interface LaidOut { parts: Record<string, { turn: readonly [Vec3, Vec3, Vec3]; at: Vec3 }>; plates: readonly { x: number; y: number; widthMm: number; depthMm: number }[]; /** The first plate as a surface, not only its lines. */ filled?: boolean }
/** Triangles to show as chosen, and the line around them as pairs of points. */
export interface ChosenShape { tint?: Float32Array; positions: Float32Array; indices: Uint32Array; edge: Float32Array }

/** A picture of the parts from one side: `way` points from them to the eye. `box`: only this square of it, as shares from its top left. */
export interface Sight { way: Vec3; apart: number; only?: string; /** Parts that are hidden, and are on it all the same. */ also?: readonly string[]; box?: readonly [number, number, number, number] | undefined }

const FRONT: Vec3 = [0.28, -1, 0.22];
/** A marked place is shown with at least this share of the model around it. */
const PLACE_SHARE = 0.6;
/** Fewer triangles than this: a technical shape, shown with hard edges. */
export const FLAT_BELOW = 20000;
/** How many places along a line drawn across a part are looked at to find what it crosses: each is a picture of the parts to read. */
const PICKS = 25;

interface Shown { item: PartItem; group: THREE.Group; skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; cut: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; /** The skin in the colours of the model, and in filaments once it was shown so. */ plain: THREE.BufferGeometry; printed: { of: Uint8Array; /** What its colours were made of. */ by: string; geometry: THREE.BufferGeometry; points: Uint8Array } | null; /** What is protected on large triangles. */ pieces?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

/** The pointer has to stay about this long before what is under it is looked up, ms. */
const HOVER_MS = 40;
/** The first dot of a loop that can be closed, and with the pointer on it, px. */
const FIRST_PX = { rest: 17, near: 26 };
let dotDrawn: THREE.Texture | null = null, chosenDrawn: THREE.Texture | null = null;
/** A white dot with a rim in the colour of the line, so that it shows on a white model too. The chosen one is blue with a white rim, so that it shows on a dark one as well. */
function dotPicture(chosen = false): THREE.Texture {
  const drawn = chosen ? chosenDrawn : dotDrawn;
  if (drawn) return drawn;
  const c = document.createElement('canvas'), g = (c.width = c.height = 64, c.getContext('2d'))!;
  for (const [colour, r] of chosen ? ([['#ffffff', 31], ['#2f6bff', 24]] as const) : ([['#a3123c', 31], ['#ffffff', 21]] as const)) { g.fillStyle = colour; g.beginPath(); g.arc(32, 32, r, 0, 2 * Math.PI); g.fill(); }
  const made = new THREE.CanvasTexture(c);
  made.colorSpace = THREE.SRGBColorSpace;
  if (chosen) chosenDrawn = made; else dotDrawn = made;
  return made;
}

const SVG = 'http://www.w3.org/2000/svg';
/** How far from the eye something on a skin this far away may be to count as before it, mm: the seam is drawn half a percent nearer than it is. */
/** Parts of three.js shaders that leave out what lies before a plane, for the pictures that tell what is under the pointer. */
const CLIP = {
  vertexHead: '#include <clipping_planes_pars_vertex>',
  vertex: `
#if NUM_CLIPPING_PLANES > 0
vClipPosition = - mv.xyz;
#endif
`,
  fragmentHead: '#include <clipping_planes_pars_fragment>',
  fragment: '#include <clipping_planes_fragment>',
};
/** How much is still seen of what is faded to look behind it. */
const BEFORE_IT = 0.16;
const reaches = (skin: number): number => (1 + 0.005 * PULL.value) * skin + 0.5;
/** The angle of the view, and of the flat one: from so far away that what is nearer looks hardly larger. Degrees. */
const ANGLE = 35, FLAT_ANGLE = 2;
const halfAt = (degrees: number): number => Math.tan(THREE.MathUtils.degToRad(degrees / 2));

/** So far, pixels, the pointer may go and it was still a click: a finger is never quite still. */
const slack = (e: PointerEvent): number => (e.pointerType === 'touch' ? workspaceDefaults.tapPx : 4);

export class PartsView implements TurnedView {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(ANGLE, 1, 0.5, 5000);
  private readonly controls: OrbitControls;
  private readonly stopLaying: () => void;
  private readonly shown = new Map<string, Shown>();
  private readonly places = new THREE.Group();
  private readonly sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: viewColours.light.cut, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }));
  private readonly pickTarget = new THREE.WebGLRenderTarget(1, 1);
  private readonly resize: ResizeObserver;
  private readonly plane = { value: new THREE.Vector4(0, 0, 1, 1e9) };
  /** From each part to where it came from, as in an assembly drawing. */
  private readonly lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ dashSize: 2, gapSize: 1.4 }));
  private links: readonly PartLink[] = [];
  private ground: THREE.Group | null = null;
  private groundAt: { sizeMm: number; heightMm: number } | null = null;
  private dark = false;
  private look3d: ViewColours = viewColours.light;
  private readonly rim = new ChosenRim();
  private laid: LaidOut | null = null;
  private readonly plates = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true }));
  private readonly bed = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ depthWrite: false, transparent: true }));
  private apart = 0;
  /** Raises everything, so that no part sinks through the ground when parts move apart. */
  private lift = 0;
  private selected: string | null = null;
  /** Marked also when it is the only one. */
  private markLone = false;
  private cutting: { id: string; plane: CutPlane } | null = null;
  private single = false;
  private surface: THREE.Texture | null = null;
  private drawing = false;
  private choosing = false;
  private looping = false;
  /** While looping: the line drawn is open (a stroke across a part), not a loop around a place. */
  private stroking = false;
  private strokeMost = 2000;
  private strokeFree = false;
  private loop: { points: [number, number][]; svg: SVGSVGElement } | null = null;
  private readonly choice = new THREE.Group();
  private choiceOf: string | null = null;
  private dotting = false;
  /** Look behind: what lies before this plane is faded, and clicks go through it. */
  private behind: THREE.Plane | null = null;
  private behindNext = false;
  private readonly faded = new Map<string, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  private pointer: Px | null = null;
  private readonly seam = new THREE.Group();
  private seamOf: string | null = null;
  private readonly sizes = new SizeBox();
  /** Writing beside what is moved (`setNotes`), and the part it is in the place of. */
  private readonly notes = new SizeBox();
  private notesOf: string | null = null;
  private sizesOf: string | null = null;
  private seamNow: SeamShown | null = null;
  /** Which point of the line belongs to each dot, once asked for. */
  private seamPlaces: number[] | null = null;
  /** A dot being dragged: which, where the pointer is, whether it has moved yet, and the picture waited for. */
  private dragging: { index: number; at: Px; /** Where the dot was. */ was: Px; moved: boolean; pointer: number; wait: number; free: boolean } | null = null;
  /** The right button went down on this dot, and has not moved since. */
  private pressed: { index: number; at: Px } | null = null;
  /** The pointer, not pressed, to be looked at with the next picture. */
  private hover: { at: Px; wait: number } | null = null;
  /** The first dot of a loop that a click on it closes. */
  private firstDot: THREE.PointsMaterial | null = null;
  private readonly lit = new LightUp();
  private litOf: string | null = null;
  private litPoints: readonly LitPoint[] = [];
  private hovering = false;
  private resting: { at: Px; wait: ReturnType<typeof setTimeout> } | null = null;
  /** Kept for all the pictures of one pixel: a colour for each number, and one that shows how far away things are. */
  private readonly numbers: THREE.ShaderMaterial[] = [];
  private readonly depth = new THREE.ShaderMaterial({
    uniforms: { most: { value: 1 }, cut: { value: UNCUT.clone() } },
    clipping: true,
    vertexShader: `varying vec3 at; ${CUT_VERTEX}\n${CLIP.vertexHead}\nvoid main() { ${CUT_AT} vec4 mv = modelViewMatrix * vec4(position, 1.0); at = mv.xyz; gl_Position = projectionMatrix * mv; ${CLIP.vertex} }`,
    // The length is taken here: between the corners of a large triangle it is not the mean of theirs. Half clear: seen from within, as in `pick`.
    fragmentShader: `varying vec3 at; uniform float most; ${CUT_VARYING}\n${CLIP.fragmentHead}\nvoid main() {\n${CLIP.fragment}\n${CUT_AWAY} float d = floor(clamp(length(at) / most, 0.0, 1.0) * 16777215.0); float b = floor(d / 65536.0); float g = floor((d - b * 65536.0) / 256.0); float r = d - b * 65536.0 - g * 256.0; gl_FragColor = vec4(r / 255.0, g / 255.0, b / 255.0, gl_FrontFacing ? 1.0 : 0.5); }`,
    side: THREE.DoubleSide,
  });
  private line: { from: [number, number]; svg: SVGSVGElement } | null = null;
  private down: [number, number] | null = null;
  /** How far the pointer went from there at most, pixels: one that came back to where it began has not tapped. */
  private strayed = 0;
  private frame = 0;
  private tipping = 0;
  private gone = false;
  /** See through: the model faded, planned cuts and connectors drawn over it. */
  private readonly see = new SeeInside();
  private fading = 0;
  private placeList: readonly PlaceItem[] = [];

  constructor(private readonly host: HTMLElement, private readonly events: PartsViewEvents) {
    this.renderer = new THREE.WebGLRenderer({ stencil: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    const canvas = this.renderer.domElement;
    canvas.className = 'parts-canvas';
    canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application');
    canvas.setAttribute('aria-label', 'The model in 3D. Drag or use the arrow keys to turn it, scroll or use plus and minus to zoom.');
    host.appendChild(canvas);
    this.camera.up.set(0, 0, 1);
    const sky = new THREE.HemisphereLight('#ffffff', '#a0a0a0', 1.5), key = new THREE.DirectionalLight('#ffffff', 1.3), head = new THREE.DirectionalLight('#ffffff', 0.7);
    sky.position.set(0, 0, 1);
    key.position.set(150, -200, 300);
    this.camera.add(head);
    this.sheet.renderOrder = 2;
    this.sheet.visible = false;
    this.lines.frustumCulled = false;
    this.scene.add(sky, key, this.camera, this.places, this.choice, this.seam, this.sheet, this.lines, this.plates, this.see.overlay, this.lit.group, this.sizes.group, this.notes.group, this.rim.group);
    this.plates.visible = this.bed.visible = false;
    this.plates.add(this.bed);
    this.bed.renderOrder = -1;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.zoomToCursor = true;
    // As in the 3D Editor: right turns, middle moves. There left chooses, here it turns too.
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.controls.addEventListener('change', () => this.draw());
    this.stopLaying = beforeMoving(host, canvas, [1], (at) => this.layTurn(at));
    // Before the turning of the view hears of it: a press on a dot drags the dot, not the view.
    host.addEventListener('pointerdown', this.onDotDown, { capture: true });
    for (const what of ['pointerup', 'pointercancel'] as const) window.addEventListener(what, this.onFinger, { capture: true });
    canvas.addEventListener('contextmenu', this.onMenu);
    canvas.addEventListener('lostpointercapture', this.onLost);
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onCancel);
    canvas.addEventListener('pointerleave', this.onLeave);
    canvas.addEventListener('keydown', this.onKey);
    canvas.addEventListener('webglcontextrestored', () => this.draw());
    this.resize = new ResizeObserver(() => this.fitCanvas());
    this.resize.observe(host);
    this.setTheme('light');
    this.fitCanvas();
  }

  setTheme(theme: 'light' | 'dark'): void {
    const look = (this.look3d = viewColours[theme]);
    this.dark = theme === 'dark';
    this.scene.background = new THREE.Color(look.ground);
    this.lines.material.color.set(look.link);
    this.bed.material.color.set(look.laid.bed);
    this.sheet.material.color.set(look.cut);
    this.drawPlates();
    this.tintPlaces(this.see.isOn);
    this.see.setTheme(theme);
    this.lit.setTheme(theme);
    if (this.seamNow) this.setSeam(this.seamOf, this.seamNow);
    if (this.groundAt) this.setGround(this.groundAt.sizeMm, this.groundAt.heightMm);
    this.sizes.setTheme(theme);
    this.notes.setTheme(theme);
    if (this.shown.size) this.restyle();
    this.draw();
  }

  /** Keeps what is already drawn; shapes are only sent to the graphics card once. */
  setParts(items: readonly PartItem[]): void {
    const keep = new Set(items.map((i) => i.id));
    for (const [id, s] of this.shown) {
      const now = items.find((i) => i.id === id);
      if (keep.has(id) && now!.shape === s.item.shape) continue;
      this.free(s);
      this.shown.delete(id);
    }
    for (const item of items) {
      const s = this.shown.get(item.id) ?? this.build(item);
      s.item = item;
      this.shown.set(item.id, s);
    }
    this.restyle();
  }

  /** So much of its way a shape goes (`PartShape.goes`): one number for the graphics card, however large the model is. */
  setShare(shape: PartShape, share: number): void {
    if (!shape.goes) return;
    shape.goes.share.value = share;
    this.draw();
  }

  /**
   * Points of the skin of a part go to other places, while it is brushed: only these are sent to the graphics card. The numbers of its shape are
   * changed with it, so it has to be a shape of its own. Triangles may be divided as well, and be whole again.
   */
  movePoints(id: string, { at, positions, normals, kept, colours, uv, used, faces }: SkinMoved): void {
    const s = this.shown.get(id);
    if (!s || (!at.length && !faces?.at.length)) return;
    const g = s.skin.geometry, { shape } = s.item;
    if (used) roomFor(g, shape, used);
    if (faces?.at.length) {
      const index = g.getIndex()!, all = index.array as Uint32Array;
      faces.at.forEach((t, i) => { for (let k = 0; k < 3; k++) all[3 * t + k] = faces.corners[3 * i + k]!; });
      sendAt(index, faces.at, 3);
    }
    if (!at.length) return this.draw();
    if (colours && shape.colours) at.forEach((v, i) => { for (let k = 0; k < 3; k++) shape.colours![3 * v + k] = colours[3 * i + k]!; });
    const striped = g.hasAttribute('kept') || !!kept?.includes(1);
    if (striped && !g.hasAttribute('kept')) {
      g.setAttribute('kept', new THREE.BufferAttribute(new Uint8Array(g.getAttribute('position').count), 1, false));
      stripeKept(s.skin.material);
    }
    for (const [name, to, w] of [['position', positions, 3], ['normal', normals, 3], ...(striped && kept ? [['kept', kept, 1] as const] : []), ...(colours && shape.colours ? [['color', linear(colours), 3] as const] : []), ...(uv && shape.uv ? [['uv', uv, 2] as const] : [])] as const) {
      const a = g.getAttribute(name) as THREE.BufferAttribute, all = a.array as Float32Array;
      for (let i = 0; i < at.length; i++) for (let k = 0; k < w; k++) all[w * at[i]! + k] = to[w * i + k]!;
      sendAt(a, at, w);
    }
    reached(g, positions);
    this.draw();
  }
  /** Shows in stripes which corners of a part are protected, a 1 for each; null for none. Not when it is of another picture of the part. `pieces`: places on larger triangles, three points for each. */
  setKept(id: string, kept: Uint8Array | null, pieces: Float32Array | null = null): void {
    const s = this.shown.get(id), g = s?.skin.geometry, n = g?.getAttribute('position').count, used = s?.item.shape.used;
    if (s) this.keptPieces(s, pieces);
    if (!s || !g || (kept && kept.length !== (used?.points ?? n)) || (!kept && !g.hasAttribute('kept'))) return;
    const first = !g.hasAttribute('kept'), marks = new Uint8Array(n!);
    if (kept) marks.set(kept);
    g.setAttribute('kept', new THREE.BufferAttribute(marks, 1, false));
    if (first) stripeKept(s.skin.material);
    this.draw();
  }
  private keptPieces(s: Shown, pieces: Float32Array | null): void {
    if (s.pieces) { s.pieces.removeFromParent(); s.pieces.geometry.dispose(); s.pieces.material.dispose(); delete s.pieces; this.draw(); }
    if (!pieces?.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pieces, 3));
    // Only the dark stripes, laid just over the skin.
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.02, 0.09, 0.35), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    m.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nif (mod(gl_FragCoord.x + gl_FragCoord.y, 12.0) >= 5.0) discard;'); };
    s.pieces = new THREE.Mesh(g, m);
    // Not there for a click, which means the skin.
    s.pieces.raycast = () => undefined;
    s.skin.add(s.pieces);
    this.draw();
  }
  /** 0: together, 1: fully apart. */
  setApart(apart: number): void {
    this.apart = apart;
    this.restyle();
  }

  private tags: { el: HTMLElement; at: THREE.Vector3 }[] = [];
  /** Small signs over places of the plates, such as the turn of each part. They have the class `parts-tag`, and `data-wrong` where something is wrong. */
  setTags(list: readonly { at: Vec3; text: string; wrong?: boolean }[]): void {
    while (this.tags.length > list.length) this.tags.pop()!.el.remove();
    while (this.tags.length < list.length) { const el = document.createElement('span'); el.className = 'parts-tag'; el.setAttribute('aria-hidden', 'true'); this.host.appendChild(el); this.tags.push({ el, at: new THREE.Vector3() }); }
    list.forEach(({ at, text, wrong }, i) => { const t = this.tags[i]!; t.at.set(...at); if (t.el.textContent !== text) t.el.textContent = text; t.el.toggleAttribute('data-wrong', !!wrong); });
    this.draw();
  }
  private placeTags(): void {
    const { clientWidth: w, clientHeight: h } = this.host, v = new THREE.Vector3();
    for (const { el, at } of this.tags) { v.copy(at).project(this.camera); el.hidden = Math.abs(v.z) > 1; el.style.transform = `translate(${(((v.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - v.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`; }
  }

  /** Shows the parts as they lie on the plates; null: in their own places again. */
  setLaid(laid: LaidOut | null): void {
    if (laid === this.laid) return;
    this.laid = laid;
    this.drawPlates();
    const bed = laid?.filled ? laid.plates[0] : undefined;
    this.bed.visible = !!bed;
    if (bed) {
      this.bed.position.set(bed.x, bed.y, -0.1);
      this.bed.scale.set(bed.widthMm, bed.depthMm, 1);
    }
    this.renderer.domElement.dataset['plates'] = String(laid?.plates.length ?? 0);
    this.restyle();
  }
  private drawPlates(): void {
    this.plates.geometry.dispose();
    const points: number[] = [], colours: number[] = [], thin = new THREE.Color(this.look3d.laid.thin), thick = new THREE.Color(this.look3d.laid.thick);
    for (const { x, y, widthMm: w, depthMm: d } of this.laid?.plates ?? []) {
      const line = (x0: number, y0: number, x1: number, y1: number, c: THREE.Color): void => {
        points.push(x + x0, y + y0, -0.05, x + x1, y + y1, -0.05);
        colours.push(c.r, c.g, c.b, c.r, c.g, c.b);
      };
      for (let a = 0; a < w / 2; a += 20) for (const s of a ? [a, -a] : [0]) line(s, -d / 2, s, d / 2, thin);
      for (let b = 0; b < d / 2; b += 20) for (const s of b ? [b, -b] : [0]) line(-w / 2, s, w / 2, s, thin);
      for (const s of [-1, 1]) {
        line((s * w) / 2, -d / 2, (s * w) / 2, d / 2, thick);
        line(-w / 2, (s * d) / 2, w / 2, (s * d) / 2, thick);
      }
    }
    this.plates.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)).setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  }

  setLinks(links: readonly PartLink[]): void {
    this.links = links;
    this.restyle();
  }

  /** A line goes round it. `lone`: also when there are no others. */
  select(id: string | null, lone = false): void {
    this.selected = id;
    this.markLone = lone;
    this.restyle();
  }

  /** The picture on the surface of the model, for shapes with `uv`. */
  setPicture(picture: ImageBitmap | null): void {
    this.surface?.dispose();
    this.surface = picture && new THREE.Texture(picture);
    if (this.surface) {
      Object.assign(this.surface, { flipY: false, colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4, needsUpdate: true });
    }
    this.restyle();
  }

  /** Each part in one colour of its own, instead of the colours of the model. */
  setSingleColours(on: boolean): void {
    this.single = on;
    this.restyle();
  }

  setPlane(id: string | null, plane: CutPlane | null): void {
    this.cutting = id && plane ? { id, plane } : null;
    this.restyle();
  }

  setPlaces(list: readonly PlaceItem[]): void {
    this.placeList = list;
    for (const m of [...this.places.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      m.geometry.dispose();
      m.material.dispose();
      m.removeFromParent();
    }
    for (const p of list) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(p.positions, 3));
      g.setIndex(new THREE.BufferAttribute(p.indices, 1));
      // Seen through the model: the place is inside it.
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide, depthTest: false }));
      m.renderOrder = 3;
      m.userData = { place: p.id, chosen: p.chosen, colour: p.colour, part: p.part };
      this.places.add(m);
    }
    this.tintPlaces(this.see.isOn);
    this.restyle();
  }
  /** The colour of each place: with See through, a place to be cut is a planned cut face like the others, orange. */
  private tintPlaces(seeInside: boolean): void {
    for (const m of this.places.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) {
      const { chosen, colour } = m.userData as { chosen: boolean; colour?: string }, planned = seeInside && chosen && !colour;
      m.material.color.set(planned ? SEE_INSIDE.cut.colour : chosen ? (colour ?? this.look3d.cut) : this.look3d.left);
      m.material.opacity = planned ? SEE_INSIDE.cut.opacity : chosen ? 0.75 : 0.45;
    }
  }

  /**
   * See through: fades the model to `SEE_INSIDE.model` (at once with `prefers-reduced-motion`) and draws the planned cut faces in
   * orange and the connectors in cyan over it. Off: everything it drew is freed.
   */
  setSeeInside(on: boolean): void {
    if (on === this.see.isOn) return;
    this.see.setOn(on);
    this.tintPlaces(on);
    this.fadeOver();
  }
  /** One joint shown through its parts as long as it is chosen (CX-57); null: none. */
  setFocus(focus: Focus | null): void {
    if (focus === this.see.focusNow) return;
    const was = this.see.target;
    this.see.setFocus(focus);
    if (!focus?.grab) this.letGo(true);
    if (this.see.target !== was) this.fadeOver();
    this.draw();
  }
  private fadeOver(): void {
    cancelAnimationFrame(this.fading);
    const from = this.see.level, to = this.see.target, time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : SEE_INSIDE.fadeMs, start = performance.now();
    const step = (now: number): void => {
      const t = time ? Math.min(1, Math.max(0, (now - start) / time)) : 1;
      this.see.setLevel(from + (to - from) * t);
      this.draw();
      this.fading = t < 1 ? requestAnimationFrame(step) : 0;
    };
    if (!time) step(start);
    else this.fading = requestAnimationFrame(step);
  }

  /** The cuts the plan will make, shown with See through: flat ones as the face they cut, the others as the line they follow. */
  setPlanned(list: readonly PlannedCut[]): void {
    this.see.setPlanned(list);
    this.draw();
  }
  /** Where the eye is, how wide it sees (degrees) and how far the skin under a point of the view is from it, mm: for tests. */
  standing(x: number, y: number): { eye: Vec3; fov: number; far: number } { return { eye: this.camera.position.toArray() as Vec3, fov: this.camera.fov, far: this.depthAt(x, y) }; }

  /** Where the model is looked at from, for tests: which way the eye is from the middle of the view, and how far, mm. */
  lookingFrom(): { way: Vec3; mm: number } {
    const from = this.camera.position.clone().sub(this.controls.target), mm = from.length();
    return { way: from.normalize().toArray() as Vec3, mm };
  }
  /** What See through shows now, for tests: the model's opacity, planned cut faces (places to be cut among them) and connectors drawn. */
  seeing(): { on: boolean; model: number; cuts: number; connectors: number; depthTest: boolean; focus: { near: string[]; shapes: string[]; plug: Px | null; handle: Px | null } | null } {
    const focus = this.see.focusNow, plug = this.see.plugs[0] as THREE.Mesh | undefined, mid = new THREE.Vector3();
    if (plug) { plug.updateWorldMatrix(true, false); plug.geometry.computeBoundingBox(); plug.geometry.boundingBox!.getCenter(mid).applyMatrix4(plug.matrixWorld).project(this.camera); }
    const { cuts, connectors, meshes } = this.see.counts(), places = this.see.isOn ? this.placeList.filter((p) => p.chosen && !p.colour).length : 0;
    return { on: this.see.isOn, model: this.see.level, cuts: cuts + places, connectors, depthTest: meshes.some((m) => ((m as THREE.Mesh).material as THREE.Material).depthTest), focus: focus && { near: [...focus.near], shapes: focus.shapes.map((s) => `${s.kind} ${s.parts.join('+')}`), plug: plug ? [((mid.x + 1) / 2) * this.host.clientWidth, ((1 - mid.y) / 2) * this.host.clientHeight] : null, handle: this.handleShown() } };
  }
  private handleShown(): Px | null {
    const p = this.see.handleAt(this.camera, this.host.clientHeight)?.at.project(this.camera);
    return p ? [((p.x + 1) / 2) * this.host.clientWidth, ((1 - p.y) / 2) * this.host.clientHeight] : null;
  }

  /** The connector being dragged over its cut: where the pointer took hold of it, on the plane it goes along. */
  private grabbed: { pointer: number; plane: THREE.Plane; from: THREE.Vector3; last: Vec3; wait: number; at: Px; /** It has begun to move: a finger is never quite still. */ going: boolean; /** What was told of it at first. */ start: Vec3; tilts?: true; part?: string; /** A place that slides, and the way it does. */ place?: { id: number; way: THREE.Vector3 } } | null = null;
  /** The handle to lean the connector by, when the pointer is on it. */
  private knobAt(at: Px, reach: number): { at: THREE.Vector3; moved: THREE.Vector3 } | null {
    this.camera.updateMatrixWorld();
    const h = this.see.handleAt(this.camera, this.host.clientHeight), base = this.see.focusNow?.handle?.base;
    if (!h || !base || (this.cut?.distanceToPoint(h.at) ?? 0) < 0) return null;
    const p = h.at.clone().project(this.camera);
    return Math.hypot(((p.x + 1) / 2) * this.host.clientWidth - at[0], ((1 - p.y) / 2) * this.host.clientHeight - at[1]) <= reach ? { at: h.at, moved: h.base.clone().sub(new THREE.Vector3(...base)) } : null;
  }
  private rayAt(at: Px): THREE.Raycaster {
    this.camera.updateMatrixWorld();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((at[0] / this.host.clientWidth) * 2 - 1, 1 - (at[1] / this.host.clientHeight) * 2), this.camera);
    return ray;
  }
  /** The movable part under the pointer, and where it is touched. */
  private overMovable(at: Px): { id: string; point: THREE.Vector3 } | null {
    const list = this.laid ? [...this.shown].filter(([, s]) => s.item.movable && s.group.visible) : [];
    if (!list.length) return null;
    const hit = this.seenHits(at, list.map(([, s]) => s.skin))[0], span = this.span(at);
    if (span?.open) {
      // On the cut through a part itself.
      const on = this.pick(at[0], at[1]);
      if (on && 'part' in on && on.inner) return list.some(([id]) => id === on.part) ? { id: on.part, point: this.ray(at).multiplyScalar(span.near).add(this.camera.position) } : null;
    }
    return hit ? { id: list.find(([, s]) => s.skin === hit.object)![0], point: hit.point } : null;
  }
  private overPlug(at: Px): THREE.Intersection | undefined { return this.seenHits(at, this.see.plugs)[0]; }
  /** What a view line meets of these, without what is cut away (`inside`). */
  private seenHits(at: Px, of: THREE.Object3D[]): THREE.Intersection[] {
    const span = this.span(at);
    return span ? this.rayAt(at).intersectObjects(of, false).filter((h) => h.distance >= span.near - AWAY_MM && h.distance <= span.far + AWAY_MM) : [];
  }
  /** What is cut away of the view now; null for nothing, and never in a picture. */
  private get cut(): THREE.Plane | null { return this.away ? null : this.inside.cut; }
  private span(at: readonly [number, number]): SeenSpan | null { return seenSpan(this.cut, this.camera.position, this.ray(at)); }
  private cutFor(m: THREE.ShaderMaterial): void {
    const c = this.cut, to = m.uniforms['cut']!.value as THREE.Vector4;
    if (c) to.set(c.normal.x, c.normal.y, c.normal.z, c.constant);
    else to.copy(UNCUT);
  }
  /** The same plane in the place of a part, for what is worked out from the eye there. */
  private cutOf(id: string): CutAway | undefined {
    const c = this.cut, off = this.offsetOf(id);
    return c ? [c.normal.x, c.normal.y, c.normal.z, c.constant + c.normal.x * off[0] + c.normal.y * off[1] + c.normal.z * off[2]] : undefined;
  }
  /** Whether a press takes hold of the connector: then the view does not turn. */
  private takeHold(e: PointerEvent): boolean {
    const grab = this.see.focusNow?.grab, plugs = this.see.plugs, at = this.place(e), on = e.button === 0 && !this.down && this.events.onPartDrag ? this.overMovable(at) : null, front = on && this.pick(at[0], at[1]);
    // Only where nothing stands before it.
    if (on && front && 'part' in front && front.part === on.id) {
      this.grabbed = { pointer: e.pointerId, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1), on.point), from: on.point, last: [0, 0, 0], wait: 0, at, going: e.pointerType !== 'touch', start: [0, 0, 0], part: on.id };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.renderer.domElement.style.cursor = 'grabbing';
      return true;
    }
    if (e.button === 0 && !this.down && this.holdPlace(e, at)) return true;
    if (!grab || !plugs.length || e.button !== 0 || this.down) return false;
    const knob = this.knobAt(at, e.pointerType === 'touch' ? 24 : 13);
    if (knob) {
      const start = knob.at.clone().sub(knob.moved).toArray() as Vec3;
      this.grabbed = { pointer: e.pointerId, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()), knob.at), from: knob.moved, last: start, start, wait: 0, at, going: e.pointerType !== 'touch', tilts: true };
      this.renderer.domElement.setPointerCapture(e.pointerId);
      this.renderer.domElement.style.cursor = 'grabbing';
      return true;
    }
    const hit = this.overPlug(at), look = this.rayAt(at).ray;
    if (!hit) return false;
    // Seen along the cut, the pointer hardly moves over it: then it is moved as seen, and what goes along the cut counts.
    const way = new THREE.Vector3(...grab.way), plane = new THREE.Plane().setFromNormalAndCoplanarPoint(Math.abs(look.direction.dot(way)) < 0.25 ? look.direction.clone() : way, hit.point), from = look.intersectPlane(plane, new THREE.Vector3());
    if (!from) return false;
    this.grabbed = { pointer: e.pointerId, plane, from, last: [0, 0, 0], wait: 0, at, going: e.pointerType !== 'touch', start: [0, 0, 0] };
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
    return true;
  }
  /** The nearest place under the pointer that slides. */
  private overSlide(at: Px): { id: number; way: THREE.Vector3; point: THREE.Vector3 } | null {
    const list = this.events.onPlaceDrag ? this.placeList.filter((p) => p.slides) : [], of = list.length ? this.places.children.filter((m) => list.some((p) => p.id === m.userData['place'])) : [], hit = of.length ? this.seenHits(at, of)[0] : undefined, item = hit && list.find((p) => p.id === hit.object.userData['place']);
    return hit && item ? { id: item.id, way: new THREE.Vector3(...item.slides!), point: hit.point } : null;
  }
  /** Takes hold of it: the pointer goes over the plane that holds its way and is seen as straight as can be. Looked at from straight before it, it cannot be moved: the view turns. */
  private holdPlace(e: PointerEvent, at: Px): boolean {
    const on = this.overSlide(at), look = this.rayAt(at).ray.direction, across = on && look.clone().addScaledVector(on.way, -look.dot(on.way));
    if (!on || !across || across.length() < STRAIGHT) return false;
    this.grabbed = { pointer: e.pointerId, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(across.normalize(), on.point), from: on.point, last: [0, 0, 0], wait: 0, at, going: false, start: [0, 0, 0], place: { id: on.id, way: on.way } };
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = 'grabbing';
    return true;
  }
  private moveHeld(at: Px, done: boolean): void {
    const h = this.grabbed;
    if (!h) return;
    const to = this.rayAt(at).ray.intersectPlane(h.plane, new THREE.Vector3());
    if (to) h.last = to.sub(h.from).toArray() as Vec3;
    this.tellHeld(h, done);
  }
  private tellHeld(h: NonNullable<PartsView['grabbed']>, done: boolean): void {
    if (h.place) this.events.onPlaceDrag?.(h.place.id, h.place.way.clone().multiplyScalar(h.place.way.dot(new THREE.Vector3(...h.last))).toArray() as Vec3, done);
    else if (h.part !== undefined) this.events.onPartDrag?.(h.part, h.last, done);
    else if (h.tilts) this.events.onConnectorTilt?.(h.last, done);
    else this.events.onConnectorDrag?.(h.last, done);
  }
  /** Lets the connector go. `drop`: where it was, as if it had not been moved further. */
  private letGo(drop: boolean, at?: Px): void {
    const h = this.grabbed;
    if (!h) return;
    cancelAnimationFrame(h.wait);
    if (!drop && at) this.moveHeld(at, true);
    else if (!drop) this.tellHeld(h, true);
    this.grabbed = null;
    this.renderer.domElement.style.cursor = '';
  }

  /** While on, a drag draws a straight line instead of turning the view. */
  setDrawing(on: boolean): void {
    this.drawing = on;
    this.controls.enabled = !on;
    this.renderer.domElement.style.cursor = on ? 'crosshair' : '';
    if (!on) this.stopLine();
  }

  /**
   * While on, a drag draws a loop around a place (`onLoop`) instead of turning the view; with `open`, a line across a part (`onStroke`)
   * of at most `most` points: more are thinned out evenly, both ends kept. `free`: it may start and end on the selected part, whatever it crosses.
   */
  setLooping(on: boolean, open = false, most = 2000, free = false): void {
    this.looping = on;
    this.stroking = on && open;
    this.strokeFree = on && open && free;
    this.strokeMost = Math.max(2, Math.floor(most));
    this.controls.enabled = !on && !this.drawing;
    this.renderer.domElement.style.cursor = on ? 'crosshair' : this.choosing ? 'pointer' : '';
    if (!on) this.stopLoop();
  }

  /**
   * A brush so wide, mm: a drag that begins on a part brushes over it (`onBrush`), one that begins beside the model turns the view, as do two
   * fingers and the right button. Enter brushes the middle of the view. Null: no brush. `colour`: what the stroke is shown in. `live`: it is
   * told as it goes (`onBrushLive`), and not drawn, as the model itself changes.
   */
  setBrush(wideMm: number | null, colour: string = LIT.light, live = false): void {
    const { controls } = this;
    if (wideMm === null && this.brush) {
      this.dropStroke();
      this.brush.ring.remove();
      this.brush = null;
      Object.assign(controls.mouseButtons, { LEFT: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE });
      Object.assign(controls.touches, { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN });
      this.renderer.domElement.style.cursor = this.choosing ? 'pointer' : '';
    } else if (wideMm !== null) {
      if (!this.brush) {
        const ring = document.createElementNS(SVG, 'svg');
        ring.setAttribute('class', 'parts-line parts-brush');
        ring.appendChild(document.createElementNS(SVG, 'circle'));
        this.host.appendChild(ring);
        this.brush = { wideMm, colour, live, ring, stroke: null, pixels: 0, read: 0 };
        controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
        controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
        this.renderer.domElement.focus({ preventScroll: true });
      }
      Object.assign(this.brush, { wideMm, colour, live });
      this.brush.read = 0;
      this.showRing(null);
      this.renderer.domElement.style.cursor = 'crosshair';
    }
  }
  /** The last stroke is done with: it stays to be seen until then. */
  endBrush(): void { if (this.brush?.stroke && this.brush.stroke.pointer === null) this.dropStroke(); }
  private brush: { wideMm: number; colour: string; live: boolean; ring: SVGSVGElement; stroke: { pointer: number | null; id: string; at: Px[]; svg: SVGSVGElement } | null; /** How many pixels a mm of the skin under the pointer is, and when that was read. */ pixels: number; read: number } | null = null;
  private dropStroke(): void {
    const s = this.brush?.stroke;
    if (!s) return;
    if (this.brush!.live && s.pointer !== null) this.tellBrush(s.id, [], 'drop');
    s.svg.remove();
    this.brush!.stroke = null;
  }
  private tellBrush(id: string, at: readonly Px[], when: 'down' | 'move' | 'up' | 'drop'): void {
    const off = this.offsetOf(id), eye = this.camera.position;
    if (when === 'down') this.camera.updateMatrixWorld();
    this.events.onBrushLive?.(id, [eye.x - off[0], eye.y - off[1], eye.z - off[2]], at.map((q) => { const w = this.ray(q); return [w.x, w.y, w.z]; }), when, this.cutOf(id));
  }
  private pixelsAt(at: Px): number {
    const far = this.depthAt(at[0], at[1]), ray = this.ray(at), along = new THREE.Vector3(ray.x, ray.y, ray.z).dot(this.camera.getWorldDirection(new THREE.Vector3()));
    return far === Infinity ? 0 : this.host.clientHeight / (2 * far * along * Math.tan((this.camera.fov * Math.PI) / 360));
  }
  /** The ring round the pointer, as wide as the brush there. */
  private showRing(at: Px | null): void {
    const b = this.brush!, c = b.ring.firstElementChild!;
    // How deep the skin lies is read from a picture: a few times a second is enough.
    if (at && performance.now() - b.read > 60) { b.pixels = this.pixelsAt(at); b.read = performance.now(); }
    b.ring.style.display = at && b.pixels ? '' : 'none';
    if (at) for (const [k, v] of [['cx', at[0]], ['cy', at[1]], ['r', (b.wideMm / 2) * b.pixels]] as const) c.setAttribute(k, String(v));
  }
  /** Whether a press begins a stroke; also tells the turning of the view whether this drag is its own. */
  private brushDown(e: PointerEvent, first: boolean): void {
    const b = this.brush!, at = this.place(e);
    // A second finger: both turn and zoom, and what the first one began is no stroke.
    if (!first) return void (b.stroke?.pointer !== null && this.dropStroke());
    const hit = e.button === 0 ? this.pick(at[0], at[1]) : null, on = !!hit && 'part' in hit && !hit.inner;
    this.controls.mouseButtons.LEFT = on ? null : THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = on ? null : THREE.TOUCH.ROTATE;
    if (!on) return;
    this.dropStroke();
    b.pixels = this.pixelsAt(at);
    const svg = document.createElementNS(SVG, 'svg'), l = document.createElementNS(SVG, 'polyline');
    svg.setAttribute('class', 'parts-line parts-brushed');
    l.style.stroke = b.colour;
    l.style.strokeWidth = `${Math.max(1, b.wideMm * b.pixels)}px`;
    svg.appendChild(l);
    if (!b.live) this.host.appendChild(svg);
    b.stroke = { pointer: e.pointerId, id: hit.part, at: [], svg };
    this.brushTo(at);
  }
  private brushTo(at: Px): void {
    const s = this.brush?.stroke, last = s?.at.at(-1);
    if (!s || (last && Math.hypot(at[0] - last[0], at[1] - last[1]) < 1.5)) return;
    if (this.brush!.live) {
      // A quick hand leaves gaps: they are filled.
      const n = last ? Math.min(200, Math.ceil(Math.hypot(at[0] - last[0], at[1] - last[1]) / 4)) : 1;
      s.at = [at];
      return this.tellBrush(s.id, last ? Array.from({ length: n }, (_, k): Px => [last[0] + ((k + 1) * (at[0] - last[0])) / n, last[1] + ((k + 1) * (at[1] - last[1])) / n]) : [at], last ? 'move' : 'down');
    }
    s.at.push(at);
    // A line of one point is not drawn.
    s.svg.firstElementChild!.setAttribute('points', (s.at.length > 1 ? s.at : [at, [at[0] + 0.01, at[1]]]).map((q) => q!.join(',')).join(' '));
  }
  private brushUp(): void {
    const s = this.brush?.stroke;
    if (!s || s.pointer === null) return;
    s.pointer = null;
    if (this.brush!.live) { this.tellBrush(s.id, [], 'up'); return this.dropStroke(); }
    // Close together, as a quick hand leaves gaps: what lies between two places on the model has to be seen.
    const close = s.at.flatMap((q, i): Px[] => { const p = s.at[i - 1], n = p ? Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3) : 1; return Array.from({ length: n }, (_, k) => (p ? [p[0] + ((k + 1) * (q[0] - p[0])) / n, p[1] + ((k + 1) * (q[1] - p[1])) / n] : q)); });
    this.brushOver(s.id, thinOut(close, this.brushMost));
  }
  private brushOver(id: string, at: readonly Px[]): void {
    if (this.brush?.live) { this.tellBrush(id, at, 'down'); return this.tellBrush(id, [], 'up'); }
    const off = this.offsetOf(id), eye = this.camera.position;
    this.camera.updateMatrixWorld();
    this.events.onBrush?.(id, [eye.x - off[0], eye.y - off[1], eye.z - off[2]], at.map((q) => { const w = this.ray(q); return [w.x, w.y, w.z]; }), this.cutOf(id));
  }
  /** At most so many places of a stroke are told. */
  brushMost = 300;
  /** The fingers on the view, the first one first, and where each is on the page. */
  private readonly fingers = new Map<number, Px>();
  /** Two fingers are, or were, on the view: until all are lifted they only turn, move and zoom it. */
  private viewing = false;
  /** The first finger is being handed to the turning of the view: that press is not one of ours. */
  private handing = false;
  private readonly onFinger = (e: PointerEvent): void => {
    this.fingers.delete(e.pointerId);
    if (!this.viewing || this.fingers.size) return;
    this.viewing = false;
    this.controls.enabled = !this.looping && !this.drawing;
    this.controls.touches.TWO = this.brush ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN;
  };
  /** A second finger: what the first one began is given up as if it had not been, and both are for the view. */
  private toView(): void {
    if (this.viewing) return;
    const { grabbed: h, dragging: d, controls } = this, off = !controls.enabled;
    this.viewing = true;
    this.down = this.pressed = null;
    this.stopLine();
    this.stopLoop();
    if (h) {
      this.letGo(true);
      if (h.going) this.moveBack(h);
    }
    if (d) {
      cancelAnimationFrame(d.wait);
      this.dragging = null;
      if (d.moved) this.events.onDotDrag?.(d.index, '', [0, 0, 0], [0, 0, 1], true, true, true);
    }
    // The turning of the view never heard of the first finger.
    if (!h && !d && !off) return;
    controls.enabled = true;
    // Where one finger draws, two turn; elsewhere one turns and two move.
    if (off) controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
    const [pointerId, [clientX, clientY]] = [...this.fingers][0]!;
    this.handing = true;
    this.renderer.domElement.dispatchEvent(new PointerEvent('pointerdown', { pointerId, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX, clientY }));
    this.handing = false;
  }
  private moveBack(h: NonNullable<PartsView['grabbed']>): void {
    if (h.part !== undefined) this.events.onPartDrag?.(h.part, [0, 0, 0], true, true);
    else this.tellHeld({ ...h, last: h.start }, true);
  }

  /** While on, a click asks for the thing under the pointer (`onSpot`), and Enter for the one in the middle of the view. */
  setChoosing(on: boolean, focus = true): void {
    this.choosing = on;
    this.renderer.domElement.style.cursor = on ? 'pointer' : '';
    // So that the arrow keys and Enter work at once.
    if (on && focus) this.renderer.domElement.focus({ preventScroll: true });
  }

  /** While on, `onHover` tells what the pointer rests on. */
  setHovering(on: boolean): void {
    this.hovering = on;
    if (!on) this.stopRest();
  }
  private stopRest(): void {
    clearTimeout(this.resting?.wait);
    this.resting = null;
  }
  private readonly onLeave = (): void => {
    if (this.brush) this.showRing(null);
    this.stopRest();
    if (this.hovering) this.events.onHover?.('', [0, 0, 0], [0, 0, 1]);
    if (this.dotting) { this.stopHover(); this.events.onSeamAim?.('', [0, 0, 0], [0, 0, 1]); }
  };
  /** Asked for once the pointer has moved, a few times a second at most: each is a picture of the parts to read. */
  private rest(at: Px): void {
    if (this.resting) return void (this.resting.at = at);
    const mine = (this.resting = { at, wait: setTimeout(() => {
      this.resting = null;
      if (this.gone || !this.hovering || this.down || this.dragging || this.grabbed) return;
      const hit = this.pick(mine.at[0], mine.at[1]);
      if (!hit || !('part' in hit) || hit.inner) return void this.events.onHover?.('', [0, 0, 0], [0, 0, 1]);
      const { from, way } = this.rayTo(hit.part, mine.at);
      this.events.onHover?.(hit.part, from, way);
    }, HOVER_MS) });
  }
  /** What a click would take, lit up on a part, and the points put there; null: nothing. */
  setLit(id: string | null, shape: LitShape | null, points: readonly LitPoint[]): void {
    this.litOf = id;
    this.lit.show(id ? shape : null);
    if (!id) this.lit.show(null, true);
    this.litPoints = id ? points : [];
    this.lit.put(this.litPoints);
    this.restyle();
  }
  /** What was taken, on the same part: strongly coloured, with the line of its cut. */
  setTaken(shape: LitShape | null): void {
    this.lit.show(shape, true);
    this.restyle();
  }
  /** The point of `setLit` a click means: the nearest one within reach that the parts do not hide; -1 for none. */
  private litAt([x, y]: Px): number {
    if (!this.lit.group.visible) return -1;
    const shown = this.onScreen(Float32Array.from(this.litPoints.flatMap((p) => p.at)), this.lit.group);
    return dotsNear(shown.map((p) => p && [p[0], p[1]]), [x, y], DOT_REACH.mouse).find((i) => shown[i]![2] <= reaches(this.depthAt(shown[i]![0], shown[i]![1]))) ?? -1;
  }

  /** While on, a click puts a dot on the part (`onSpot`), as for choosing. */
  setDotting(on: boolean): void {
    if (on === this.dotting) return;
    this.dotting = on;
    if (!on) { this.endDrag(); if (this.behind || this.behindNext) this.setLookBehind('off'); }
    this.renderer.domElement.style.cursor = on ? 'crosshair' : this.choosing ? 'pointer' : '';
    if (on) this.renderer.domElement.focus({ preventScroll: true });
  }

  /**
   * Look behind: all that lies nearer than what is behind the thing at a place of the view is faded, and dots are put on the skin behind it.
   * `next`: at the next click; `here`: where the pointer is. The plane stays where it is in the model when the view is turned.
   */
  setLookBehind(how: 'off' | 'next' | 'here'): void {
    this.behindNext = how === 'next';
    if (how !== 'off') this.inside.stop('behind');
    if (how === 'here') return this.lookBehindAt(this.pointer ?? [this.host.clientWidth / 2, this.host.clientHeight / 2]);
    this.behind = null;
    this.fadeBefore();
    this.draw();
  }
  private lookBehindAt(at: Px): void {
    this.behindNext = false;
    const ray = this.rayAt(at), met: { far: number; into: number }[] = [];
    for (const s of this.shown.values()) if (s.group.visible && !s.item.loose) for (const mesh of [s.skin, s.cut]) {
      for (const hit of ray.intersectObject(mesh, false)) met.push({ far: hit.distance, into: hit.face!.normal.clone().transformDirection(mesh.matrixWorld).dot(ray.ray.direction) < 0 ? 1 : -1 });
    }
    const far = behindFirst(met);
    this.behind = far === null ? null : new THREE.Plane().setFromNormalAndCoplanarPoint(this.camera.getWorldDirection(new THREE.Vector3()), ray.ray.at(far, new THREE.Vector3()));
    this.fadeBefore();
    this.draw();
    this.events.onBehind?.(!!this.behind);
  }
  /** The parts without what lies before the plane, and that again, faded. */
  private fadeBefore(): void {
    const on = this.behind, other = on && on.clone().negate();
    this.renderer.localClippingEnabled = !!on;
    for (const [id, m] of this.faded) if (!on || !this.shown.has(id)) { m.removeFromParent(); m.material.dispose(); this.faded.delete(id); }
    for (const [id, s] of this.shown) {
      for (const m of [s.skin, s.cut]) m.material.clippingPlanes = on && [on];
      if (!on || !other) continue;
      let m = this.faded.get(id);
      if (!m) {
        m = new THREE.Mesh(s.skin.geometry, new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, transparent: true, opacity: BEFORE_IT, depthWrite: false }));
        m.raycast = () => undefined;
        m.renderOrder = 1;
        this.faded.set(id, m);
      }
      if (m.parent !== s.group) s.group.add(m);
      const { vertexColors, map, color } = s.skin.material;
      if (m.material.vertexColors !== vertexColors || m.material.map !== map) Object.assign(m.material, { vertexColors, map, needsUpdate: true });
      m.material.color.copy(color);
      m.material.clippingPlanes = [other];
      m.geometry = s.skin.geometry;
    }
    this.renderer.domElement.dataset['behind'] = on ? 'on' : '';
  }

  /** Shows a seam drawn on a part: its dots, and the line through them, in the part's own place; the chosen dot bigger, in blue. */
  setSeam(id: string | null, seam: SeamShown | null): void {
    this.dropSeam();
    this.seamOf = id;
    this.seamNow = id ? seam : null;
    if (id && seam) {
      // A hair's breadth before the skin, so that it is not hidden in it.
      const before = BEFORE(0.995);
      // Transparent, though they are not: so they are drawn after a model faded by See through, which would else be painted over them.
      const dots = new THREE.BufferGeometry(), n = seam.line.length / 3, pairs = Array.from({ length: Math.max(0, seam.closed ? n : n - 1) }, (_, i) => i).filter((i) => !seam.dashed?.some((d) => i >= d.from && i < d.to)).map((i) => [...seam.line.subarray(3 * i, 3 * i + 3), ...seam.line.subarray(3 * ((i + 1) % n), 3 * ((i + 1) % n) + 3)]).flat();
      dots.setAttribute('position', new THREE.BufferAttribute(seam.dots, 3));
      const spot = new THREE.PointsMaterial({ map: dotPicture(), size: 11, sizeAttenuation: false, transparent: true, depthWrite: false });
      spot.onBeforeCompile = before;
      const marks = new THREE.Points(dots, spot);
      marks.renderOrder = 7;
      this.seam.add(marks);
      if (pairs.length) this.seam.add(...seamLines(pairs, this.look3d, 3, 6));
      const pairsOf = (l: Float32Array, from: number, count: number): number[] => Array.from({ length: Math.max(0, count) }, (_, i) => { const a = 3 * ((from + i) % (l.length / 3)), b = 3 * ((from + i + 1) % (l.length / 3)); return [...l.subarray(a, a + 3), ...l.subarray(b, b + 3)]; }).flat();
      for (const { from, to } of seam.amber ?? []) { const some = pairsOf(seam.line, from, (to - from + n) % n); if (some.length) { const drawn = skinLine(some, LIT.unsure, 5); drawn.renderOrder = 6; this.seam.add(drawn); } }
      for (const { from, to, deepMm } of seam.dashed ?? []) {
        // About seven dashes, with gaps that can be seen between their round ends.
        const every = Math.max(5, Math.round((to - from) / 7)), some = Array.from({ length: Math.max(0, to - from) }, (_, i) => i).filter((i) => i % every < 0.55 * every).flatMap((i) => pairsOf(seam.line, from + i, 1));
        if (!some.length) continue;
        const drawn = skinLine(some, this.look3d.seam, 3, deepMm);
        drawn.renderOrder = 6;
        this.seam.add(drawn);
      }
      for (const l of seam.others ?? []) { const some = pairsOf(l, 0, l.length / 3 - 1); if (some.length) { const drawn = skinLine(some, LIT.other, 3); drawn.material.opacity = 0.75; drawn.renderOrder = 6; this.seam.add(drawn); } }
      if (seam.closes && !seam.closed && seam.dots.length >= 9) {
        const one = new THREE.BufferGeometry(), big = new THREE.PointsMaterial({ map: dotPicture(), size: FIRST_PX.rest, sizeAttenuation: false, transparent: true, depthWrite: false });
        one.setAttribute('position', new THREE.BufferAttribute(seam.dots.slice(0, 3), 3));
        big.onBeforeCompile = before;
        const first = new THREE.Points(one, big);
        first.renderOrder = 8;
        this.seam.add(first);
        this.firstDot = big;
      }
      const c = seam.chosen ?? -1;
      if (c >= 0 && c < seam.dots.length / 3) {
        const one = new THREE.BufferGeometry(), lit = new THREE.PointsMaterial({ map: dotPicture(true), size: 17, sizeAttenuation: false, transparent: true, depthWrite: false });
        one.setAttribute('position', new THREE.BufferAttribute(seam.dots.slice(3 * c, 3 * c + 3), 3));
        lit.onBeforeCompile = before;
        const chosen = new THREE.Points(one, lit);
        chosen.renderOrder = 8;
        this.seam.add(chosen);
      }
    }
    this.restyle();
  }

  /** Writing at places of a part, in its own place, over the model. */
  setNotes(id: string | null, notes: readonly Note[]): void {
    this.notesOf = id;
    this.notes.write(id ? notes : []);
    this.renderer.domElement.dataset['notes'] = id ? notes.map((n) => n.text).join(' | ') : '';
    this.restyle();
  }
  /** A box round a part, or round some of it, with its three measures. Not while the parts lie on the plates. */
  setSizes(id: string | null, sizes: SizeShown | null): void {
    this.sizesOf = id;
    this.sizes.set(id ? sizes : null);
    this.renderer.domElement.dataset['sizes'] = id && sizes ? sizes.labels.join(' × ') : '';
    this.restyle();
  }

  private dropSeam(): void {
    for (const c of [...this.seam.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      c.geometry.dispose();
      c.material.dispose();
      c.removeFromParent();
    }
    this.seamNow = this.seamPlaces = this.firstDot = this.aim = null;
    this.renderer.domElement.dataset['aim'] = '';
  }
  /** The line from the last dot to the pointer, thinner than the line itself, in the place of the part the dots are on; null: none. */
  setAim(line: Float32Array | null): void {
    if (this.aim) { this.aim.geometry.dispose(); this.aim.material.dispose(); this.aim.removeFromParent(); this.aim = null; } else if (!line) return;
    if (line && this.seamNow && this.dotting) {
      const pairs = Array.from({ length: Math.max(0, line.length / 3 - 1) }, (_, i) => [...line.subarray(3 * i, 3 * i + 6)]).flat();
      if (pairs.length) { this.aim = skinLine(pairs, this.look3d.seam, 2); this.aim.material.opacity = 0.6; this.aim.renderOrder = 6; this.seam.add(this.aim); }
    }
    this.renderer.domElement.dataset['aim'] = this.aim ? 'on' : '';
    this.draw();
  }
  private aim: ReturnType<typeof skinLine> | null = null;

  /** Where the dots and the line of the seam are on the screen now, pixels from the top left of the view (null when not in it), for tests. */
  dotsShown(): { dots: (Px | null)[]; line: (Px | null)[]; others: (Px | null)[][] } {
    const s = this.seamNow, flat = (l: Float32Array): (Px | null)[] => this.onScreen(l).map((p) => p && [p[0], p[1]]);
    return s ? { dots: flat(s.dots), line: flat(s.line), others: (s.others ?? []).map(flat) } : { dots: [], line: [], others: [] };
  }

  /** Lights up what is chosen on a part. */
  setChoice(id: string | null, shape: ChosenShape | null, colour = '#ffffff'): void {
    this.dropChoice();
    this.choiceOf = id;
    if (id && shape?.indices.length) {
      // A hair's breadth before the skin, so that the two do not flicker.
      const before = BEFORE(0.9992);
      const area = new THREE.BufferGeometry(), line = new THREE.BufferGeometry();
      area.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
      area.setIndex(new THREE.BufferAttribute(shape.indices, 1));
      if (shape.tint) area.setAttribute('color', new THREE.BufferAttribute(shape.tint, 3));
      line.setAttribute('position', new THREE.BufferAttribute(shape.edge, 3));
      const fill = new THREE.MeshBasicMaterial({ color: shape.tint ? 0xffffff : colour, vertexColors: !!shape.tint, transparent: true, opacity: shape.tint ? 0.85 : 0.5, depthWrite: false }), rim = new THREE.LineBasicMaterial({ color: '#ffffff', depthWrite: false });
      fill.onBeforeCompile = rim.onBeforeCompile = before;
      this.choice.add(new THREE.Mesh(area, fill), new THREE.LineSegments(line, rim));
      this.choice.children.forEach((c, i) => { c.renderOrder = 4 + i; });
    }
    this.restyle();
  }
  private dropChoice(): void {
    for (const c of [...this.choice.children] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      c.geometry.dispose();
      c.material.dispose();
      c.removeFromParent();
    }
  }

  /** Shows everything, from where the camera is, from the front and a little above, or from a side. */
  fit(from: boolean | Vec3 = false): void {
    const box = this.box();
    if (box.isEmpty()) return;
    if (!this.away) cancelAnimationFrame(this.tipping);
    const ball = box.getBoundingSphere(new THREE.Sphere()), aspect = Math.min(1, this.camera.aspect);
    const way = from ? new THREE.Vector3(...(from !== true ? from : this.laid ? [0.1, -1, 0.75] as const : FRONT)) : this.camera.position.clone().sub(this.controls.target);
    // Some room around it, also for the bar at the bottom.
    const far = (ball.radius * 1.12) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / aspect;
    this.controls.target.copy(ball.center);
    this.camera.position.copy(ball.center).addScaledVector(way.normalize(), far);
    this.camera.near = Math.max(0.05, ball.radius / 200);
    this.camera.far = ball.radius * 40;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  /** Goes back as far as it takes to have all that is shown in view, with some room round it; never nearer. */
  fitAll(): void {
    const box = this.box();
    if (this.laid || box.isEmpty()) return;
    this.camera.updateMatrixWorld();
    const out = [0, 1, 2, 3, 4, 5, 6, 7].some((k) => { const c = new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(this.camera); return Math.abs(c.x) > 0.95 || Math.abs(c.y) > 0.85; });
    if (out) this.fit();
  }

  /** Comes as near as the parts on their plate allow, from the front and above: with `least` of the plate around them, so that small parts are still seen on it. `only`: to this one part. */
  fitPlate(least = 0.4, only?: string): void {
    const on = this.laid?.plates[0];
    if (!on) return this.fit(true);
    const box = new THREE.Box3(), half = new THREE.Vector2(on.widthMm, on.depthMm).multiplyScalar(least / 2);
    for (const [id, s] of this.shown) if (s.group.visible && (only === undefined || id === only)) {
      s.group.updateMatrixWorld();
      box.union(boxOf(s.skin.geometry).clone().applyMatrix4(s.group.matrixWorld));
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(on.x - on.widthMm / 2, on.y - on.depthMm / 2, 0), new THREE.Vector3(on.x + on.widthMm / 2, on.y + on.depthMm / 2, 0));
    const mid = box.getCenter(new THREE.Vector3());
    box.expandByPoint(new THREE.Vector3(mid.x - half.x, mid.y - half.y, 0)).expandByPoint(new THREE.Vector3(mid.x + half.x, mid.y + half.y, 0));
    // As far away as the corner that needs it most.
    const way = new THREE.Vector3(0.1, -1, 0.75).normalize(), right = new THREE.Vector3(0, 0, 1).cross(way).normalize(), up = way.clone().cross(right), v = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), h = v * this.camera.aspect, at = box.getCenter(new THREE.Vector3());
    const far = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => { const c = new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).sub(at); return c.dot(way) + Math.max(Math.abs(c.dot(right)) / h, Math.abs(c.dot(up)) / v) * 1.08; }));
    this.controls.target.copy(at);
    this.camera.position.copy(at).addScaledVector(way, far);
    this.camera.near = Math.max(0.05, far / 200);
    this.camera.far = far * 40;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.draw();
  }

  /** The plate the model stands on, as in the 3D Editor: at the lowest point of the model, and larger under a large one. */
  setGround(sizeMm: number, heightMm = 0): void {
    this.dropGround();
    this.groundAt = { sizeMm, heightMm };
    const side = Math.max(256, Math.ceil((sizeMm * 1.6) / 50) * 50);
    this.ground = createBuildPlate(side, side, this.dark);
    this.ground.position.z = heightMm - 0.05;
    this.ground.visible = !this.laid;
    this.scene.add(this.ground);
    this.draw();
  }
  private dropGround(): void {
    this.ground?.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
    this.ground?.removeFromParent();
    this.ground = null;
  }

  /** A small picture for the list of models: the parts from the front, without what only helps while cutting. `also`: parts that are only out of the way for now. */
  picture(size = 240, also: readonly string[] = []): string {
    return this.look({ way: FRONT, apart: this.apart, also }, size);
  }
  /** A square picture from one side. `marks`: with what is chosen. */
  look(sight: Sight, size: number, marks = false): string {
    return this.seen(sight, marks, () => {
      const canvas = this.renderer.domElement, c = document.createElement('canvas'), [x0, y0, x1] = sight.box ?? [0, 0, 1], { clientWidth: w, clientHeight: h } = this.host, side = Math.min(w, h), by = x1 - x0;
      c.width = c.height = size;
      if (sight.box) this.camera.setViewOffset(w, h, w / 2 + (x0 + by / 2 - 0.5) * side - (by * w) / 2, h / 2 + (y0 + by / 2 - 0.5) * side - (by * h) / 2, by * w, by * h);
      this.render();
      this.camera.clearViewOffset();
      const px = Math.min(canvas.width, canvas.height);
      c.getContext('2d')!.drawImage(canvas, (canvas.width - px) / 2, (canvas.height - px) / 2, px, px, 0, 0, size, size);
      return c.toDataURL('image/jpeg', 0.8);
    });
  }
  /** The square of such a picture that just holds the parts, as a `box`. */
  around(sight: Sight): [number, number, number, number] {
    return this.seen({ ...sight, box: undefined }, false, () => {
      this.camera.updateMatrixWorld();
      const box = this.box(), ends = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera));
      const { clientWidth: w, clientHeight: h } = this.host, side = Math.min(w, h), xs = ends.map((p) => (p.x * w) / side / 2 + 0.5), ys = ends.map((p) => 0.5 - (p.y * h) / side / 2);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], half = 0.51 * Math.max(x1 - x0, y1 - y0), [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
      return [x - half, y - half, x + half, y + half];
    });
  }
  /** The square of a picture (`sight.box`) round a place of a part with its middle there, `radius` mm to each side. Null out of view. */
  placeIn(sight: Sight, id: string, at: Vec3, radius: number): [number, number, number, number] | null {
    return this.seen({ ...sight, box: undefined }, false, () => {
      const group = this.shown.get(id)?.group;
      if (!group) return null;
      this.camera.updateMatrixWorld();
      group.updateWorldMatrix(true, false);
      const { clientWidth: w, clientHeight: h } = this.host, side = Math.min(w, h), middle = group.localToWorld(new THREE.Vector3(...at));
      const on = (v: THREE.Vector3): [number, number] => { const q = v.project(this.camera); return [(q.x * w) / side / 2 + 0.5, 0.5 - (q.y * h) / side / 2]; };
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1).multiplyScalar(radius), [x1, y1] = on(middle.clone().add(up)), [x, y] = on(middle.clone()), half = Math.hypot(x1 - x, y1 - y);
      return half > 0 && Number.isFinite(half) ? [x - half, y - half, x + half, y + half] : null;
    });
  }
  /** The rectangle of the window that holds the parts as they are seen now, so that nothing is laid over them. Null with none. By some thousand points of each: exact to a few px. */
  modelOnScreen(): { left: number; top: number; right: number; bottom: number } | null {
    const { left, top, width, height } = this.host.getBoundingClientRect(), p = new THREE.Vector3(), out = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }, to = (v: number): number => Math.max(-1, Math.min(1, v));
    this.camera.updateMatrixWorld();
    for (const s of this.shown.values()) if (s.group.visible) {
      s.group.updateMatrixWorld();
      const at = s.skin.geometry.getAttribute('position'), step = Math.max(1, Math.floor(at.count / 4000));
      for (let i = 0; i < at.count; i += step) {
        p.fromBufferAttribute(at, i).applyMatrix4(s.group.matrixWorld).project(this.camera);
        const x = left + ((to(p.x) + 1) / 2) * width, y = top + ((1 - to(p.y)) / 2) * height;
        out.left = Math.min(out.left, x); out.right = Math.max(out.right, x); out.top = Math.min(out.top, y); out.bottom = Math.max(out.bottom, y);
      }
    }
    return width && out.left < Infinity ? out : null;
  }
  /** What a point of such a picture shows, as a ray like `onSpot`. Null for nothing. */
  pointIn(sight: Sight, x: number, y: number): { id: string; from: Vec3; way: Vec3 } | null {
    return this.seen(sight, false, () => {
      const [x0, y0, x1] = sight.box ?? [0, 0, 1], { clientWidth: w, clientHeight: h } = this.host, side = Math.min(w, h);
      const at = [w / 2 + (x0 + x * (x1 - x0) - 0.5) * side, h / 2 + (y0 + y * (x1 - x0) - 0.5) * side] as const, hit = this.pick(...at);
      return hit && 'part' in hit ? { id: hit.part, ...this.rayTo(hit.part, at) } : null;
    });
  }
  /** The same for the middle of each of `n` x `n` cells of the picture, row by row from the top: one drawing for all of them, where `pointIn` makes one for each. */
  pointsIn(sight: Sight, n: number): ({ id: string; from: Vec3; way: Vec3 } | null)[] {
    return this.seen(sight, false, () => {
      const [x0, y0, x1] = sight.box ?? [0, 0, 1], { clientWidth: w, clientHeight: h } = this.host, side = Math.min(w, h), long = (x1 - x0) * side, left = w / 2 + (x0 - 0.5) * side, top = h / 2 + (y0 - 0.5) * side;
      return this.numbered(left, top, long, n).map(({ hit }, c) => (hit && 'part' in hit ? { id: hit.part, ...this.rayTo(hit.part, [left + (((c % n) + 0.5) / n) * long, top + ((Math.floor(c / n) + 0.5) / n) * long]) } : null));
    });
  }
  /** Does something as seen from there, and puts the view back. */
  private seen<T>(sight: Sight, marks: boolean, job: () => T): T {
    const { laid, apart } = this, eye = this.camera.position.clone(), target = this.controls.target.clone(), { near, far } = this.camera;
    this.away = true;
    this.setLaid(null);
    this.setApart(sight.apart);
    const helpers = [this.ground, this.sheet, this.lines, this.see.overlay, this.sizes.group, this.notes.group, ...(marks ? [] : [this.places, this.choice, this.seam, this.lit.group])].filter((o): o is NonNullable<typeof o> => !!o?.visible);
    for (const o of helpers) o.visible = false;
    // Pictures show the model as it is, not faded.
    const level = this.see.level;
    this.see.setLevel(1);
    this.tintPlaces(false); // and the places red, as they are without it
    if (sight.only) for (const [id, s] of this.shown) s.group.visible = id === sight.only;
    for (const id of sight.also ?? []) { const s = this.shown.get(id); if (s) s.group.visible = true; }
    try {
      this.fit(sight.way);
      return job();
    } finally {
      this.away = false;
      for (const o of helpers) o.visible = true;
      this.see.setLevel(level);
      this.tintPlaces(this.see.isOn);
      this.setLaid(laid);
      this.setApart(apart);
      Object.assign(this.camera, { near, far });
      this.camera.updateProjectionMatrix();
      this.camera.position.copy(eye);
      this.controls.target.copy(target);
      this.controls.update();
      this.draw();
    }
  }

  /** Where a part is drawn now, away from its own place. */
  offsetOf(id: string): Vec3 {
    const w = this.shown.get(id)?.item.way ?? [0, 0, 0];
    return [w[0] * this.apart, w[1] * this.apart, w[2] * this.apart + this.lift];
  }

  /** What the graphics card holds for this view, as three.js counts it, and how many parts are shown: for measuring memory (CX-35h). */
  held(): { geometries: number; textures: number; parts: number } {
    const { geometries, textures } = this.renderer.info.memory;
    return { geometries, textures, parts: this.shown.size };
  }

  readonly inside = new LookInside(() => this.draw());

  dispose(): void {
    this.inside.dispose();
    this.gone = true;
    this.setTags([]);
    this.sizes.drop();
    this.notes.drop();
    cancelAnimationFrame(this.frame);
    cancelAnimationFrame(this.tipping);
    cancelAnimationFrame(this.fading);
    this.resize.disconnect();
    this.host.removeEventListener('pointerdown', this.onDotDown, { capture: true });
    for (const what of ['pointerup', 'pointercancel'] as const) window.removeEventListener(what, this.onFinger, { capture: true });
    this.setBrush(null);
    this.endDrag();
    this.stopHover();
    this.dropSeam();
    this.stopRest();
    this.lit.dispose();
    this.rim.dispose();
    this.depth.dispose();
    for (const m of this.numbers) m.dispose();
    this.see.dispose();
    this.stopLine();
    this.stopLoop();
    this.setPlaces([]);
    this.dropChoice();
    for (const m of this.faded.values()) m.material.dispose();
    for (const s of this.shown.values()) this.free(s);
    this.shown.clear();
    this.dropGround();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.plates.geometry.dispose();
    this.plates.material.dispose();
    this.bed.geometry.dispose();
    this.bed.material.dispose();
    this.sheet.geometry.dispose();
    this.sheet.material.dispose();
    this.surface?.dispose();
    this.stopLaying();
    this.controls.dispose();
    this.pickTarget.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /* ---------------------------------------------------------------- inside */

  private build(item: PartItem): Shown {
    const g = new THREE.BufferGeometry(), { shape } = item;
    g.setAttribute('position', new THREE.BufferAttribute(shape.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(shape.normals, 3));
    if (shape.colours) g.setAttribute('color', new THREE.BufferAttribute(linear(shape.colours), 3, true));
    if (shape.uv) g.setAttribute('uv', new THREE.BufferAttribute(shape.uv, 2));
    g.setIndex(new THREE.BufferAttribute(shape.indices, 1));
    if (shape.goes) sendGoes(g, shape.goes);
    if (shape.used) g.setDrawRange(0, 3 * shape.used.triangles);
    const skin = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0, flatShading: (shape.used?.triangles ?? shape.indices.length / 3) < FLAT_BELOW, side: THREE.DoubleSide }));
    // The line where the plane meets the surface, drawn by the graphics card: it follows the slider without any work.
    skin.material.onBeforeCompile = (shader) => {
      shadePlaces(shader, (skin.userData['places'] ??= placeUniforms()) as PlaceUniforms);
      goesOn(shader, shape.goes);
      shader.uniforms['cutPlane'] = this.plane;
      shader.uniforms['cutOn'] = (skin.userData['cutOn'] ??= { value: 0 }) as { value: number };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOwn = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vOwn;\nuniform vec4 cutPlane;\nuniform float cutOn;')
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
          float cutFar = dot(cutPlane.xyz, vOwn) - cutPlane.w;
          float cutLine = cutOn * (1.0 - smoothstep(1.5, 2.5, abs(cutFar) / max(fwidth(cutFar), 1e-6)));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.75, 0.02, 0.02), cutLine);`);
      // As printed: silk shines, matte does not, and a see-through filament lets every second pixel through. Without `printedLook` both are 0.
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 printedLook;\nvarying vec2 vPrinted;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPrinted = printedLook;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vPrinted;')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          if (vPrinted.x > 0.0) roughnessFactor = vPrinted.x;
          if (vPrinted.y > 0.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 1.0) discard;`);
    };
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.BufferAttribute(shape.cut.positions, 3));
    c.setIndex(new THREE.BufferAttribute(shape.cut.indices, 1));
    const cut = new THREE.Mesh(c, new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, flatShading: true, side: THREE.DoubleSide }));
    const group = new THREE.Group();
    group.add(skin, cut);
    this.scene.add(group);
    return { item, group, skin, cut, plain: g, printed: null };
  }

  private free(s: Shown): void {
    this.keptPieces(s, null);
    s.group.removeFromParent();
    s.plain.dispose();
    (s.skin.userData['places'] as PlaceUniforms | undefined)?.placeRamp.value?.dispose();
    s.printed?.geometry.dispose();
    for (const m of [s.skin, s.cut]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }

  /** The skin in its filaments, or in the colours of the model. Whether it is in filaments. */
  private inFilaments(s: Shown): boolean {
    const want = this.single ? null : s.item.printed;
    if (want && s.printed?.of !== want.of) {
      const flat = flatShape(s.item.shape, want.of);
      s.printed?.geometry.dispose();
      s.printed = null;
      if (flat) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(flat.positions, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(flat.normals, 3));
        g.setIndex(new THREE.BufferAttribute(flat.indices, 1));
        s.printed = { of: want.of, by: '', geometry: g, points: flat.of };
      }
    }
    const on = want ? s.printed : null, by = want ? JSON.stringify(want.filaments) : '';
    if (on && on.by !== by) {
      const { colours, look } = flatColours(on.points, want!.filaments);
      on.geometry.setAttribute('color', new THREE.BufferAttribute(linear(colours), 3, true));
      on.geometry.setAttribute('printedLook', new THREE.BufferAttribute(look, 2, true));
      on.by = by;
    }
    s.skin.geometry = on?.geometry ?? s.plain;
    return !!on;
  }

  private restyle(): void {
    const several = this.shown.size > 1;
    for (const s of this.shown.values()) s.skin.userData['printed'] = this.inFilaments(s);
    this.lift = Math.max(0, ...[...this.shown.values()].map((s) => -(boxOf(s.skin.geometry).min.z + s.item.way[2] * this.apart)));
    let marked = '', rimmed: Shown | null = null;
    for (const [id, s] of this.shown) {
      const lies = this.laid?.parts[id];
      s.group.position.set(...(lies?.at ?? this.offsetOf(id)));
      if (lies) s.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(...(lies.turn.map((r) => new THREE.Vector3(...r)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3])).transpose());
      else s.group.quaternion.identity();
      // On the plate there is nothing but the parts.
      s.group.visible = s.item.visible && (!this.laid || !!lies);
      const m = s.skin.material, printed = s.skin.userData['printed'] === true, colours = printed || (!!s.item.shape.colours && !this.single), map = !printed && s.item.shape.uv && !this.single ? this.surface : null;
      const { places } = s.item, placed = !!places;
      if (places) setPlaces((s.skin.userData['places'] ??= placeUniforms()) as PlaceUniforms, places);
      if (m.vertexColors !== colours || m.map !== map || placed !== (m.defines?.['IN_PLACES'] !== undefined)) {
        m.vertexColors = colours;
        m.map = map;
        if (placed) m.defines = { ...m.defines, IN_PLACES: '' };
        else delete m.defines?.['IN_PLACES'];
        m.needsUpdate = true;
      }
      m.color.set(colours || map ? '#ffffff' : s.item.tint);
      // In its filaments it keeps their true colours; the list tells which part is chosen.
      const chosen = (several || this.markLone) && id === this.selected;
      if (chosen && !printed && s.group.visible) rimmed = s;
      if (chosen) marked = id;
      s.cut.material.color.set((printed && s.item.printed!.filaments[s.item.printed!.main - 1]?.hex) || s.item.tint);
      const on = this.cutting?.id === id ? 1 : 0;
      ((s.skin.userData['cutOn'] ??= { value: 0 }) as { value: number }).value = on;
    }
    if (this.behind || this.faded.size) this.fadeBefore();
    this.renderer.domElement.dataset['marked'] = marked;
    this.rim.round(rimmed, this.look3d.accent, this.look3d.chosenPx);
    if (this.ground) this.ground.visible = !this.laid;
    this.plates.visible = !!this.laid;
    const ends = this.apart && !this.laid ? this.links.filter(({ between }) => between.every((id) => this.shown.get(id)?.item.visible)).flatMap(({ between, at }) => between.flatMap((id) => this.offsetOf(id).map((v, k) => v + at[k]!))) : [];
    this.lines.visible = ends.length > 0;
    if (ends.length) {
      this.lines.geometry.dispose();
      this.lines.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ends, 3));
      this.lines.computeLineDistances();
    }
    this.renderer.domElement.dataset['lines'] = String(ends.length / 6);
    const chosenOn = this.choiceOf ? this.shown.get(this.choiceOf) : undefined;
    this.choice.visible = !!chosenOn?.item.visible;
    if (chosenOn) this.choice.position.copy(chosenOn.group.position);
    const seamOn = this.seamOf ? this.shown.get(this.seamOf) : undefined;
    this.seam.visible = !!seamOn?.item.visible;
    if (seamOn) this.seam.position.copy(seamOn.group.position);
    const sizesOn = this.sizesOf ? this.shown.get(this.sizesOf) : undefined;
    this.sizes.group.visible = !!sizesOn?.item.visible && !this.laid;
    if (sizesOn) this.sizes.group.position.copy(sizesOn.group.position);
    const notesOn = this.notesOf ? this.shown.get(this.notesOf) : undefined;
    this.notes.group.visible = !!notesOn?.item.visible && !this.laid;
    if (notesOn) this.notes.group.position.copy(notesOn.group.position);
    const litOn = this.litOf ? this.shown.get(this.litOf) : undefined;
    this.lit.group.visible = !!litOn?.item.visible;
    if (litOn) this.lit.group.position.copy(litOn.group.position);
    const c = this.cutting, s = c && this.shown.get(c.id);
    this.sheet.visible = !!s && s.item.visible;
    if (c && s) {
      const n = new THREE.Vector3(...c.plane.normal), box = boxOf(s.skin.geometry);
      this.plane.value.set(n.x, n.y, n.z, c.plane.offset);
      const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
      this.sheet.position.copy(centre).addScaledVector(n, c.plane.offset - n.dot(centre)).add(s.group.position);
      this.sheet.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      this.sheet.scale.setScalar(size * 0.95);
    }
    // Without a plane they are where something was cut off the part that is selected.
    const on = s ?? (this.selected ? this.shown.get(this.selected) : undefined);
    if (on) this.places.position.copy(on.group.position);
    for (const m of this.places.children) {
      const own = this.shown.get(m.userData['part'] as string);
      if (own) m.position.copy(own.group.position).sub(this.places.position);
      m.visible = own?.group.visible ?? true;
    }
    this.see.update([...this.shown].map(([id, s]) => ({ id, group: s.group, skin: s.skin, cut: s.cut, connector: !!s.item.connector })));
    this.draw();
  }

  /** Where a part (or, for null, every part shown) lies on the screen, in pixels; null when nothing is shown or it is behind the eye. */
  private screenRect(id: string | null, of: 'skin' | 'cut' | 'both'): { x0: number; y0: number; x1: number; y1: number } | null {
    const box = new THREE.Box3();
    // The skin, or the faces of cuts: both are picked, each is looked along on its own, so a wide one does not thin out a narrow one.
    for (const [k, s] of this.shown) if (s.group.visible && (!id || k === id)) {
      s.group.updateMatrixWorld();
      for (const g of of === 'both' ? [s.skin.geometry, s.cut.geometry] : [of === 'skin' ? s.skin.geometry : s.cut.geometry]) {
        if (g.getAttribute('position')?.count) box.union(boxOf(g).clone().applyMatrix4(s.group.matrixWorld));
      }
    }
    if (box.isEmpty()) return null;
    const W = this.host.clientWidth, H = this.host.clientHeight;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const v = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(this.camera);
      if (v.z > 1) return null;
      const x = ((v.x + 1) / 2) * W, y = ((1 - v.y) / 2) * H;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return { x0, y0, x1, y1 };
  }

  private box(): THREE.Box3 {
    const box = new THREE.Box3();
    for (const s of this.shown.values()) if (s.group.visible) {
      s.group.updateMatrixWorld();
      box.union(boxOf(s.skin.geometry).clone().applyMatrix4(s.group.matrixWorld));
    }
    if (this.laid) for (const { x, y, widthMm: w, depthMm: d } of this.laid.plates) box.union(new THREE.Box3(new THREE.Vector3(x - w / 2, y - d / 2, 0), new THREE.Vector3(x + w / 2, y + d / 2, 0)));
    return box;
  }

  private fitCanvas(): void {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  private draw(): void {
    if (!this.frame && !this.gone) this.frame = requestAnimationFrame(() => this.render());
  }
  private render(): void {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.flat) this.nearAndFar();
    PULL.value = halfAt(this.camera.fov) / halfAt(ANGLE);
    this.sizes.fit(this.camera, this.host.clientHeight);
    this.notes.fit(this.camera, this.host.clientHeight);
    // Not on small pictures, and not round a part that is seen through: there it would show from behind.
    this.rim.fit(!this.away && this.see.level === 1, this.host.clientWidth, this.host.clientHeight);
    // A loop takes the skin in front, all that lies in it: that and a view cut open do not go together.
    if (this.looping && !this.stroking) this.inside.stop('around');
    // The cut would stand before what is looked for behind.
    if (this.behind || this.behindNext) this.inside.stop('behind');
    if (this.away) this.renderer.render(this.scene, this.camera);
    else this.inside.draw(this.renderer, this.scene, this.camera, () => [...this.shown.values()]
      .filter((s) => s.group.visible)
      .map(({ skin, cut }) => ({ meshes: cut.geometry.index?.count ? [skin, cut] : [skin], colour: cut.material.color })));
    if (this.tags.length) this.placeTags();
    this.tellTurned();
  }

  /* ------------------------------------------------ the view cube, and the same view in another tab */

  private turned: ((a: { pitch: number; yaw: number }) => void) | null = null;
  private angles: { pitch: number; yaw: number } | null = null;
  /** While pictures are made from other sides. */
  private away = false;
  get flat(): boolean { return this.camera.fov === FLAT_ANGLE; }
  /** From far away the depth is only exact between close limits. */
  private nearAndFar(): void {
    const box = this.box();
    if (box.isEmpty()) return;
    if (this.ground?.visible) box.expandByObject(this.ground);
    const { center, radius } = box.getBoundingSphere(new THREE.Sphere()), d = center.distanceTo(this.camera.position);
    this.camera.near = Math.max(radius / 200, d - 1.1 * radius);
    this.camera.far = d + 1.1 * radius;
    this.camera.updateProjectionMatrix();
  }
  private tellTurned(): void {
    if (!this.turned || this.away) return;
    const a = cubeAngles(this.camera.position.clone().sub(this.controls.target));
    if (this.angles && Math.abs(a.pitch - this.angles.pitch) + Math.abs(a.yaw - this.angles.yaw) < 0.01) return;
    this.angles = a;
    this.turned(a);
  }
  set onTurned(listener: ((a: { pitch: number; yaw: number }) => void) | null) {
    this.turned = listener;
    this.angles = null;
    this.draw();
  }
  private standAt(offset: THREE.Vector3): void {
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
    this.draw();
  }
  /** Turns the view to look from a direction. What it looks at and the distance stay. */
  lookTo(direction: CubeVec, animate = true): void {
    const turn = cubeTurn(this.camera.position.clone().sub(this.controls.target), direction, performance.now(), animate ? undefined : 0);
    cancelAnimationFrame(this.tipping);
    const step = (): void => {
      const { offset, done } = turnOffset(turn, performance.now());
      this.standAt(offset);
      if (!done) this.tipping = requestAnimationFrame(step);
    };
    step();
  }
  orbitBy(dx: number, dy: number): void {
    cancelAnimationFrame(this.tipping);
    this.standAt(orbitOffset(this.camera.position.clone().sub(this.controls.target), dx, dy));
  }
  /** Without depth, like a drawing, or with it again. The direction and the size of what is looked at stay. */
  setFlat(on: boolean): void {
    if (on === this.flat) return;
    const now = this.cameraView();
    this.camera.fov = on ? FLAT_ANGLE : ANGLE;
    this.setCameraView(now);
  }
  /** Where the view looks from, as the 3D Editor tells it. */
  cameraView(): CameraView {
    const from = this.camera.position.clone().sub(this.controls.target), far = from.length();
    return { target: this.controls.target.toArray(), direction: from.normalize().toArray(), half: far * halfAt(this.camera.fov) };
  }
  setCameraView(v: CameraView): void {
    cancelAnimationFrame(this.tipping);
    const far = v.half / halfAt(this.camera.fov), radius = this.box().getBoundingSphere(new THREE.Sphere()).radius;
    this.controls.target.set(...v.target);
    this.camera.near = Math.max(0.05, radius / 200);
    this.camera.far = Math.max(radius * 40, 2 * far);
    this.camera.updateProjectionMatrix();
    this.standAt(new THREE.Vector3(...v.direction).setLength(far));
  }

  /** What is under the pointer. */
  private pick(x: number, y: number, loose = false): Picked | null {
    // The middle of the pixel is the point asked for: the ray for the worker goes through the same.
    const { hit, within } = this.numbered(x - 0.5, y - 0.5, 1, 1, loose)[0]!, span = hit && 'part' in hit && within ? this.span([x, y]) : null;
    return hit && 'part' in hit && span?.open ? { ...hit, inner: true } : hit;
  }
  /**
   * What is seen in each of `n` x `n` cells of a square of the window, row by row from the top, read from a picture of as many pixels in which everything has a colour of its own.
   * Needs no search tree, so a million triangles open at once. `within`: met from inside.
   */
  private numbered(left: number, top: number, side: number, n: number, loose = false): { hit: { place: number } | { part: string } | null; within: boolean }[] {
    const list: { mesh: THREE.Mesh; hit: { place: number } | { part: string } }[] = [], counts = (s: { item: PartItem }): boolean => !s.item.loose || (loose && !!s.item.clickable);
    for (const [id, s] of this.shown) if (s.group.visible && counts(s)) for (const mesh of [s.skin, s.cut]) list.push({ mesh, hit: { part: id } });
    for (const mesh of this.places.children as THREE.Mesh[]) list.push({ mesh, hit: { place: mesh.userData['place'] as number } });
    const own = list.map(({ mesh }) => mesh.material), background = this.scene.background, hidden = [this.rim.group, this.sheet, this.ground, this.choice, this.seam, this.lines, this.plates, this.see.overlay, this.lit.group, this.sizes.group, this.notes.group, ...this.faded.values(), ...[...this.shown.values()].filter((s) => !counts(s)).map((s) => s.group)].filter((o): o is NonNullable<typeof o> => !!o?.visible);
    list.forEach(({ mesh, hit }, i) => {
      const m = (this.numbers[i] ??= new THREE.ShaderMaterial({
        uniforms: { number: { value: new THREE.Vector2(((i + 1) & 255) / 255, (((i + 1) >> 8) & 255) / 255) }, cut: { value: UNCUT.clone() } },
        clipping: true,
        vertexShader: `${CUT_VERTEX}\n${CLIP.vertexHead}\nvoid main() { ${CUT_AT} vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; ${CLIP.vertex} }`,
        // Blue: seen from within, so what is before the eye there is the cut through this part. Where two parts touch, the one looked out of comes first.
        fragmentShader: `uniform vec2 number; ${CUT_VARYING}\n${CLIP.fragmentHead}\nvoid main() {\n${CLIP.fragment}\n${CUT_AWAY} gl_FragDepth = gl_FragCoord.z + (gl_FrontFacing ? 3e-7 : 0.0); gl_FragColor = vec4(number, gl_FrontFacing ? 0.0 : 1.0, 1.0); }`,
      }));
      m.depthTest = !('place' in hit);
      this.cutFor(m);
      // Of what is cut away to look behind it, the inside is no place to click.
      m.side = this.behind ? THREE.FrontSide : THREE.DoubleSide;
      m.clippingPlanes = this.behind && !('place' in hit) ? [this.behind] : null;
      mesh.material = m;
    });
    for (const o of hidden) o.visible = false;
    this.scene.background = null;
    const { clientWidth: w, clientHeight: h } = this.host, px = new Uint8Array(4 * n * n), target = n === 1 ? this.pickTarget : new THREE.WebGLRenderTarget(n, n);
    this.camera.setViewOffset(w, h, left, top, side, side);
    this.renderer.setRenderTarget(target);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(target, 0, 0, n, n, px);
    this.renderer.setRenderTarget(null);
    if (target !== this.pickTarget) target.dispose();
    this.camera.clearViewOffset();
    this.scene.background = background;
    for (const o of hidden) o.visible = true;
    list.forEach(({ mesh }, i) => { mesh.material = own[i]!; });
    this.draw();
    // The graphics card gives the lowest row first.
    return Array.from({ length: n * n }, (_, c) => { const at = 4 * ((n - 1 - Math.floor(c / n)) * n + (c % n)); return { hit: list[px[at]! + 256 * px[at + 1]! - 1]?.hit ?? null, within: px[at + 2]! > 127 }; });
  }

  private place(e: PointerEvent): [number, number] {
    const r = this.renderer.domElement.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }
  /** The thing at a point of the view. False when there is nothing. */
  private spot(x: number, y: number, more = false): boolean {
    const hit = this.pick(x, y);
    if (hit && 'place' in hit) {
      this.events.onPlace(hit.place);
      return true;
    }
    // On the cut through a part there is no skin to take.
    if (!hit || hit.inner) return false;
    const { from, way } = this.rayTo(hit.part, [x, y]);
    this.events.onSpot(hit.part, from, way, more);
    return true;
  }
  /** From the eye through a point of the view, in the part's own place. Cut open, it starts at the cut: what lies before that is not met. */
  private rayTo(id: string, at: readonly [number, number]): { from: Vec3; way: Vec3 } {
    const off = this.offsetOf(id), way = this.ray(at), span = this.span(at), eye = this.camera.position.clone();
    // Looking behind something, or into it: from that plane on, as before it nothing is met.
    const before = this.behind && this.behind.distanceToPoint(eye) < 0 ? -this.behind.distanceToPoint(eye) / this.behind.normal.dot(way) : 0;
    eye.addScaledVector(way, Math.max(0, span?.open ? span.near - AWAY_MM : 0, before < Infinity ? before : 0));
    return { from: [eye.x - off[0], eye.y - off[1], eye.z - off[2]], way: [way.x, way.y, way.z] };
  }
  private ray([x, y]: readonly [number, number]): THREE.Vector3 {
    this.camera.updateMatrixWorld();
    return new THREE.Vector3((2 * x) / this.host.clientWidth - 1, 1 - (2 * y) / this.host.clientHeight, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
  }
  /** Points of the seam (in the part's own place) on the screen: pixels from the top left, and how far from the eye, mm; null when not in view or cut away. */
  private onScreen(points: ArrayLike<number>, on: THREE.Object3D = this.seam): ([number, number, number] | null)[] {
    this.camera.updateMatrixWorld();
    const { clientWidth: w, clientHeight: h } = this.host, off = on.position, out: ([number, number, number] | null)[] = [], v = new THREE.Vector3();
    for (let i = 0; i + 2 < points.length; i += 3) {
      v.set(points[i]! + off.x, points[i + 1]! + off.y, points[i + 2]! + off.z);
      const far = v.distanceTo(this.camera.position), away = (this.cut?.distanceToPoint(v) ?? 0) < -AWAY_MM;
      v.project(this.camera);
      out.push(away || v.z < -1 || v.z > 1 ? null : [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, far]);
    }
    return out;
  }
  /**
   * The dot under the pointer that can be seen, or -1: the nearest to the pointer that is not behind the skin. With the model faded by
   * See through all dots are seen, also through it: still the nearest to the pointer, and of dots at one place the nearest to the viewer.
   */
  private dotAt(at: Px, touch: boolean): number {
    const s = this.seamNow;
    if (!s || !this.seam.visible) return -1;
    const shown = this.onScreen(s.dots), reach = touch ? DOT_REACH.touch : DOT_REACH.mouse;
    // Only when the viewer asked to see through it: faded for a cut that is checked, a dot of the far side is not taken by mistake (CX-56).
    if (this.see.isOn && this.see.level < 1) return dotMeant(shown, at, reach);
    return dotsNear(shown.map((p) => p && [p[0], p[1]]), at, reach).find((i) => shown[i]![2] <= reaches(this.depthAt(shown[i]![0], shown[i]![1]))) ?? -1;
  }
  /**
   * The gap between two dots whose line is under the pointer, or null. Only a line before the skin counts, also with See through on: a new
   * dot is put on the skin that faces the viewer, so it must not be put into a line on the far side.
   */
  private gapAt(at: Px, touch: boolean): number | null {
    const s = this.seamNow, dots = s?.through ?? s?.dots;
    if (!s || !dots || !this.seam.visible || dots.length < 6 || s.line.length < 6) return null;
    const shown = this.onScreen(s.line), near = piecesNear(shown.map((p) => p && [p[0], p[1]]), s.closed, at, touch ? LINE_REACH.touch : LINE_REACH.mouse);
    if (!near.length) return null;
    const place = ({ index, along }: { index: number; along: number }): [number, number, number] => { const a = shown[index]!, b = shown[(index + 1) % shown.length]!; return [0, 1, 2].map((k) => a[k]! + along * (b[k]! - a[k]!)) as [number, number, number]; };
    const skin = this.depthAt(at[0], at[1]);
    if (skin === Infinity) return null;
    // The skin may slope between the pointer and the line beside it. On a steep one the nearest piece is looked at where it is itself.
    const pixel = (2 * skin * Math.tan((this.camera.fov * Math.PI) / 360)) / this.host.clientHeight;
    let hit = near.find((q) => place(q)[2] <= reaches(skin) + 1.5 * q.off * pixel);
    if (!hit) {
      const [x, y, far] = place(near[0]!);
      if (far <= reaches(this.depthAt(x, y))) hit = near[0];
    }
    return hit ? gapOf((this.seamPlaces ??= dotsOnLine(s.line, dots, s.closed)), hit.index) : null;
  }
  /** Whether what lies before a plane is faded, and clicks go through that (Look behind): only skin that faces the viewer is met there. */
  looksBehind(): boolean { return !!this.behind; }
  /** Whether a place of a part (in the part's own place) is seen now: not cut away, and with nothing before it. */
  seesPlace(id: string, at: readonly [number, number, number]): boolean {
    const shown = this.shown.get(id), off = this.offsetOf(id), on = new THREE.Object3D();
    if (!shown?.group.visible) return false;
    on.position.set(off[0]!, off[1]!, off[2]!);
    if (this.behind && this.behind.distanceToPoint(new THREE.Vector3(...at).add(on.position)) < -AWAY_MM) return false;
    const p = this.onScreen(at, on)[0];
    return !!p && p[2] <= reaches(this.depthAt(p[0], p[1]));
  }
  /** The second edge under the pointer that is not behind the skin, or -1; not where the line itself is nearer. */
  private otherAt(at: Px, touch: boolean): number {
    const s = this.seamNow;
    if (!s?.others?.length || !this.seam.visible) return -1;
    const reach = touch ? LINE_REACH.touch : LINE_REACH.mouse, flat = (l: Float32Array): (Px | null)[] => this.onScreen(l).map((p) => p && [p[0], p[1]]), own = piecesNear(flat(s.line), s.closed, at, reach)[0]?.off ?? Infinity;
    let best = -1, least = own;
    s.others.forEach((l, k) => {
      const near = piecesNear(flat(l), false, at, reach)[0];
      if (!near || near.off >= least) return;
      const p = this.onScreen(l)[near.index]!;
      if (p[2] <= reaches(this.depthAt(p[0], p[1]))) [best, least] = [k, near.off];
    });
    return best;
  }
  /** How far from the eye the skin of a part is at a point of the view, mm; Infinity where there is none. Read from a picture of one pixel, as `pick`. */
  private depthAt(x: number, y: number): number {
    const counted = [...this.shown.values()].filter((s) => s.group.visible && !s.item.loose), meshes = counted.flatMap((s) => [s.skin, s.cut] as THREE.Mesh[]), own = meshes.map((m) => m.material);
    const background = this.scene.background, hidden = [this.rim.group, this.places, this.sheet, this.ground, this.choice, this.seam, this.lines, this.plates, this.see.overlay, this.lit.group, this.sizes.group, this.notes.group, ...this.faded.values(), ...[...this.shown.values()].filter((s) => !counted.includes(s)).map((s) => s.group)].filter((o): o is NonNullable<typeof o> => !!o?.visible);
    this.depth.uniforms['most']!.value = this.camera.far;
    this.cutFor(this.depth);
    this.depth.side = this.behind ? THREE.FrontSide : THREE.DoubleSide;
    this.depth.clippingPlanes = this.behind ? [this.behind] : null;
    for (const m of meshes) m.material = this.depth;
    for (const o of hidden) o.visible = false;
    this.scene.background = null;
    const { clientWidth: w, clientHeight: h } = this.host, px = new Uint8Array(4);
    // The middle of the pixel is the point asked for.
    this.camera.setViewOffset(w, h, x - 0.5, y - 0.5, 1, 1);
    this.renderer.setRenderTarget(this.pickTarget);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, px);
    this.renderer.setRenderTarget(null);
    this.camera.clearViewOffset();
    this.scene.background = background;
    for (const o of hidden) o.visible = true;
    meshes.forEach((m, i) => { m.material = own[i]!; });
    if (!px[3]) return Infinity;
    const span = px[3] < 191 ? this.span([x, y]) : null;
    return span?.open ? span.near : ((px[0]! + 256 * px[1]! + 65536 * px[2]!) / 16777215) * this.camera.far;
  }
  /** The view turns round a point as deep as what is under the pointer, so that zooming and moving stay as quick from close by. */
  private layTurn(at: Px): void {
    if (this.flat) return; // from so far away its steps are even by themselves
    turnRoundDepth(this.camera, this.controls, depthToTurn(this.camera, this.box(), () => {
      const far = this.depthAt(at[0], at[1]);
      return far === Infinity ? far : far * this.ray(at).dot(this.camera.getWorldDirection(new THREE.Vector3()));
    }));
  }
  /** A press on a dot while putting dots: it is dragged (or chosen, if it is not moved), and the view does not turn. */
  private readonly onDotDown = (e: PointerEvent): void => {
    if (e.target !== this.renderer.domElement || this.handing) return;
    const first = !this.fingers.size;
    if (e.pointerType === 'touch') this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.brush) return this.brushDown(e, first);
    if (!first && e.pointerType === 'touch') return this.toView();
    if (this.grabbed) return e.stopImmediatePropagation();
    if (this.takeHold(e)) return e.stopImmediatePropagation();
    // The dot is held by one pointer; the mouse beside a finger does nothing until it is let go.
    if (this.dragging && e.pointerId !== this.dragging.pointer) return e.stopImmediatePropagation();
    this.endDrag();
    this.pressed = null;
    if (!this.dotting || !this.seamNow || (e.button !== 0 && e.button !== 2)) return;
    const at = this.place(e), i = this.dotAt(at, e.pointerType === 'touch');
    if (i < 0) return;
    e.stopImmediatePropagation();
    cancelAnimationFrame(this.tipping);
    this.stopHover();
    this.renderer.domElement.focus({ preventScroll: true });
    // A right-click takes it away when it is let go, in `onUp`: here only the view is kept from moving.
    if (e.button !== 0 || e.ctrlKey) return void (this.pressed = { index: i, at });
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.dragging = { index: i, at, was: this.dotsShown()?.dots[i] ?? at, moved: false, pointer: e.pointerId, wait: 0, free: e.altKey };
    this.renderer.domElement.style.cursor = 'grabbing';
  };
  /** Only no menu of the browser: it is asked for when the button is let go on Windows, but when it is pressed on macOS and Linux, so nothing is done with it. */
  private readonly onMenu = (e: MouseEvent): void => { if (this.dotting) e.preventDefault(); };
  private readonly onLost = (e: PointerEvent): void => { if (e.pointerId === this.grabbed?.pointer) this.letGo(false); if (e.pointerId === this.dragging?.pointer) this.endDrag(); };
  /** Tells where a dragged dot goes: the part under the pointer, as a ray. Off the part, it stays where it was. */
  private dragTo(index: number, at: Px | null, done: boolean, free: boolean): void {
    const hit = at && this.pick(at[0], at[1]);
    if (at && hit && 'part' in hit && !hit.inner) {
      const { from, way } = this.rayTo(hit.part, at);
      this.events.onDotDrag?.(index, hit.part, from, way, done, free);
    } else if (done) this.events.onDotDrag?.(index, '', [0, 0, 0], [0, 0, 1], true, free);
  }
  /** Ends a drag, however it came to its end. One that has moved is always told to be done, once. */
  private endDrag(at: Px | null = null): void {
    const d = this.dragging;
    if (!d) return;
    cancelAnimationFrame(d.wait);
    this.dragging = null;
    this.renderer.domElement.style.cursor = this.dotting ? 'crosshair' : this.choosing ? 'pointer' : '';
    if (d.moved) this.dragTo(d.index, at, true, d.free);
  }
  private stopHover(): void {
    if (this.hover) cancelAnimationFrame(this.hover.wait);
    this.hover = null;
  }
  /** The cursor over a dot, over the line and elsewhere, looked at once a picture at most. */
  private hoverAt(at: Px): void {
    if (this.hover) return void (this.hover.at = at);
    const h = (this.hover = { at, wait: requestAnimationFrame(() => {
      this.hover = null;
      if (this.gone || !this.dotting || this.dragging || this.down) return;
      const dot = this.dotAt(h.at, false), near = dot === 0 && !!this.firstDot;
      const cursor = near ? 'pointer' : dot >= 0 ? 'grab' : this.otherAt(h.at, false) >= 0 ? 'pointer' : this.gapAt(h.at, false) !== null ? 'copy' : this.dotBehind(h.at, false) >= 0 ? 'pointer' : 'crosshair';
      this.renderer.domElement.style.cursor = cursor;
      // Before the first dot there is no line to draw on, and finding the part under the pointer reads a picture back.
      if (this.events.onSeamAim && this.seamNow?.dots.length && !this.seamNow.closed) {
        const hit = cursor === 'crosshair' ? this.pick(h.at[0], h.at[1]) : null, on = hit && 'part' in hit && !hit.inner ? hit.part : '', { from, way } = on ? this.rayTo(on, h.at) : { from: [0, 0, 0] as Vec3, way: [0, 0, 1] as Vec3 };
        this.events.onSeamAim(on, from, way);
      }
      const size = near ? FIRST_PX.near : FIRST_PX.rest;
      if (this.firstDot && this.firstDot.size !== size) { this.firstDot.size = size; this.draw(); }
    }) });
  }
  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.brush && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      const at: Px = [this.host.clientWidth / 2, this.host.clientHeight / 2], hit = e.repeat ? null : this.pick(at[0], at[1]);
      if (hit && 'part' in hit && !hit.inner) this.brushOver(hit.part, [at]);
      return;
    }
    if (this.choosing && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.spot(this.host.clientWidth / 2, this.host.clientHeight / 2);
      return;
    }
    const turn = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key], zoom = { '+': 1 / 1.15, '=': 1 / 1.15, '-': 1.15 }[e.key];
    if (!turn && !zoom) return;
    e.preventDefault();
    e.stopPropagation();
    cancelAnimationFrame(this.tipping);
    if (zoom) this.layTurn([this.host.clientWidth / 2, this.host.clientHeight / 2]);
    const away = this.camera.position.clone().sub(this.controls.target);
    if (zoom) away.multiplyScalar(zoom);
    if (turn) {
      away.applyAxisAngle(this.camera.up, turn[0]! * 0.12);
      // Never over the top, where left and right would change places.
      const tall = away.angleTo(this.camera.up), to = Math.min(Math.PI - 0.05, Math.max(0.05, tall + turn[1]! * 0.12));
      const axis = new THREE.Vector3().crossVectors(this.camera.up, away).normalize();
      away.applyAxisAngle(axis, to - tall);
    }
    this.camera.position.copy(this.controls.target).add(away);
    this.controls.update();
    this.draw();
  };
  private rightAt: Px | null = null;
  private readonly onDown = (e: PointerEvent): void => {
    if (this.handing || this.viewing) return;
    this.rightAt = e.button === 2 && !this.dotting && (this.choosing || this.brush) ? this.place(e) : null;
    if (e.button !== 0) return;
    cancelAnimationFrame(this.tipping);
    if (this.brush) {
      if (this.brush.stroke?.pointer === e.pointerId) this.renderer.domElement.setPointerCapture(e.pointerId);
      return;
    }
    const at = this.place(e);
    this.down = at;
    this.strayed = 0;
    if (this.looping) {
      this.renderer.domElement.setPointerCapture(e.pointerId);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', this.stroking ? 'parts-line parts-stroke' : 'parts-line parts-loop');
      svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', this.stroking ? 'polyline' : 'polygon'));
      this.host.appendChild(svg);
      this.loop = { points: [at], svg };
      return;
    }
    if (!this.drawing) return;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'parts-line');
    svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'line'));
    this.host.appendChild(svg);
    this.line = { from: at, svg };
  };
  private readonly onMove = (e: PointerEvent): void => {
    this.pointer = this.place(e);
    if (this.fingers.has(e.pointerId)) this.fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (this.down) this.strayed = Math.max(this.strayed, Math.hypot(this.pointer[0] - this.down[0], this.pointer[1] - this.down[1]));
    if (this.brush) {
      const s = this.brush.stroke;
      if (e.pointerType !== 'touch') this.showRing(e.buttons && s?.pointer !== e.pointerId ? null : this.place(e));
      if (s?.pointer !== e.pointerId) return;
      for (const q of e.getCoalescedEvents?.() ?? []) this.brushTo(this.place(q));
      this.brushTo(this.place(e));
      return;
    }
    const held = this.grabbed;
    if (held) {
      if (e.pointerId !== held.pointer) return;
      if (!(e.buttons & 1)) return this.letGo(false);
      if (!held.going && Math.hypot(this.pointer[0] - held.at[0], this.pointer[1] - held.at[1]) <= slack(e)) return;
      held.going = true;
      held.at = this.place(e);
      if (!held.wait) held.wait = requestAnimationFrame(() => { held.wait = 0; if (this.grabbed === held) this.moveHeld(held.at, false); });
      return;
    }
    if (!this.down && !e.buttons && this.events.onPartDrag && this.laid && e.pointerType !== 'touch') this.renderer.domElement.style.cursor = this.overMovable(this.place(e)) ? 'grab' : '';
    if (!this.down && !e.buttons && e.pointerType !== 'touch' && this.placeList.some((p) => p.slides)) this.renderer.domElement.style.cursor = this.overSlide(this.place(e)) ? 'grab' : '';
    if (!this.down && !e.buttons && this.see.plugs.length && e.pointerType !== 'touch') this.renderer.domElement.style.cursor = this.knobAt(this.place(e), 13) || this.overPlug(this.place(e)) ? 'grab' : '';
    const drag = this.dragging;
    if (drag) {
      if (e.pointerId !== drag.pointer) return;
      // The button was let go where the page did not hear of it.
      if (!(e.buttons & 1)) return this.endDrag();
      const at = this.place(e);
      if (!drag.moved && Math.hypot(at[0] - drag.at[0], at[1] - drag.at[1]) <= slack(e)) return;
      drag.moved = true;
      drag.at = at;
      drag.free = e.altKey;
      // Once a frame at most: each is a picture of the parts to read, and a question to the worker.
      if (!drag.wait) drag.wait = requestAnimationFrame(() => { drag.wait = 0; if (this.dragging === drag) this.dragTo(drag.index, drag.at, false, drag.free); });
      return;
    }
    if (this.pressed) {
      const at = this.place(e);
      if (Math.hypot(at[0] - this.pressed.at[0], at[1] - this.pressed.at[1]) > 4) this.pressed = null;
    }
    if (this.dotting && !this.down && !e.buttons && this.seamNow && e.pointerType !== 'touch') this.hoverAt(this.place(e));
    if (this.hovering && !e.buttons && e.pointerType !== 'touch') this.rest(this.place(e));
    if (this.loop) {
      const at = this.place(e), last = this.loop.points[this.loop.points.length - 1]!;
      if (Math.hypot(at[0] - last[0], at[1] - last[1]) < 3) return;
      this.loop.points.push(at);
      this.loop.svg.firstElementChild!.setAttribute('points', this.loop.points.map((q) => q.join(',')).join(' '));
      return;
    }
    if (!this.line) return;
    const [x, y] = this.place(e), l = this.line.svg.firstElementChild!;
    for (const [k, v] of [['x1', this.line.from[0]], ['y1', this.line.from[1]], ['x2', x], ['y2', y]] as const) l.setAttribute(k, String(v));
  };
  private readonly onUp = (e: PointerEvent): void => {
    const right = this.rightAt;
    if (right && e.button === 2) {
      this.rightAt = null;
      const at = this.place(e);
      if (Math.hypot(at[0] - right[0], at[1] - right[1]) <= 4) this.events.onTakeBack?.();
    }
    if (this.brush) return void (this.brush.stroke?.pointer === e.pointerId && this.brushUp());
    if (this.grabbed) return void (e.pointerId === this.grabbed.pointer && this.letGo(false, this.grabbed.going ? this.place(e) : undefined));
    const drag = this.dragging;
    if (drag && e.pointerId === drag.pointer) {
      this.endDrag(this.place(e));
      if (!drag.moved) this.events.onDot?.(drag.index, 'choose');
      return;
    }
    const from = this.down, to = this.place(e), on = this.pressed;
    this.down = this.pressed = null;
    // A right-click on a dot (or Ctrl and a click): only when it was pressed and let go on the same one.
    if (on) {
      if (this.dotting && Math.hypot(to[0] - on.at[0], to[1] - on.at[1]) <= 4 && this.dotAt(to, false) === on.index) this.events.onDot?.(on.index, 'remove');
      return;
    }
    if (!from) return;
    const far = Math.hypot(to[0] - from[0], to[1] - from[1]), tapped = Math.max(far, this.strayed) <= slack(e);
    if (this.loop) {
      const points = this.loop.points;
      this.stopLoop();
      // A click, not a loop: on the place that is shown it starts over, as the panel says.
      if (tapped && points.length < 3) {
        const hit = this.pick(to[0], to[1]);
        if (hit && 'place' in hit) this.events.onPlace(hit.place);
        return;
      }
      if (this.stroking) return void this.finishStroke([...points, to]);
      // A loop was drawn: the last one goes, even when this one turns out too small or around nothing.
      this.events.onLoopStart?.();
      this.finishLoop(points);
      return;
    }
    if (this.line) {
      this.stopLine();
      const plane = far < 12 ? null : this.through(from, to);
      this.events.onLine(plane);
      if (plane) this.tip(plane.normal);
      return;
    }
    if (!tapped) return; // the view was turned
    if (this.behindNext) return this.lookBehindAt(to);
    if (this.dotting) {
      const touch = e.pointerType === 'touch', other = this.otherAt(to, touch);
      if (other >= 0) return void this.events.onSeamOther?.(other);
      const gap = this.gapAt(to, touch), hit = gap !== null ? this.pick(to[0], to[1]) : null;
      if (gap !== null && hit && 'part' in hit && !hit.inner && hit.part === this.seamOf) {
        const { from, way } = this.rayTo(hit.part, to);
        return void this.events.onSeamInsert?.(gap, hit.part, from, way);
      }
      const behind = this.dotBehind(to, touch);
      if (behind >= 0) return this.turnToDot(behind);
    }
    const lit = this.choosing ? this.litAt(to) : -1;
    if (lit >= 0) return void this.events.onLit?.(lit);
    if (this.choosing || this.dotting) return void (this.spot(to[0], to[1], e.ctrlKey || e.metaKey || e.shiftKey) || this.events.onSpotMissed?.(e.ctrlKey || e.metaKey || e.shiftKey));
    const hit = this.pick(to[0], to[1], true);
    if (hit && 'place' in hit) this.events.onPlace(hit.place);
    else this.events.onPart(hit ? hit.part : null);
  };
  private readonly onCancel = (e: PointerEvent): void => {
    if (this.brush?.stroke?.pointer === e.pointerId) this.dropStroke();
    if (e.pointerId === this.grabbed?.pointer) return this.letGo(false);
    if (this.dragging && e.pointerId !== this.dragging.pointer) return;
    this.endDrag();
    this.down = this.pressed = null;
    this.stopLine();
    this.stopLoop();
  };
  private readonly stopLoop = (): void => {
    this.loop?.svg.remove();
    this.loop = null;
  };
  /**
   * A line drawn across a part: it must start off the part, cross it and end off it again, so that it is clear where the part comes
   * apart. The part is the selected one when the line crosses it, else the one most of its points lie on. At most 2,000 points are kept.
   */
  private finishStroke(drawn: [number, number][]): void {
    const along = [0];
    for (let i = 1; i < drawn.length; i++) along.push(along[i - 1]! + Math.hypot(drawn[i]![0] - drawn[i - 1]![0], drawn[i]![1] - drawn[i - 1]![1]));
    const length = along.at(-1)!;
    if (drawn.length < 2 || length < 12) return void this.events.onStrokeMissed?.();
    // Kept: at most `strokeMost` points, both ends among them, evenly by their order.
    const kept = thinOut(drawn, this.strokeMost);
    if (this.strokeFree) return void (this.selected ? this.strokeOn(this.selected, kept) : this.events.onStrokeMissed?.());
    const looked = lookAlong(drawn, this.screenRect(this.selected, 'skin'), this.screenRect(this.selected, 'cut'), this.screenRect(this.selected, 'both'));
    const on = looked.map((q) => { const hit = this.pick(q[0], q[1]); return hit && 'part' in hit ? hit.part : hit ? this.selected : null; });
    const count = new Map<string, number>();
    for (const p of on) if (p) count.set(p, (count.get(p) ?? 0) + 1);
    const id = this.selected && count.has(this.selected) ? this.selected : [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!id || on[0] === id || on.at(-1) === id) return void this.events.onStrokeMissed?.();
    this.strokeOn(id, kept);
  }
  private strokeOn(id: string, kept: [number, number][]): void {
    const off = this.offsetOf(id), eye = this.camera.position;
    this.events.onStroke?.(id, [eye.x - off[0], eye.y - off[1], eye.z - off[2]], kept.map((q) => { const w = this.ray(q); return [w.x, w.y, w.z]; }));
  }
  /** The part the loop goes around: the one most of its points lie on, or the one in its middle. Too small a loop is nothing. */
  private finishLoop(points: [number, number][]): void {
    const xs = points.map((q) => q[0]), ys = points.map((q) => q[1]);
    if (points.length < 3 || Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys) < 16) return;
    const mid: [number, number] = [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length], count = new Map<string, number>();
    for (const q of [mid, ...points.filter((_, i) => i % Math.ceil(points.length / 24) === 0)]) {
      const hit = this.pick(q[0], q[1]);
      // A place shown is on the chosen part: a loop drawn again over the last one.
      const part = hit && ('part' in hit ? hit.part : this.selected);
      if (part) count.set(part, (count.get(part) ?? 0) + 1);
    }
    const id = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!id) return;
    const off = this.offsetOf(id), eye = this.camera.position;
    this.events.onLoop?.(id, [eye.x - off[0], eye.y - off[1], eye.z - off[2]], points.map((q) => { const w = this.ray(q); return [w.x, w.y, w.z]; }));
  }
  private readonly stopLine = (): void => {
    this.line?.svg.remove();
    this.line = null;
  };

  /** Looks from a side: at all of the model, or, `here`, at what is in the middle now and from as near. */
  lookFrom(way: Vec3, here = false): void {
    if (here) this.turnTo(new THREE.Vector3(...way));
    else this.fit(way);
  }
  /** Seen along a plane, its places are lines. This moves the eye a little to one side of it, so that they can be seen. */
  private tip(normal: Vec3): void {
    const from = this.camera.position.clone().sub(this.controls.target);
    this.turnTo(from.clone().addScaledVector(new THREE.Vector3(...normal), from.length() * 0.45));
  }
  /**
   * Turns the view, if need be, so that the line where a part comes off toward `way` is seen: from the side it comes off to, when it is seen
   * from behind now. The least turn that does.
   */
  face(way: Vec3): void {
    const w = new THREE.Vector3(...way).normalize(), now = this.camera.position.clone().sub(this.controls.target).normalize(), along = now.dot(w);
    if (along > -0.5) return;
    const side = now.addScaledVector(w, -along);
    // Seen right from behind: over the top.
    if (side.length() < 0.3) side.set(0, 0, 1).addScaledVector(w, -w.z);
    if (side.length() < 0.3) side.set(0, -1, 0);
    this.turnTo(side.normalize().multiplyScalar(0.7).addScaledVector(w, 0.7));
  }
  /** Turns so that a cut is seen as a face, not from its edge: a little from the side the piece comes off to (`way`), never from under the plate. Gives where it was looked from before, and now. */
  seeCut(way: Vec3, { middle, radiusMm }: { middle: Vec3; radiusMm: number }): { was: Vec3; now: Vec3 } {
    const w = new THREE.Vector3(...way).normalize(), from = this.camera.position.clone().sub(this.controls.target), far = from.length(), was = from.toArray() as Vec3, now = from.normalize();
    w.z = Math.abs(w.z);
    const along = now.dot(w);
    if (along <= 0.4) {
      const side = now.clone().addScaledVector(w, -along);
      if (side.length() < 0.3) side.set(0, -1, 0).addScaledVector(w, w.y);
      now.copy(side.normalize().multiplyScalar(0.8).addScaledVector(w, 0.6));
    }
    // Closer, with enough round it to know where it is.
    const near = (radiusMm * 4) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.min(1, this.camera.aspect);
    this.turnTo(now.setLength(Math.min(far, Math.max(near, far / 4))), new THREE.Vector3(...middle));
    return { was, now: now.toArray() as Vec3 };
  }
  /** Turns until a dot of the far side is in front: dragged from here it would jump to the skin before it. */
  private turnToDot(index: number): void {
    const dots = this.seamNow!.dots, n = dots.length / 3, at = (i: number): THREE.Vector3 => new THREE.Vector3(dots[3 * i], dots[3 * i + 1], dots[3 * i + 2]), middle = new THREE.Vector3();
    for (let i = 0; i < n; i++) middle.addScaledVector(at(i), 1 / n);
    const now = this.camera.position.clone().sub(this.controls.target).normalize(), out = at(index).sub(middle);
    if (out.length() > 1e-6) this.turnTo(now.multiplyScalar(0.3).add(out.normalize()));
  }
  /** While a cut is checked: the dot under the pointer that lies on the far side. */
  private dotBehind(at: Px, touch: boolean): number {
    return this.seamNow && this.see.focusNow && !(this.see.isOn && this.see.level < 1) ? dotMeant(this.onScreen(this.seamNow.dots), at, touch ? DOT_REACH.touch : DOT_REACH.mouse) : -1;
  }
  /** Goes to a marked place: looks at it from `way`, near enough to see it well, and far enough to see where on the model it is. */
  showPlace(id: number, way: Vec3): void {
    const mark = this.places.children.find((m) => m.userData['place'] === id) as THREE.Mesh | undefined, all = this.box();
    if (!mark || all.isEmpty()) return;
    mark.geometry.computeBoundingSphere();
    const { center, radius } = mark.geometry.boundingSphere!, whole = all.getBoundingSphere(new THREE.Sphere()).radius, to = new THREE.Vector3(...way).normalize();
    // Not right from above or below, where the model has no upright.
    if (Math.abs(to.z) > 0.85) to.set(to.x, to.y - 0.6, to.z);
    const far = Math.min(whole, Math.max(PLACE_SHARE * whole, 2.5 * radius)) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.min(1, this.camera.aspect);
    this.turnTo(to.setLength(far), center.clone().add(mark.position).add(this.places.position));
  }
  /** Goes to a spot of a part, near enough to see it well: looks at it from `way`, the side it faces. */
  showSpot(id: string, at: Vec3, way: Vec3, radiusMm: number): void {
    const off = this.offsetOf(id), to = new THREE.Vector3(...way), whole = this.box().getBoundingSphere(new THREE.Sphere()).radius;
    if (to.length() < 1e-6) to.set(0, -1, 0);
    to.normalize();
    // Not right from above or below, where the model has no upright.
    if (Math.hypot(to.x, to.y) < 0.05) to.y = -0.05;
    const far = Math.min(whole, Math.max((PLACE_SHARE * whole) / 2, 2.5 * radiusMm)) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2)) / Math.min(1, this.camera.aspect);
    this.turnTo(to.setLength(far), new THREE.Vector3(at[0] + off[0], at[1] + off[1], at[2] + off[2]));
  }
  /** Moves the eye round the middle to where `to` points, over a moment. With `middle` also that, and as near as `to` is long. */
  private turnTo(to: THREE.Vector3, middle?: THREE.Vector3): void {
    const { target } = this.controls, was = target.clone(), from = this.camera.position.clone().sub(target), far = from.length(), near = middle ? to.length() : far;
    const turn = new THREE.Quaternion().setFromUnitVectors(from.clone().normalize(), to.clone().normalize()), none = new THREE.Quaternion();
    const time = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350, start = performance.now();
    const step = (now: number): void => {
      const t = time ? Math.min(1, (now - start) / time) : 1;
      const s = t * (2 - t);
      if (middle) target.lerpVectors(was, middle, s);
      this.camera.position.copy(target).add(from.clone().applyQuaternion(none.clone().slerp(turn, s)).setLength(far + (near - far) * s));
      this.controls.update();
      this.draw();
      if (t < 1) this.tipping = requestAnimationFrame(step);
    };
    cancelAnimationFrame(this.tipping);
    this.tipping = requestAnimationFrame(step);
  }

  /** The plane through the eye and two points of the screen. Its normal points up, else to the right, else to the back. */
  private through(a: readonly [number, number], b: readonly [number, number]): { normal: Vec3; point: Vec3 } {
    const eye = this.camera.position, n = this.ray(a).cross(this.ray(b)).normalize(), lead = [n.z, n.x, n.y].find((v) => Math.abs(v) > 0.3) ?? 1;
    if (lead < 0) n.negate();
    return { normal: [n.x, n.y, n.z], point: [eye.x, eye.y, eye.z] };
  }
}

/** At most `most` of the points, evenly by their order, both ends among them. */
export function thinOut<T>(points: readonly T[], most: number): T[] {
  if (points.length <= most) return [...points];
  return Array.from({ length: most }, (_, i) => points[Math.round((i * (points.length - 1)) / (most - 1))]!);
}

/**
 * The places on a drawn line that are looked at to see what it crosses: the two ends and PICKS places evenly along it, however few
 * points it has (a quick line has two); and, for each of `rects` given (where the part's skin, its faces of cuts, and both together lie
 * on the screen), PICKS more evenly along the stretches of the line inside it, each place once, so a narrow part does not fall between the places. Ends first and last.
 */
export function lookAlong(drawn: readonly (readonly [number, number])[], ...rects: ({ x0: number; y0: number; x1: number; y1: number } | null)[]): [number, number][] {
  const along = [0];
  for (let i = 1; i < drawn.length; i++) along.push(along[i - 1]! + Math.hypot(drawn[i]![0] - drawn[i - 1]![0], drawn[i]![1] - drawn[i - 1]![1]));
  const length = along.at(-1)!;
  const at = (d: number): [number, number] => {
    let i = 1;
    while (i < along.length - 1 && along[i]! < d) i++;
    const s = (d - along[i - 1]!) / Math.max(1e-9, along[i]! - along[i - 1]!);
    return [drawn[i - 1]![0] + s * (drawn[i]![0] - drawn[i - 1]![0]), drawn[i - 1]![1] + s * (drawn[i]![1] - drawn[i - 1]![1])];
  };
  const looked = Array.from({ length: PICKS }, (_, i) => at((i * length) / (PICKS - 1)));
  for (const rect of rects) if (rect) closer(rect);
  // Each place once (rectangles that are the same give the same places): the first and last points stay where they are.
  const seen = new Set<string>();
  return looked.filter((q, i) => {
    if (i === 0 || i === looked.length - 1) return true;
    const key = `${q[0].toFixed(3)},${q[1].toFixed(3)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  function closer(rect: { x0: number; y0: number; x1: number; y1: number }): void {
    const inside: [number, number][] = [];
    for (let i = 1; i < drawn.length; i++) {
      const [x0, y0] = drawn[i - 1]!, [x1, y1] = drawn[i]!, dx = x1 - x0, dy = y1 - y0;
      let lo = 0, hi = 1;
      for (const [p, q] of [[-dx, x0 - rect.x0], [dx, rect.x1 - x0], [-dy, y0 - rect.y0], [dy, rect.y1 - y0]] as const) {
        if (p === 0) { if (q < 0) hi = -1; continue; }
        const r = q / p;
        if (p < 0) lo = Math.max(lo, r); else hi = Math.min(hi, r);
      }
      if (lo < hi) inside.push([along[i - 1]! + lo * (along[i]! - along[i - 1]!), along[i - 1]! + hi * (along[i]! - along[i - 1]!)]);
    }
    const total = inside.reduce((t, [u, v]) => t + v - u, 0);
    if (total > 0) for (let k = 0; k < PICKS; k++) {
      let d = ((k + 0.5) * total) / PICKS;
      for (const [u, v] of inside) { if (d <= v - u) { looked.splice(-1, 0, at(u + d)); break; } d -= v - u; }
    }
  }
}

const boxOf = (g: THREE.BufferGeometry): THREE.Box3 => {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox!;
};

/** What is protected (the numbers in `kept`) is drawn in stripes over its own colour. */
function stripeKept(m: THREE.Material): void {
  // With what the skin does already: it may go a part of its way.
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kept;\nvarying float vKept;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKept = kept;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vKept;').replace('#include <color_fragment>', '#include <color_fragment>\nif (vKept > 0.5) diffuseColor.rgb = mod(gl_FragCoord.x + gl_FragCoord.y, 12.0) < 5.0 ? vec3(0.02, 0.09, 0.35) : mix(diffuseColor.rgb, vec3(1.0), 0.45);');
  };
  m.customProgramCacheKey = () => 'kept';
  m.needsUpdate = true;
}
/** Sends these places of a list to the graphics card. Those near each other go in one piece: many small ones take longer than a few with some that did not change. */
function sendAt(a: THREE.BufferAttribute, at: Uint32Array, w: number): void {
  let from = at[0]!, last = from, pieces = 0;
  const send = (): void => { a.addUpdateRange(w * from, w * (last - from + 1)); pieces++; };
  for (const v of at) { if (v - last > 2000 && pieces < 60) { send(); from = v; } last = v; }
  send();
  a.needsUpdate = true;
}
export { linear };
