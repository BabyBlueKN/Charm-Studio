/**
 * Pieces of a stamp's picture shown in a colour of their own: the top and the walls, right up to their edge. The solid stays as it is
 * and its triangles are not sorted: the pieces are painted flat into a small picture, and the part's own surface is drawn once more
 * where that picture and the height say it belongs to a piece. A view aid only, never measured, picked or exported.
 */
import * as THREE from 'three';
import type { Poly2 } from './viewport';

/** The flat picture of the pieces, over a box of the artwork (mm). */
export interface PieceMask {
  canvas: HTMLCanvasElement;
  min: readonly [number, number];
  max: readonly [number, number];
}

export interface PieceTint {
  /** The displayed object that carries the pieces. */
  id: string;
  mask: PieceMask;
  /** World to artwork (column-major): x and y as the picture reads, z in mm above the plate side of the stamp. */
  toArt: readonly number[];
  /** The heights between which the surface belongs to a piece (artwork z). */
  between: readonly [number, number];
  colour: string;
  /** Laid over the rest of the part, to quieten a colour that is too near `colour`. */
  rest?: { colour: string; opacity: number } | null;
  /** Cookies that show the same pieces (`CookieView.id`), and whether the pieces stand up in the dough. */
  cookies?: { ids: readonly string[]; raised: boolean };
}

/** Pixels per mm of a small piece, and the longest side of the picture of a large one. */
const FINE = 40, LONGEST = 2048;

export type PathOf = (r: Poly2) => Path2D;
export function piecePath(r: Poly2): Path2D {
  const p = new Path2D();
  for (const ring of [r.outer, ...r.holes]) {
    ring.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
    p.closePath();
  }
  return p;
}

/** Widths, largest first, with which the own pieces and the others take turns, so that the ground between two goes to the nearer one. */
export const shares = (marginMm: number, steps = 4): number[] => Array.from({ length: steps }, (_, i) => (marginMm * (steps - i)) / steps);

/**
 * Paint `own`, with `marginMm` round it for walls that lean outwards, but never on ground that is nearer to one of the `others`. The
 * own pieces are always painted whole.
 */
export function paintPieces(own: readonly Path2D[], others: readonly Path2D[], box: { min: readonly [number, number]; max: readonly [number, number] }, marginMm: number): PieceMask {
  const edge = marginMm + 0.1;
  const min: [number, number] = [box.min[0] - edge, box.min[1] - edge], max: [number, number] = [box.max[0] + edge, box.max[1] + edge];
  const w = max[0] - min[0], h = max[1] - min[1], k = Math.min(FINE, LONGEST / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w * k));
  canvas.height = Math.max(1, Math.ceil(h * k));
  const c = canvas.getContext('2d')!;
  // The first row is the lowest y, as the texture is read.
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, (-min[0] * canvas.width) / w, (-min[1] * canvas.height) / h);
  c.lineJoin = c.lineCap = 'round';
  c.fillStyle = c.strokeStyle = '#fff';
  const lay = (paths: readonly Path2D[], mm: number, how: GlobalCompositeOperation) => {
    c.globalCompositeOperation = how;
    c.lineWidth = 2 * mm;
    for (const p of paths) {
      c.fill(p, 'evenodd');
      if (mm > 0) c.stroke(p);
    }
  };
  for (const mm of others.length ? shares(marginMm) : [marginMm]) {
    lay(own, mm, 'source-over');
    lay(others, mm, 'destination-out');
  }
  lay(own, 0, 'source-over');
  return { canvas, min, max };
}

/** How different two colours look (CIE76): about 2 is just visible, 100 is black to white. */
export function colourGap(a: string, b: string): number {
  const lab = (css: string) => {
    const { r, g, b: bl } = new THREE.Color(css);
    const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27) * t / 116 + 16 / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * bl) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * bl), z = f((0.0193 * r + 0.1192 * g + 0.9505 * bl) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)] as const;
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

export class TintMaterial extends THREE.MeshLambertMaterial {
  readonly uniforms = {
    pieceToArt: { value: new THREE.Matrix4() },
    pieceMask: { value: null as THREE.Texture | null },
    pieceBox: { value: new THREE.Vector4() },
    pieceZ: { value: new THREE.Vector2() },
    pieceRest: { value: new THREE.Vector4() },
  };

  /** For another choice. `inFront`: on a surface that is not pushed back, a cookie. The material itself is kept, or the graphics card would build its program anew each time. */
  show(t: PieceTint, mask: THREE.Texture, inFront = false): this {
    this.polygonOffsetFactor = this.polygonOffsetUnits = inFront ? -1 : 0.5;
    const u = this.uniforms, { min, max } = t.mask, rest = t.rest ? new THREE.Color(t.rest.colour) : null;
    this.color.set(t.colour);
    u.pieceToArt.value.fromArray(t.toArt as number[]);
    u.pieceMask.value = mask;
    u.pieceBox.value.set(min[0], min[1], max[0] - min[0], max[1] - min[1]);
    u.pieceZ.value.set(...(t.between as [number, number]));
    u.pieceRest.value.set(rest?.r ?? 0, rest?.g ?? 0, rest?.b ?? 0, t.rest?.opacity ?? 0);
    return this;
  }

  constructor() {
    // Between the part's own surface, which is pushed back by 1, and its edges.
    super({ transparent: true, polygonOffset: true, polygonOffsetFactor: 0.5, polygonOffsetUnits: 0.5 });
    this.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 pieceToArt;\nvarying vec3 vPiece;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPiece = (pieceToArt * modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D pieceMask;\nuniform vec4 pieceBox, pieceRest;\nuniform vec2 pieceZ;\nvarying vec3 vPiece;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 pieceAt = (vPiece.xy - pieceBox.xy) / pieceBox.zw;
          bool ofPiece = texture2D(pieceMask, pieceAt).a > 0.5 && vPiece.z > pieceZ.x && vPiece.z < pieceZ.y
            && all(greaterThan(pieceAt, vec2(0.0))) && all(lessThan(pieceAt, vec2(1.0)));
          if (!ofPiece) diffuseColor = pieceRest;
          if (diffuseColor.a <= 0.0) discard;`);
    };
  }

  override customProgramCacheKey(): string {
    return 'piece-tint';
  }
}

export function maskTexture(m: PieceMask): THREE.Texture {
  const t = new THREE.CanvasTexture(m.canvas);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  return t;
}
