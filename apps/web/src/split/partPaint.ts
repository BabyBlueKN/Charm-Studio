/** The worker's side of clean colours: worked out once for the parts there are, and laid over whatever is shown or saved of them. */
import { splitterDefaults } from '@charm-studio/defaults';
import { carryColours, cleanColours, type CleanedPart, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { ColourAsk } from './colourAsk';
import { shownPart } from './partColour';

type Mesh = TriMesh & { source: Int32Array };
/** What the screen says of a part: its colours, the largest first, and pieces of other parts the cut left on it. */
export interface PartColours { colours: { hex: string; share: number }[]; one: boolean; recolouredMm2: number; left: { hex: string; areaMm2: number; at: Vec3 }[] }

const hexOf = (c: readonly number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

export class PartPaint {
  private last: { meshes: Mesh[]; rgb: Uint8Array; found: CleanedPart[] } | null = null;
  constructor(private readonly part: (key: string) => Mesh, private readonly colours: () => Promise<{ rgb: Uint8Array; mixed: Uint8Array | null } | null>) {}

  /** Of the parts as they are cut, before pegs and rooms. The same parts are worked out only once, whatever is chosen for them. */
  private async found(keys: readonly string[]): Promise<CleanedPart[] | null> {
    const own = await this.colours();
    if (!own) return null;
    const meshes = keys.map(this.part), last = this.last;
    if (last && last.rgb === own.rgb && last.meshes.length === meshes.length && meshes.every((m, i) => m === last.meshes[i])) return last.found;
    const found = cleanColours(meshes, own.rgb, own.mixed, splitterDefaults.cleanColours.sizes);
    this.last = { meshes, rgb: own.rgb, found };
    return found;
  }

  /** Gives each of these meshes as it is to be shown. Of a part nothing is changed on: the mesh itself. `moved`: it does not lie where the part does. */
  async over(ask: ColourAsk | null | undefined): Promise<(key: string, mesh: Mesh, moved?: boolean) => Mesh> {
    const found = ask && (await this.found(ask.keys));
    if (!found) return (_, mesh) => mesh;
    const at = new Map(ask.keys.map((k, i) => [k, i])), one = new Set(ask.one);
    return (key, mesh, moved = false) => {
      const i = at.get(key), f = i === undefined ? undefined : found[i];
      if (!f) return mesh;
      return shownPart(mesh, one.has(key) ? f.main : null, () => {
        if (!ask.on || !f.shown) return mesh;
        const from = this.last!.meshes[i!]!;
        return { ...mesh, source: from === mesh ? f.shown : carryColours(from, f.shown, mesh, moved) };
      });
    };
  }

  async about(ask: ColourAsk): Promise<Record<string, PartColours> | null> {
    const found = await this.found(ask.keys);
    return found && Object.fromEntries(ask.keys.map((k, i) => {
      const f = found[i]!;
      return [k, { colours: f.colours.map((c) => ({ hex: hexOf(c.rgb), share: c.share })), one: f.one, recolouredMm2: f.recolouredMm2, left: f.raised.map((r) => ({ hex: hexOf(r.rgb), areaMm2: r.areaMm2, at: r.at })) }];
    }));
  }
  forget(): void { this.last = null; }
}
