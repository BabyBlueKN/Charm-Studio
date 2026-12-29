/** Which spool comes nearest to a colour. Compared as the eye sees colours; a spool on a screen is never quite the real one. */
import type { FilamentProduct } from './types';

/** One colour of one filament that is sold. */
export interface Spool { productId: string; vendor: string; product: string; type: string; finish: string; colour: string; code: string; hex: string }
export interface SpoolMatch { spool: Spool; /** 0: the same; about 2 can just be seen side by side; above 10 it is another colour. */ distance: number }

type Lab = readonly [number, number, number];
function labOf(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047), y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b), z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000, the usual measure of how different two colours look. */
export function labDistance([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  const rad = Math.PI / 180, mean7 = ((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2) ** 7, g = 0.5 * (1 - Math.sqrt(mean7 / (mean7 + 25 ** 7)));
  const p1 = (1 + g) * a1, p2 = (1 + g) * a2, c1 = Math.hypot(p1, b1), c2 = Math.hypot(p2, b2), hue = (a: number, b: number): number => (a || b ? (Math.atan2(b, a) / rad + 360) % 360 : 0), h1 = hue(p1, b1), h2 = hue(p2, b2);
  const turn = !c1 || !c2 ? 0 : Math.abs(h2 - h1) <= 180 ? h2 - h1 : h2 - h1 + (h2 > h1 ? -360 : 360), dL = l2 - l1, dC = c2 - c1, dH = 2 * Math.sqrt(c1 * c2) * Math.sin((turn / 2) * rad);
  const L = (l1 + l2) / 2, C = (c1 + c2) / 2, H = !c1 || !c2 ? h1 + h2 : Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
  const T = 1 - 0.17 * Math.cos((H - 30) * rad) + 0.24 * Math.cos(2 * H * rad) + 0.32 * Math.cos((3 * H + 6) * rad) - 0.2 * Math.cos((4 * H - 63) * rad);
  const sL = 1 + (0.015 * (L - 50) ** 2) / Math.sqrt(20 + (L - 50) ** 2), sC = 1 + 0.045 * C, sH = 1 + 0.015 * C * T, c7 = C ** 7, rT = -Math.sin(60 * Math.exp(-(((H - 275) / 25) ** 2)) * rad) * 2 * Math.sqrt(c7 / (c7 + 25 ** 7));
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH));
}
export const colourDistance = (a: string, b: string): number => labDistance(labOf(a), labOf(b));

/** How much colour there is in it: 0 for black, grey and white, above 8 it is no longer called grey. */
export const chromaOf = (hex: string): number => { const [, a, b] = labOf(hex); return Math.hypot(a, b); };

/** How far another colour lies from one on the circle of hues, in degrees of Oklab, whose hues are truer than those of CIELAB: there a blue is as near to violet as to blue. 0 for one that is grey or pale itself, such as skin; a grey beside a strong colour counts as a quarter of the circle. */
export function hueTurn(a: string, b: string): number {
  const hue = (hex: string): number => {
    const [r, g, v] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * v), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * v), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * v);
    return (Math.atan2(0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) * 180) / Math.PI;
  };
  if (chromaOf(a) < 30) return 0;
  if (chromaOf(b) < 8) return 90;
  const d = Math.abs(hue(a) - hue(b));
  return Math.min(d, 360 - d);
}

const spoolOf = (p: FilamentProduct, c: FilamentProduct['colours'][number]): Spool => ({ productId: p.id, vendor: p.vendor, product: p.name, type: p.type, finish: p.finish, colour: c.name, code: c.code, hex: c.hex[0]!.slice(0, 7) });
/** All colours of these filaments that are one plain colour. Support material and see-through spools are left out. */
export const plainSpools = (products: readonly FilamentProduct[]): Spool[] =>
  products.flatMap((p) => (p.support || p.finish === 'Translucent' ? [] : p.colours.filter((c) => c.kind === 'single' && !c.translucent && /^#[0-9a-f]{6}/i.test(c.hex[0] ?? '')).map((c) => spoolOf(p, c))));
/** A spool by the names it was kept under, also one of several colours. */
export function findSpool(products: readonly FilamentProduct[], productId: string, colour: string): Spool | null {
  const p = products.find((f) => f.id === productId), c = p?.colours.find((x) => x.name === colour);
  return p && c?.hex[0] ? spoolOf(p, c) : null;
}

export function nearestSpools(hex: string, spools: readonly Spool[], most: number): SpoolMatch[] {
  return spools.map((spool) => ({ spool, distance: colourDistance(hex, spool.hex) })).sort((a, b) => a.distance - b.distance || a.spool.product.localeCompare(b.spool.product)).slice(0, most);
}

export type ColourTurn = 'darker' | 'lighter' | 'paler' | 'stronger' | 'redder' | 'more orange' | 'yellower' | 'greener' | 'bluer' | 'more purple' | 'pinker';
/** Round the circle of colours, in degrees of CIELAB. */
const HUES: readonly (readonly [number, ColourTurn])[] = [[5, 'pinker'], [32, 'redder'], [62, 'more orange'], [98, 'yellower'], [150, 'greener'], [270, 'bluer'], [318, 'more purple']];
/** In which way `other` looks different from `hex`: the largest share of the difference. */
export function colourTurn(hex: string, other: string): ColourTurn {
  const [l1, a1, b1] = labOf(hex), [l2, a2, b2] = labOf(other), c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2), C = (c1 + c2) / 2, da = a2 - a1, db = b2 - b1;
  // Weighed as CIEDE2000 does, without its small corrections.
  const light = Math.abs(l2 - l1) / (1 + (0.015 * ((l1 + l2) / 2 - 50) ** 2) / Math.sqrt(20 + ((l1 + l2) / 2 - 50) ** 2)), strong = Math.abs(c2 - c1) / (1 + 0.045 * C), hue = Math.sqrt(Math.max(0, da * da + db * db - (c2 - c1) ** 2)) / (1 + 0.015 * C);
  if (light >= strong && light >= hue) return l2 < l1 ? 'darker' : 'lighter';
  // Out of grey every step is towards a colour; between two colours only less or more of it.
  if (strong >= hue && Math.min(c1, c2) > 8) return c2 < c1 ? 'paler' : 'stronger';
  const angle = (a: number, b: number): number => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, h2 = angle(a2, b2), off = (h: number): number => { const d = Math.abs(h - h2); return Math.min(d, 360 - d); }, near = [...HUES].sort((x, y) => off(x[0]) - off(y[0]));
  if (c1 <= 8) return near[0]![1];
  // Towards the colour it is nearest to, as long as that lies the way it turned: a red that is nearer to orange is "more orange", not "greener".
  const h1 = angle(a1, b1), way = Math.sign(((h2 - h1 + 540) % 360) - 180) || 1, ahead = (h: number): number => (way * (h - h1) + 720) % 360;
  return near.filter(([h]) => ahead(h) > 0 && ahead(h) < 180).sort((x, y) => Number(ahead(x[0]) > ahead(h2) + 60) - Number(ahead(y[0]) > ahead(h2) + 60) || off(x[0]) - off(y[0]))[0]![1];
}
