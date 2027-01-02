/** What a saved design brings to the list of several files: each shape that prints is a part, with its name and its colors, as it stands there. The design itself is not opened. */
import { hasFixedPrintPart, solidZones, type Project, type SceneNode, type SolidZone } from '@charm-studio/document';
import { LIST_KEYS, printSetting, type OwnChanges, type OwnKey } from '@charm-studio/printopt';
import { isDrawn } from '../printing/exportQuality';
import { designSubject, ownOf } from '../printing/ownPrint';
import type { Shape } from '../state/read3mf';
import { colourOf } from '../state/sameShape';
import { plural } from '../state/wording';
import { changesOf, printedNodes } from './designChoices';

/** Which parts of it go along, and what is said about those that do not. */
export function designParts(p: Project): { nodes: SceneNode[]; left: string[] } {
  const seen = printedNodes(p), nodes = seen.filter((n) => !hasFixedPrintPart(p, n.id)), cookie = seen.length - nodes.length, hidden = p.rootIds.filter((id) => !p.nodes[id]!.visible && p.nodes[id]!.role === 'solid').length;
  return { nodes, left: [...(cookie ? [`${plural(cookie, 'cookie part')} left out. Open the design to print ${cookie === 1 ? 'it' : 'them'} with the tested settings.`] : []), ...(hidden ? [`${plural(hidden, 'hidden part')} left out.`] : [])] };
}
/** What was chosen on its page for the whole file: here that is one choice for all parts. Support is said by itself. */
export function staysOut({ all, parts }: OwnChanges): string[] {
  const keys = [...new Set([all, ...Object.values(parts)].flatMap((v) => Object.keys(v) as OwnKey[]))].filter((k) => !LIST_KEYS.includes(k) && !/support|cradle/.test(k));
  return keys.length ? [`Not brought along, as here it is one choice for all parts: ${keys.map((k) => (printSetting(k)?.label ?? k.replaceAll('_', ' ')).toLowerCase()).join(', ')}.`] : [];
}
const rgbOf = (hex: string): [number, number, number] => { const n = /^#[0-9a-f]{6}/i.test(hex) ? parseInt(hex.slice(1, 7), 16) : 0xffffff; return [n >> 16, (n >> 8) & 255, n & 255]; };
/** The color of every triangle: what is painted on it, else its filament. */
export function colorsOf(n: SceneNode, p: Project, triangles: number): Uint8Array {
  const own = rgbOf(colourOf(n, p)), paint = n.kind === 'mesh' && n.paint?.of.length === triangles ? n.paint : null, list = paint?.colours.map((c) => rgbOf(p.printing.filaments.find((f) => f.id === c.filamentId)?.hex ?? c.hex)), out = new Uint8Array(3 * triangles);
  for (let t = 0; t < triangles; t++) out.set((list && list[parseInt(paint!.of[t]!, 16)]) ?? own, 3 * t);
  return out;
}
/** `nodes`: whose shape each is. `own`: how they print, as it was chosen on the page of the design. `spools`: the filaments it was made for, by their color. `solid`: round its threads and inserts, where each stands. */
export async function shapesOfDesign(p: Project): Promise<{ shapes: Shape[]; solid: SolidZone[]; nodes: string[]; own: OwnChanges; spools: Record<string, { productId: string; colour: string }>; left: string[] }> {
  const { nodes, left: out } = designParts(p), own = changesOf(p, ownOf(designSubject(p))), held = nodes.filter((n) => (n.support ?? 'off') !== 'off').map((n) => n.name);
  // Support comes only where somebody asks for it here (owner, 2026-12-29).
  const left = [...out, ...(held.length ? [`Support was on for ${held.length > 2 ? `${held.length} parts` : held.join(' and ')}. Here it is off until you turn it on.`] : []), ...staysOut(own)];
  if (!nodes.length) throw new Error(left.join(' ') || 'There is no part to print in it.');
  // Only here: it starts the engine of the page.
  const { kernel } = await import('../state/app'), made = new Map((await kernel.exportMeshes(p, nodes.map((n) => n.id))).map((m) => [m.id, m]));
  return { left, solid: nodes.flatMap((n) => { const m = made.get(n.id); return m ? solidZones(p, n.id, () => m) : []; }), own, spools: Object.fromEntries(p.printing.filaments.flatMap((f) => (f.productId ? [[f.hex.slice(0, 7).toUpperCase(), { productId: f.productId, colour: f.colourName }]] : []))), nodes: nodes.map((n) => n.id), shapes: nodes.map((n): Shape => {
    const m = made.get(n.id);
    if (!m?.indices.length) throw new Error(`“${n.name}” could not be made.`);
    return { name: n.name, positions: m.positions, indices: m.indices, rgb: colorsOf(n, p, m.indices.length / 3), ...(isDrawn(p, n.id) && { drawn: true as const }) };
  }) };
}
