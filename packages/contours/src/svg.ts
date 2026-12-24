/**
 * SVG artwork → vector regions, without rasterising and without ever handing the file to a browser
 * renderer (spec §7.1: "preserve original vector geometry"; ARCHITECTURE: uploaded SVG is parsed by our
 * own parser and never inserted into the DOM).
 *
 * Supported: svg (nested), g, path (all commands, arcs), rect (rounded), circle, ellipse, line,
 * polyline, polygon, use/symbol, defs, <style> with simple selectors, style attributes, inherited
 * presentation attributes, transforms, units, fill-rule, strokes (width, caps, joins, miter limit),
 * opacity. Painting order is respected: light ("paper") shapes erase dark ("ink") shapes painted
 * before them, as they would on screen.
 *
 * Refused: DOCTYPE internal subsets and custom entities (XML entity expansion attacks), files and
 * element counts beyond the limits in @charm-studio/defaults.
 */
import { FillRule } from 'clipper2-ts';
import { difference, ringsToRegions, strokePolylines, union, mapRegions, totalArea, bounds as regionBounds } from './clip';
import { fairPolygon, type FairOptions } from './fair';
import type { Issue, Region, Ring, Vec2 } from './types';

// ---------------------------------------------------------------- XML

interface XNode {
  name: string;
  attrs: Map<string, string>;
  children: XNode[];
  text: string;
}

const PREDEFINED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(/&([^;\s&]{1,32});/g, (_, e: string) => {
    if (e[0] === '#') {
      const cp = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) throw new SvgError(`Invalid character reference "&${e};".`);
      return String.fromCodePoint(cp);
    }
    const v = PREDEFINED[e];
    if (v === undefined) throw new SvgError(`The SVG uses an entity "&${e};" that is not defined in XML. Custom entities are not supported.`);
    return v;
  });
}

export class SvgError extends Error {}

export interface SvgLimits {
  maxSvgBytes: number;
  maxSvgElements: number;
  maxPoints: number;
}

function parseXml(text: string, limits: SvgLimits): XNode {
  if (text.length > limits.maxSvgBytes) throw new SvgError(`The SVG is larger than ${Math.round(limits.maxSvgBytes / 1e6)} MB.`);
  const root: XNode = { name: '#root', attrs: new Map(), children: [], text: '' };
  const stack: XNode[] = [root];
  let i = 0;
  let count = 0;
  const n = text.length;
  while (i < n) {
    const lt = text.indexOf('<', i);
    const top = stack[stack.length - 1]!;
    if (lt < 0) {
      top.text += decodeEntities(text.slice(i));
      break;
    }
    if (lt > i) top.text += decodeEntities(text.slice(i, lt));
    if (text.startsWith('<!--', lt)) {
      const e = text.indexOf('-->', lt + 4);
      if (e < 0) throw new SvgError('Unterminated comment.');
      i = e + 3;
    } else if (text.startsWith('<?', lt)) {
      const e = text.indexOf('?>', lt + 2);
      if (e < 0) throw new SvgError('Unterminated processing instruction.');
      i = e + 2;
    } else if (text.startsWith('<![CDATA[', lt)) {
      const e = text.indexOf(']]>', lt + 9);
      if (e < 0) throw new SvgError('Unterminated CDATA section.');
      top.text += text.slice(lt + 9, e);
      i = e + 3;
    } else if (text.startsWith('<!DOCTYPE', lt) || text.startsWith('<!doctype', lt)) {
      const e = text.indexOf('>', lt);
      if (e < 0) throw new SvgError('Unterminated DOCTYPE.');
      const decl = text.slice(lt, e);
      if (decl.includes('[')) throw new SvgError('SVG files that define their own entities (a DOCTYPE with an internal subset) are not supported, for security. Re-save the file without them.');
      i = e + 1;
    } else if (text.startsWith('<!', lt)) {
      throw new SvgError('Unsupported XML declaration in the SVG.');
    } else if (text[lt + 1] === '/') {
      const e = text.indexOf('>', lt);
      if (e < 0) throw new SvgError('Unterminated closing tag.');
      const name = text.slice(lt + 2, e).trim();
      const open = stack.pop();
      if (!open || open === root || open.name !== name) throw new SvgError(`Malformed SVG: </${name}> does not match the open element.`);
      i = e + 1;
    } else {
      // Start tag.
      let j = lt + 1;
      const nameStart = j;
      while (j < n && !/[\s/>]/.test(text[j]!)) j++;
      const name = text.slice(nameStart, j);
      if (!name) throw new SvgError('Malformed SVG tag.');
      const node: XNode = { name, attrs: new Map(), children: [], text: '' };
      for (;;) {
        while (j < n && /\s/.test(text[j]!)) j++;
        if (j >= n) throw new SvgError('Unterminated tag.');
        if (text[j] === '>' || (text[j] === '/' && text[j + 1] === '>')) break;
        const an = j;
        while (j < n && !/[\s=/>]/.test(text[j]!)) j++;
        const attr = text.slice(an, j);
        while (j < n && /\s/.test(text[j]!)) j++;
        if (text[j] !== '=') throw new SvgError(`Malformed attribute "${attr}".`);
        j++;
        while (j < n && /\s/.test(text[j]!)) j++;
        const q = text[j];
        if (q !== '"' && q !== "'") throw new SvgError(`Unquoted attribute "${attr}".`);
        const end = text.indexOf(q, j + 1);
        if (end < 0) throw new SvgError('Unterminated attribute value.');
        node.attrs.set(attr, decodeEntities(text.slice(j + 1, end)));
        j = end + 1;
      }
      if (++count > limits.maxSvgElements) throw new SvgError(`The SVG has more than ${limits.maxSvgElements.toLocaleString('en')} elements.`);
      top.children.push(node);
      if (text[j] === '/') {
        i = j + 2;
      } else {
        stack.push(node);
        if (stack.length > 256) throw new SvgError('The SVG is nested too deeply.');
        i = j + 1;
      }
    }
  }
  if (stack.length !== 1) throw new SvgError(`Malformed SVG: <${stack[stack.length - 1]!.name}> is never closed.`);
  return root;
}

// ---------------------------------------------------------------- CSS and styles

type Decls = Map<string, string>;

function parseDecls(s: string): Decls {
  const out: Decls = new Map();
  for (const part of s.split(';')) {
    const k = part.indexOf(':');
    if (k < 0) continue;
    const prop = part.slice(0, k).trim().toLowerCase();
    const val = part.slice(k + 1).replace(/!important/i, '').trim();
    if (prop && val) out.set(prop, val);
  }
  return out;
}

interface CssRule {
  tag?: string;
  cls?: string;
  id?: string;
  specificity: number;
  order: number;
  decls: Decls;
}

function parseCss(css: string, issues: Issue[]): CssRule[] {
  const rules: CssRule[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const re = /([^{}]+)\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  let order = 0;
  let unsupported = false;
  while ((m = re.exec(text))) {
    const decls = parseDecls(m[2]!);
    for (const sel of m[1]!.split(',')) {
      const s = sel.trim();
      if (!s || s.startsWith('@')) continue;
      // Compound selectors only: tag, .class, #id and combinations such as path.st0.
      const sm = /^([a-zA-Z][\w-]*)?((?:[.#][\w-]+)*)$/.exec(s);
      const parts = sm?.[2]?.match(/[.#][\w-]+/g) ?? [];
      const clsParts = parts.filter((p) => p[0] === '.');
      const idParts = parts.filter((p) => p[0] === '#');
      if (!sm || (!sm[1] && parts.length === 0) || clsParts.length > 1 || idParts.length > 1) {
        unsupported = true;
        continue;
      }
      const tag = sm[1];
      const cls = clsParts[0]?.slice(1);
      const id = idParts[0]?.slice(1);
      rules.push({ ...(tag ? { tag } : {}), ...(cls ? { cls } : {}), ...(id ? { id } : {}), specificity: (id ? 100 : 0) + (cls ? 10 : 0) + (tag ? 1 : 0), order: order++, decls });
    }
  }
  if (unsupported) issues.push({ severity: 'warning', code: 'svg-css', message: 'Some CSS selectors in the SVG are too complex and were ignored; colours may differ from the original.' });
  return rules.sort((a, b) => a.specificity - b.specificity || a.order - b.order);
}

const INHERITED = ['fill', 'fill-rule', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'visibility', 'color', 'clip-rule'] as const;
const STYLE_PROPS = new Set<string>([...INHERITED, 'opacity', 'display']);

interface Style {
  fill: string;
  'fill-rule': string;
  'fill-opacity': string;
  stroke: string;
  'stroke-width': string;
  'stroke-opacity': string;
  'stroke-linecap': string;
  'stroke-linejoin': string;
  'stroke-miterlimit': string;
  visibility: string;
  color: string;
  'clip-rule': string;
  /** Product of opacity down the tree. */
  opacity: number;
}

const ROOT_STYLE: Style = {
  fill: 'black',
  'fill-rule': 'nonzero',
  'fill-opacity': '1',
  stroke: 'none',
  'stroke-width': '1',
  'stroke-opacity': '1',
  'stroke-linecap': 'butt',
  'stroke-linejoin': 'miter',
  'stroke-miterlimit': '4',
  visibility: 'visible',
  color: 'black',
  'clip-rule': 'nonzero',
  opacity: 1,
};

// ---------------------------------------------------------------- colours

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255], yellow: [255, 255, 0],
  gray: [128, 128, 128], grey: [128, 128, 128], silver: [192, 192, 192], maroon: [128, 0, 0], navy: [0, 0, 128], purple: [128, 0, 128],
  teal: [0, 128, 128], olive: [128, 128, 0], lime: [0, 255, 0], aqua: [0, 255, 255], cyan: [0, 255, 255], fuchsia: [255, 0, 255],
  magenta: [255, 0, 255], orange: [255, 165, 0], brown: [165, 42, 42], pink: [255, 192, 203], gold: [255, 215, 0], beige: [245, 245, 220],
  ivory: [255, 255, 240], whitesmoke: [245, 245, 245], snow: [255, 250, 250], linen: [250, 240, 230], darkgray: [169, 169, 169],
  darkgrey: [169, 169, 169], lightgray: [211, 211, 211], lightgrey: [211, 211, 211], dimgray: [105, 105, 105], dimgrey: [105, 105, 105],
  darkred: [139, 0, 0], darkblue: [0, 0, 139], darkgreen: [0, 100, 0], tan: [210, 180, 140], chocolate: [210, 105, 30],
  saddlebrown: [139, 69, 19], sienna: [160, 82, 45], wheat: [245, 222, 179], khaki: [240, 230, 140], salmon: [250, 128, 114],
  coral: [255, 127, 80], tomato: [255, 99, 71], crimson: [220, 20, 60], indigo: [75, 0, 130], violet: [238, 130, 238],
  skyblue: [135, 206, 235], lightblue: [173, 216, 230], lightyellow: [255, 255, 224], lightpink: [255, 182, 193], hotpink: [255, 105, 180],
};

type Paint = { kind: 'none' } | { kind: 'color'; rgb: [number, number, number]; alpha: number } | { kind: 'url' };

function parsePaint(v: string, color: string, issues: Set<string>): Paint {
  const s = v.trim().toLowerCase();
  if (s === 'none' || s === 'transparent') return { kind: 'none' };
  if (s.startsWith('url(')) {
    issues.add('gradient');
    // A fallback colour after the url is used when present.
    const rest = s.slice(s.indexOf(')') + 1).trim();
    return rest ? parsePaint(rest, color, issues) : { kind: 'url' };
  }
  if (s === 'currentcolor') return parsePaint(color, 'black', issues);
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    const h = m[1]!;
    const x = (k: string) => parseInt(k, 16);
    if (h.length === 3 || h.length === 4) return { kind: 'color', rgb: [x(h[0]! + h[0]!), x(h[1]! + h[1]!), x(h[2]! + h[2]!)], alpha: h.length === 4 ? x(h[3]! + h[3]!) / 255 : 1 };
    if (h.length === 6 || h.length === 8) return { kind: 'color', rgb: [x(h.slice(0, 2)), x(h.slice(2, 4)), x(h.slice(4, 6))], alpha: h.length === 8 ? x(h.slice(6, 8)) / 255 : 1 };
  }
  m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (m) {
    const p = m[1]!.split(/[\s,/]+/).filter(Boolean);
    const ch = (t: string) => (t.endsWith('%') ? (parseFloat(t) / 100) * 255 : parseFloat(t));
    const a = p[3] === undefined ? 1 : p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
    if (p.length >= 3) return { kind: 'color', rgb: [ch(p[0]!), ch(p[1]!), ch(p[2]!)], alpha: Number.isFinite(a) ? a : 1 };
  }
  m = /^hsla?\(([^)]*)\)$/.exec(s);
  if (m) {
    const p = m[1]!.split(/[\s,/]+/).filter(Boolean);
    const hh = (((parseFloat(p[0]!) % 360) + 360) % 360) / 360, ss = parseFloat(p[1]!) / 100, ll = parseFloat(p[2]!) / 100;
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss, pp = 2 * ll - q;
    const f = (t: number) => {
      t = (t + 1) % 1;
      return 255 * (t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp);
    };
    return { kind: 'color', rgb: [f(hh + 1 / 3), f(hh), f(hh - 1 / 3)], alpha: p[3] ? parseFloat(p[3]) : 1 };
  }
  const named = NAMED[s];
  if (named) return { kind: 'color', rgb: named, alpha: 1 };
  issues.add('colour');
  return { kind: 'color', rgb: [0, 0, 0], alpha: 1 };
}

// ---------------------------------------------------------------- geometry helpers

type M = [number, number, number, number, number, number];
const I: M = [1, 0, 0, 1, 0, 0];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: M, x: number, y: number): Vec2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** Largest stretch factor of the linear part. */
function maxScale(m: M): number {
  const a = m[0] * m[0] + m[1] * m[1], b = m[0] * m[2] + m[1] * m[3], c = m[2] * m[2] + m[3] * m[3];
  return Math.sqrt((a + c) / 2 + Math.sqrt(((a - c) / 2) ** 2 + b * b));
}
function minScale(m: M): number {
  const a = m[0] * m[0] + m[1] * m[1], b = m[0] * m[2] + m[1] * m[3], c = m[2] * m[2] + m[3] * m[3];
  return Math.sqrt(Math.max(0, (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b)));
}

const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

function numbers(s: string): number[] {
  const out: number[] = [];
  const re = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(parseFloat(m[0]));
  return out;
}

function parseTransform(s: string): M {
  let m: M = I;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let r: RegExpExecArray | null;
  let matched = 0;
  while ((r = re.exec(s))) {
    matched += r[0].length;
    const a = numbers(r[2]!);
    let t: M = I;
    switch (r[1]) {
      case 'matrix':
        if (a.length === 6) t = a as M;
        break;
      case 'translate':
        t = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
        break;
      case 'scale':
        t = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
        break;
      case 'rotate': {
        const ang = ((a[0] ?? 0) * Math.PI) / 180, c = Math.cos(ang), sn = Math.sin(ang);
        const rot: M = [c, sn, -sn, c, 0, 0];
        t = a.length >= 3 ? mul(mul([1, 0, 0, 1, a[1]!, a[2]!], rot), [1, 0, 0, 1, -a[1]!, -a[2]!]) : rot;
        break;
      }
      case 'skewX':
        t = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
        break;
      case 'skewY':
        t = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
        break;
    }
    m = mul(m, t);
  }
  void matched;
  return m;
}

const PX_PER_MM = 96 / 25.4;

/** A length in user units (absolute units converted at 96 px per inch). Percentages use `ref`. */
function length(v: string | undefined, ref = 0, fallback = 0): number {
  if (v === undefined) return fallback;
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(px|mm|cm|in|pt|pc|em|ex|%)?\s*$/.exec(v);
  if (!m) return fallback;
  const x = parseFloat(m[1]!);
  switch (m[2]) {
    case 'mm':
      return x * PX_PER_MM;
    case 'cm':
      return x * 10 * PX_PER_MM;
    case 'in':
      return x * 96;
    case 'pt':
      return (x * 96) / 72;
    case 'pc':
      return x * 16;
    case 'em':
      return x * 16;
    case 'ex':
      return x * 8;
    case '%':
      return (x / 100) * ref;
    default:
      return x;
  }
}

interface SubPath {
  pts: Vec2[];
  /** True at i when the piece that ends at point i was drawn straight (absent for curves). */
  straight: boolean[];
  closed: boolean;
}

class Flattener {
  points = 0;
  constructor(private tol: number, private maxPoints: number) {}

  private count(k: number) {
    this.points += k;
    if (this.points > this.maxPoints) throw new SvgError(`The SVG has more than ${this.maxPoints.toLocaleString('en')} points after curves are flattened.`);
  }

  cubic(out: Vec2[], p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2) {
    const mx = Math.max(Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]), Math.hypot(p1[0] - 2 * p2[0] + p3[0], p1[1] - 2 * p2[1] + p3[1]));
    const n = Math.min(4096, Math.max(1, Math.ceil(Math.sqrt((3 * mx) / (4 * this.tol)))));
    this.count(n);
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
      out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
    }
  }

  quad(out: Vec2[], p0: Vec2, p1: Vec2, p2: Vec2) {
    const mx = Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]);
    const n = Math.min(4096, Math.max(1, Math.ceil(Math.sqrt(mx / (4 * this.tol)))));
    this.count(n);
    for (let k = 1; k <= n; k++) {
      const t = k / n, u = 1 - t;
      out.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]);
    }
  }

  /** Elliptical arc in local (untransformed) coordinates, endpoint parameterisation (SVG F.6). Pushes transformed points. */
  arc(out: Vec2[], m: M, x1: number, y1: number, rx: number, ry: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number) {
    if (x1 === x2 && y1 === y2) return;
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx === 0 || ry === 0) {
      this.count(1);
      out.push(apply(m, x2, y2));
      return;
    }
    const phi = (phiDeg * Math.PI) / 180, cp = Math.cos(phi), sp = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) {
      rx *= Math.sqrt(lam);
      ry *= Math.sqrt(lam);
    }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    let co = Math.sqrt(Math.max(0, num / den));
    if (large === sweep) co = -co;
    const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
    const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => {
      const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      return a;
    };
    const th1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dth = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && dth > 0) dth -= 2 * Math.PI;
    else if (sweep && dth < 0) dth += 2 * Math.PI;
    const r = Math.max(rx, ry) * maxScale(m);
    const step = r > this.tol ? 2 * Math.acos(Math.max(-1, 1 - this.tol / r)) : Math.PI / 2;
    const n = Math.min(4096, Math.max(1, Math.ceil(Math.abs(dth) / step)));
    this.count(n);
    for (let k = 1; k <= n; k++) {
      const t = th1 + (dth * k) / n;
      const ex = rx * Math.cos(t), ey = ry * Math.sin(t);
      const px = k === n ? x2 : cp * ex - sp * ey + cx;
      const py = k === n ? y2 : sp * ex + cp * ey + cy;
      out.push(apply(m, px, py));
    }
  }
}

function parsePathData(d: string, m: M, f: Flattener, bad: () => void): SubPath[] {
  const subs: SubPath[] = [];
  let cur: SubPath | null = null;
  let i = 0;
  const n = d.length;
  let x = 0, y = 0, sx = 0, sy = 0;
  let lcx = 0, lcy = 0; // last control point (local coords) for S/T
  let lastCmd = '';
  const ws = () => {
    while (i < n && /[\s,]/.test(d[i]!)) i++;
  };
  const num = (): number | null => {
    ws();
    NUM.lastIndex = i;
    const r = NUM.exec(d);
    if (!r) return null;
    i = NUM.lastIndex;
    return parseFloat(r[0]);
  };
  const flag = (): boolean | null => {
    ws();
    const c = d[i];
    if (c === '0' || c === '1') {
      i++;
      return c === '1';
    }
    return null;
  };
  const start = (px: number, py: number) => {
    cur = { pts: [apply(m, px, py)], closed: false, straight: [true] };
    subs.push(cur);
    f.points++;
  };
  const line = (px: number, py: number) => {
    if (!cur) start(x, y);
    cur!.straight[cur!.pts.length] = true;
    cur!.pts.push(apply(m, px, py));
    f.points++;
  };
  let cmd = '';
  for (;;) {
    ws();
    if (i >= n) break;
    const c = d[i]!;
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(c)) {
      cmd = c;
      i++;
    } else if (!cmd || cmd === 'Z' || cmd === 'z') {
      bad();
      break;
    } else if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    const need = (k: number): number[] | null => {
      const a: number[] = [];
      for (let q = 0; q < k; q++) {
        const v = num();
        if (v === null) return null;
        a.push(v);
      }
      return a;
    };
    switch (cmd.toUpperCase()) {
      case 'M': {
        const a = need(2);
        if (!a) return (bad(), subs);
        x = ox + a[0]!;
        y = oy + a[1]!;
        sx = x;
        sy = y;
        start(x, y);
        lcx = x;
        lcy = y;
        break;
      }
      case 'L': {
        const a = need(2);
        if (!a) return (bad(), subs);
        x = ox + a[0]!;
        y = oy + a[1]!;
        line(x, y);
        break;
      }
      case 'H': {
        const a = need(1);
        if (!a) return (bad(), subs);
        x = ox + a[0]!;
        line(x, y);
        break;
      }
      case 'V': {
        const a = need(1);
        if (!a) return (bad(), subs);
        y = oy + a[0]!;
        line(x, y);
        break;
      }
      case 'C':
      case 'S': {
        let c1x: number, c1y: number;
        let a: number[] | null;
        if (cmd.toUpperCase() === 'C') {
          a = need(6);
          if (!a) return (bad(), subs);
          c1x = ox + a[0]!;
          c1y = oy + a[1]!;
          a = a.slice(2);
        } else {
          a = need(4);
          if (!a) return (bad(), subs);
          const smooth = /[CcSs]/.test(lastCmd);
          c1x = smooth ? 2 * x - lcx : x;
          c1y = smooth ? 2 * y - lcy : y;
        }
        const c2x = ox + a[0]!, c2y = oy + a[1]!, ex = ox + a[2]!, ey = oy + a[3]!;
        if (!cur) start(x, y);
        f.cubic(cur!.pts, apply(m, x, y), apply(m, c1x, c1y), apply(m, c2x, c2y), apply(m, ex, ey));
        lcx = c2x;
        lcy = c2y;
        x = ex;
        y = ey;
        break;
      }
      case 'Q':
      case 'T': {
        let qx: number, qy: number, ex: number, ey: number;
        if (cmd.toUpperCase() === 'Q') {
          const a = need(4);
          if (!a) return (bad(), subs);
          qx = ox + a[0]!;
          qy = oy + a[1]!;
          ex = ox + a[2]!;
          ey = oy + a[3]!;
        } else {
          const a = need(2);
          if (!a) return (bad(), subs);
          const smooth = /[QqTt]/.test(lastCmd);
          qx = smooth ? 2 * x - lcx : x;
          qy = smooth ? 2 * y - lcy : y;
          ex = ox + a[0]!;
          ey = oy + a[1]!;
        }
        if (!cur) start(x, y);
        f.quad(cur!.pts, apply(m, x, y), apply(m, qx, qy), apply(m, ex, ey));
        lcx = qx;
        lcy = qy;
        x = ex;
        y = ey;
        break;
      }
      case 'A': {
        const rx = num(), ry = num(), rot = num(), la = flag(), sw = flag(), ex = num(), ey = num();
        if (rx === null || ry === null || rot === null || la === null || sw === null || ex === null || ey === null) return (bad(), subs);
        if (!cur) start(x, y);
        f.arc(cur!.pts, m, x, y, rx, ry, rot, la, sw, ox + ex, oy + ey);
        x = ox + ex;
        y = oy + ey;
        break;
      }
      case 'Z': {
        if (cur) (cur as SubPath).closed = true;
        x = sx;
        y = sy;
        cur = null;
        break;
      }
    }
    if (cmd.toUpperCase() !== 'C' && cmd.toUpperCase() !== 'S' && cmd.toUpperCase() !== 'Q' && cmd.toUpperCase() !== 'T') {
      lcx = x;
      lcy = y;
    }
    lastCmd = cmd;
  }
  return subs;
}

// ---------------------------------------------------------------- rendering

export interface SvgOptions {
  /** Flattening tolerance in millimetres at the final size. */
  flatteningMm: number;
  /** Expected final longest side (mm), so flattening is fine enough after scaling; null = native size. */
  targetLongestMm: number | null;
  /** Luminance 0..255 below which a fill or stroke is ink; null = 128. */
  threshold: number | null;
  invert: boolean;
  /** Remove a full-page rectangle painted first (a background). */
  removeBackground: boolean;
  /** Fair the paths drawn as many short straight pieces (contours/fair.ts), as at the final size; null = keep them. */
  fair?: FairOptions | null;
  limits: SvgLimits;
}

export interface SvgResult {
  /** Dark artwork after painting order (ink), in mm at the SVG's own size, y up. */
  detail: Region[];
  /** Everything painted (the footprint), outer boundaries only, in mm, y up. */
  silhouette: Region[];
  /** Millimetres per SVG user unit at the document's own size. */
  mmPerUnit: number;
  /** True when the document gave an absolute physical size. */
  physicalSize: boolean;
  /** A path of many short straight pieces was made a fair curve. */
  faired: boolean;
  issues: Issue[];
}

interface PaintOp {
  regions: Region[];
  ink: boolean;
}

export function importSvg(text: string, o: SvgOptions): SvgResult {
  const issues: Issue[] = [];
  const flags = new Set<string>();
  const doc = parseXml(text, o.limits);
  const svg = doc.children.find((c) => localName(c.name) === 'svg');
  if (!svg) throw new SvgError('This file is not an SVG: there is no <svg> root element.');

  // Root size and viewBox → millimetres per user unit.
  const vb = numbers(svg.attrs.get('viewBox') ?? '');
  const hasVb = vb.length === 4 && vb[2]! > 0 && vb[3]! > 0;
  const wAttr = svg.attrs.get('width'), hAttr = svg.attrs.get('height');
  const absolute = (v?: string) => v !== undefined && /\d\s*(mm|cm|in|pt|pc|px)?\s*$/.test(v) && !v.trim().endsWith('%');
  let rootM: M = I;
  let physical: boolean;
  let vbW = hasVb ? vb[2]! : length(wAttr, 0, 300);
  let vbH = hasVb ? vb[3]! : length(hAttr, 0, 150);
  if (hasVb) {
    const W = absolute(wAttr) ? length(wAttr) : absolute(hAttr) ? (length(hAttr) * vb[2]!) / vb[3]! : vb[2]!;
    const H = absolute(hAttr) ? length(hAttr) : absolute(wAttr) ? (length(wAttr) * vb[3]!) / vb[2]! : vb[3]!;
    physical = absolute(wAttr) || absolute(hAttr);
    const s = Math.min(W / vb[2]!, H / vb[3]!);
    rootM = [s, 0, 0, s, -vb[0]! * s, -vb[1]! * s];
  } else {
    physical = absolute(wAttr) || absolute(hAttr);
    vbW = length(wAttr, 0, vbW);
    vbH = length(hAttr, 0, vbH);
  }
  // Work in millimetres from here on (y still down), so boolean rounding (1e-4) is in millimetres.
  rootM = mul([1 / PX_PER_MM, 0, 0, 1 / PX_PER_MM, 0, 0], rootM);
  const mmPerUnit = maxScale(rootM);
  const extentMm = Math.max(vbW, vbH) * mmPerUnit;
  const scaleUp = o.targetLongestMm && extentMm > 0 ? Math.max(1, o.targetLongestMm / extentMm) : 1;
  // Flattening tolerance at the final size.
  const flat = new Flattener(o.flatteningMm / scaleUp, o.limits.maxPoints);

  // Index ids for <use>.
  const ids = new Map<string, XNode>();
  const index = (n: XNode) => {
    const id = n.attrs.get('id');
    if (id && !ids.has(id)) ids.set(id, n);
    n.children.forEach(index);
  };
  index(svg);

  // CSS from every <style> element.
  const css: CssRule[] = [];
  const collectStyle = (n: XNode) => {
    if (localName(n.name) === 'style') css.push(...parseCss(n.text, issues));
    n.children.forEach(collectStyle);
  };
  collectStyle(svg);
  css.sort((a, b) => a.specificity - b.specificity || a.order - b.order);

  const ops: PaintOp[] = [];
  let instantiated = 0;
  const threshold = o.threshold ?? 128;

  const computeStyle = (n: XNode, parent: Style): { style: Style; hidden: boolean } => {
    const decl: Decls = new Map();
    for (const [k, v] of n.attrs) if (STYLE_PROPS.has(k)) decl.set(k, v);
    const tag = localName(n.name);
    const classes = (n.attrs.get('class') ?? '').split(/\s+/).filter(Boolean);
    const id = n.attrs.get('id');
    for (const r of css) {
      if (r.tag && r.tag !== tag) continue;
      if (r.cls && !classes.includes(r.cls)) continue;
      if (r.id && r.id !== id) continue;
      for (const [k, v] of r.decls) if (STYLE_PROPS.has(k)) decl.set(k, v);
    }
    const inline = n.attrs.get('style');
    if (inline) for (const [k, v] of parseDecls(inline)) if (STYLE_PROPS.has(k)) decl.set(k, v);
    const style: Style = { ...parent };
    for (const k of INHERITED) {
      const v = decl.get(k);
      if (v !== undefined && v !== 'inherit') (style as unknown as Record<string, string>)[k] = v;
    }
    const op = decl.get('opacity');
    if (op !== undefined) style.opacity = parent.opacity * clamp01(parseFloat(op));
    const hidden = decl.get('display') === 'none';
    return { style, hidden };
  };

  const paintAlpha = (p: Paint, op: string, style: Style) => (p.kind === 'color' ? p.alpha : 1) * clamp01(parseFloat(op)) * style.opacity;

  const addOp = (regions: Region[], paint: Paint, alpha: number) => {
    if (regions.length === 0 || paint.kind === 'none' || alpha < 0.05) return;
    let L = 0;
    if (paint.kind === 'color') {
      const [r, g, b] = paint.rgb;
      L = (0.2126 * r + 0.7152 * g + 0.0722 * b) * alpha + 255 * (1 - alpha);
    }
    const dark = L < threshold;
    ops.push({ regions, ink: o.invert ? !dark : dark });
  };

  // The fair curve's lengths, at the document's own size.
  const toFinal = o.targetLongestMm && extentMm > 0 ? o.targetLongestMm / extentMm : 1;
  const fair = o.fair && { ...o.fair, grainMm: o.fair.grainMm / toFinal, toleranceMm: o.fair.toleranceMm / toFinal, waveMm: o.fair.waveMm / toFinal, ...(o.fair.raggedMm ? { raggedMm: o.fair.raggedMm / toFinal } : {}), sagMm: o.fair.sagMm / toFinal, pieceMm: o.fair.pieceMm / toFinal };
  let faired = false;

  const draw = (drawn: SubPath[], style: Style, m: M) => {
    if (style.visibility === 'hidden' || style.visibility === 'collapse') return;
    // Filled without a line around it, an open path is as good as closed.
    const filled = style.stroke.trim() === 'none';
    const subs = !fair ? drawn : drawn.map((s): SubPath => {
      const pts = fairPolygon(s.pts, Array.from(s.pts, (_, i) => s.straight[i] ?? false), s.closed || filled, fair);
      if (!pts) return s;
      faired = true;
      return { ...s, pts };
    });
    const fill = parsePaint(style.fill, style.color, flags);
    const fillAlpha = paintAlpha(fill, style['fill-opacity'], style);
    if (fill.kind !== 'none' && fillAlpha >= 0.05) {
      const rings = subs.filter((s) => s.pts.length >= 3).map((s) => s.pts as Ring);
      const rule = style['fill-rule'].trim() === 'evenodd' ? FillRule.EvenOdd : FillRule.NonZero;
      addOp(ringsToRegions(rings, rule), fill, fillAlpha);
    }
    const stroke = parsePaint(style.stroke, style.color, flags);
    const strokeAlpha = paintAlpha(stroke, style['stroke-opacity'], style);
    const sw = length(style['stroke-width'], 0, 1);
    if (stroke.kind !== 'none' && strokeAlpha >= 0.05 && sw > 0) {
      const s1 = maxScale(m), s0 = minScale(m);
      if (s1 > 0 && Math.abs(s1 - s0) / s1 > 0.01) flags.add('stroke-scale');
      const width = (sw * (s1 + s0)) / 2;
      const capV = style['stroke-linecap'].trim();
      const joinV = style['stroke-linejoin'].trim();
      const cap = capV === 'round' ? 'round' : capV === 'square' ? 'square' : 'butt';
      const join = joinV === 'round' ? 'round' : joinV === 'bevel' ? 'bevel' : 'miter';
      const lines = subs.filter((s) => s.pts.length >= 2);
      // A zero-length subpath with round or square caps still paints a dot.
      const regions = strokePolylines(
        lines.map((s) => s.pts),
        width,
        lines.map((s) => s.closed),
        cap,
        join,
        Math.max(1, parseFloat(style['stroke-miterlimit']) || 4),
      );
      addOp(regions, stroke, strokeAlpha);
    }
  };

  const walk = (n: XNode, parent: Style, m: M, depth: number, inUse: number) => {
    if (++instantiated > o.limits.maxSvgElements * 4) throw new SvgError('The SVG expands to too many elements (through <use>).');
    const tag = localName(n.name);
    if (n.name.includes(':') && !n.name.startsWith('svg:')) return; // editor metadata (inkscape:, sodipodi:)
    const { style, hidden } = computeStyle(n, parent);
    if (hidden) return;
    let mm = m;
    const tr = n.attrs.get('transform');
    if (tr) mm = mul(mm, parseTransform(tr));
    if (n.attrs.has('clip-path') || n.attrs.has('mask')) flags.add('clip');
    const a = (k: string, ref = 0) => length(n.attrs.get(k), ref, 0);
    switch (tag) {
      case 'svg': {
        if (depth > 0) {
          // Nested viewport: position, and viewBox scale (uniform).
          let t: M = [1, 0, 0, 1, a('x'), a('y')];
          const v = numbers(n.attrs.get('viewBox') ?? '');
          if (v.length === 4 && v[2]! > 0 && v[3]! > 0) {
            const W = n.attrs.has('width') ? a('width', vbW) : v[2]!;
            const H = n.attrs.has('height') ? a('height', vbH) : v[3]!;
            const s = Math.min(W / v[2]!, H / v[3]!);
            t = mul(t, [s, 0, 0, s, -v[0]! * s, -v[1]! * s]);
          }
          mm = mul(mm, t);
        }
        for (const c of n.children) walk(c, style, mm, depth + 1, inUse);
        return;
      }
      case 'g':
      case 'a':
      case 'switch':
        for (const c of n.children) walk(c, style, mm, depth + 1, inUse);
        return;
      case 'use': {
        const href = (n.attrs.get('href') ?? n.attrs.get('xlink:href') ?? '').trim();
        if (!href.startsWith('#') || inUse > 16) {
          if (inUse > 16) throw new SvgError('The SVG has <use> references nested too deeply (or a reference cycle).');
          return;
        }
        const target = ids.get(href.slice(1));
        if (!target) return;
        const t = mul(mm, [1, 0, 0, 1, a('x'), a('y')]);
        if (localName(target.name) === 'symbol') {
          if (target.attrs.has('viewBox')) flags.add('symbol-viewbox');
          for (const c of target.children) walk(c, computeStyle(target, style).style, t, depth + 1, inUse + 1);
        } else walk(target, style, t, depth + 1, inUse + 1);
        return;
      }
      case 'path': {
        const subs = parsePathData(n.attrs.get('d') ?? '', mm, flat, () => flags.add('path'));
        draw(subs, style, mm);
        return;
      }
      case 'rect': {
        const x = a('x', vbW), y = a('y', vbH), w = a('width', vbW), h = a('height', vbH);
        if (!(w > 0 && h > 0)) return;
        let rx = n.attrs.has('rx') ? a('rx', vbW) : undefined;
        let ry = n.attrs.has('ry') ? a('ry', vbH) : undefined;
        rx = Math.min(Math.max(0, rx ?? ry ?? 0), w / 2);
        ry = Math.min(Math.max(0, ry ?? rx), h / 2);
        let d: string;
        if (rx > 0 && ry > 0) {
          d = `M${x + rx},${y}H${x + w - rx}A${rx},${ry} 0 0 1 ${x + w},${y + ry}V${y + h - ry}A${rx},${ry} 0 0 1 ${x + w - rx},${y + h}H${x + rx}A${rx},${ry} 0 0 1 ${x},${y + h - ry}V${y + ry}A${rx},${ry} 0 0 1 ${x + rx},${y}Z`;
        } else d = `M${x},${y}H${x + w}V${y + h}H${x}Z`;
        draw(parsePathData(d, mm, flat, () => flags.add('path')), style, mm);
        return;
      }
      case 'circle':
      case 'ellipse': {
        const cx = a('cx', vbW), cy = a('cy', vbH);
        let rx: number, ry: number;
        if (tag === 'circle') rx = ry = a('r', Math.hypot(vbW, vbH) / Math.SQRT2);
        else {
          rx = n.attrs.has('rx') ? a('rx', vbW) : a('ry', vbH);
          ry = n.attrs.has('ry') ? a('ry', vbH) : rx;
        }
        if (!(rx > 0 && ry > 0)) return;
        const d = `M${cx + rx},${cy}A${rx},${ry} 0 1 1 ${cx - rx},${cy}A${rx},${ry} 0 1 1 ${cx + rx},${cy}Z`;
        draw(parsePathData(d, mm, flat, () => flags.add('path')), style, mm);
        return;
      }
      case 'line': {
        const d = `M${a('x1', vbW)},${a('y1', vbH)}L${a('x2', vbW)},${a('y2', vbH)}`;
        draw(parsePathData(d, mm, flat, () => flags.add('path')), { ...style, fill: 'none' }, mm);
        return;
      }
      case 'polyline':
      case 'polygon': {
        const p = numbers(n.attrs.get('points') ?? '');
        if (p.length < 4) return;
        let d = `M${p[0]},${p[1]}`;
        for (let k = 2; k + 1 < p.length; k += 2) d += `L${p[k]},${p[k + 1]}`;
        if (tag === 'polygon') d += 'Z';
        draw(parsePathData(d, mm, flat, () => flags.add('path')), style, mm);
        return;
      }
      case 'text':
        flags.add('text');
        return;
      case 'image':
        flags.add('image');
        return;
      case 'defs':
      case 'symbol':
      case 'style':
      case 'title':
      case 'desc':
      case 'metadata':
      case 'clipPath':
      case 'mask':
      case 'linearGradient':
      case 'radialGradient':
      case 'pattern':
      case 'filter':
      case 'marker':
        return;
      default:
        flags.add('element');
        return;
    }
  };
  walk(svg, ROOT_STYLE, rootM, 0, 0);

  // Background: a first painted shape covering (almost) the whole page.
  if (o.removeBackground && ops.length > 1) {
    const page = vbW * vbH * mmPerUnit * mmPerUnit;
    const first = ops[0]!;
    const b = regionBounds(first.regions);
    if (b && totalArea(first.regions) >= 0.97 * page) {
      ops.shift();
      issues.push({ severity: 'info', code: 'svg-background', message: 'A full-page background shape was removed.' });
    }
  }

  // Compose ink in painting order; batch consecutive ink shapes into one union.
  let ink: Region[] = [];
  let pending: Region[] = [];
  const flush = () => {
    if (pending.length) {
      ink = union(ink, pending);
      pending = [];
    }
  };
  for (const op of ops) {
    if (op.ink) pending.push(...op.regions);
    else {
      flush();
      if (ink.length) ink = difference(ink, op.regions);
    }
  }
  flush();
  const all = ops.flatMap((op) => op.regions);
  const footprint = union(all, []);
  const silhouette = union(footprint.map((g) => ({ outer: g.outer, holes: [] })), []);

  if (flags.has('text')) issues.push({ severity: 'warning', code: 'svg-text', message: 'Text in the SVG was ignored. Convert text to outlines (paths) in your drawing program first.' });
  if (flags.has('image')) issues.push({ severity: 'warning', code: 'svg-image', message: 'An embedded bitmap image in the SVG was ignored. Import the bitmap as a PNG instead.' });
  if (flags.has('clip')) issues.push({ severity: 'warning', code: 'svg-clip', message: 'Clipping paths and masks are not applied; clipped parts of the drawing are included in full.' });
  if (flags.has('gradient')) issues.push({ severity: 'info', code: 'svg-gradient', message: 'Gradient and pattern fills are treated as solid colour.' });
  if (flags.has('colour')) issues.push({ severity: 'info', code: 'svg-colour', message: 'Some colours were not recognised and are treated as black.' });
  if (flags.has('path')) issues.push({ severity: 'warning', code: 'svg-path', message: 'Some path data in the SVG is malformed; drawing stopped at the first error in those paths.' });
  if (flags.has('stroke-scale')) issues.push({ severity: 'info', code: 'svg-stroke-scale', message: 'Some strokes are stretched unevenly by a transform; their average width is used.' });
  if (flags.has('symbol-viewbox')) issues.push({ severity: 'info', code: 'svg-symbol', message: 'A <symbol> viewBox was not applied.' });
  if (flags.has('element')) issues.push({ severity: 'info', code: 'svg-element', message: 'Some SVG elements are not supported and were skipped.' });
  if (ops.length === 0 || totalArea(silhouette) === 0) issues.push({ severity: 'error', code: 'empty', message: 'The SVG contains no filled or stroked shapes.' });
  if (!physical) issues.push({ severity: 'info', code: 'svg-no-size', message: 'The SVG has no physical size; 96 user units per inch is assumed.' });

  // y down → y up; the flip reverses orientation, so rings are re-oriented.
  const toMm = (p: Vec2): Vec2 => [p[0], -p[1]];
  return { detail: mapRegions(ink, toMm, true), silhouette: mapRegions(silhouette, toMm, true), mmPerUnit, physicalSize: physical, faired, issues };
}

const clamp01 = (x: number) => (Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : 1);
function localName(name: string): string {
  return name.startsWith('svg:') ? name.slice(4) : name;
}
