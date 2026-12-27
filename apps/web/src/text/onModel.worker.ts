/// <reference lib="webworker" />
/** Text on a model, off the screen's thread: the preview while typing and dragging, the finished triangles, and which text was clicked. */
import * as Comlink from 'comlink';
import { bakeTexts, plainMesh, type Ink, type MeshNode, type Plain, type SceneNode, type WantedText } from '@charm-studio/document';
import { analyzeWidths } from '@charm-studio/contours';
import { importedDisplay } from '@charm-studio/kernel/display';
import type { MeshData } from '@charm-studio/kernel/browser';
import { connect, loadEngine, makeTexts, showText, textAt, textSurface, type Engine, type TextShown, type TextSurface, type Vec3 } from '@charm-studio/mesh';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { asOutline, sizesFor, textPart, type TextedPart } from './onModel';

interface Base { plain: Plain; surface: TextSurface }
/** The two parts worked on last. A mesh of a million triangles takes a while to read. */
const bases = new Map<string, Base>();
const base = (key: string): Base => { const b = bases.get(key); if (!b) throw new Error('The part has to be read again.'); return b; };
const keep = (key: string, plain: Plain): void => {
  bases.delete(key);
  bases.set(key, { plain, surface: textSurface(plain) });
  while (bases.size > 2) bases.delete(bases.keys().next().value!);
};

/** The cutting library, for letters in tight pleats. */
let loading: Promise<Engine> | null = null;
const engine = (): Promise<Engine> => (loading ??= loadEngine(wasmUrl).catch((e: unknown) => { loading = null; throw e; }));

const api = {
  /** False: the part was changed after its texts were made, so they are part of it now, and new ones go on top. */
  mesh(key: string, node: MeshNode): boolean {
    const own = plainMesh(node), { texts: _, ...bare } = node;
    keep(key, own ?? plainMesh(bare)!);
    return own !== null;
  },
  solid(key: string, positions: Float32Array, indices: Uint32Array): void {
    const whole = connect({ positions, indices });
    keep(key, { positions: whole.positions, indices: whole.indices, of: null, colours: [] });
  },
  show(key: string, text: Omit<WantedText, 'colour'>, quick: boolean): TextShown {
    const shown = showText(base(key).surface, asOutline(text), sizesFor(quick));
    return Comlink.transfer(shown, [shown.positions.buffer, shown.indices.buffer, shown.frame.buffer]);
  },
  async make(key: string, list: readonly WantedText[], body: Ink, was?: readonly SceneNode[]): Promise<TextedPart> {
    const { surface, plain } = base(key);
    return textPart(surface, plain, list, body, was, await engine());
  },
  at(key: string, list: readonly WantedText[], point: Vec3): string | null {
    return list[textAt(base(key).surface, list.map(asOutline), point, sizesFor(true))]?.id ?? null;
  },
  /** Whether a drawing has lines thinner than this. */
  thin(regions: WantedText['regions'], leastMm: number): boolean {
    return analyzeWidths(regions, { minFeatureWidthMm: leastMm, minGapMm: 0, sharpCorners: true }).thin.length > 0;
  },
  /** What is shown of the part while one of its texts is moved about: the part with the others. */
  async others(key: string, node: MeshNode, list: readonly WantedText[], body: Ink, palette: string[]): Promise<MeshData> {
    const { surface, plain } = base(key), made = bakeTexts(plain, makeTexts(surface, list.map(asOutline), sizesFor(false), await engine()), list, body);
    const { mesh } = importedDisplay({ ...node, paint: undefined, ...made } as MeshNode, undefined, made.paint && [...palette.slice(0, plain.colours.length || 1), ...made.paint.colours.slice(plain.colours.length || 1).map((c) => c.hex)]);
    return Comlink.transfer(mesh, [...new Set([mesh.positions, mesh.indices, mesh.normals, ...(mesh.colours ? [mesh.colours] : [])].map((a) => a.buffer as ArrayBuffer))]);
  },
};
export type OnModelApi = typeof api;
Comlink.expose(api);
