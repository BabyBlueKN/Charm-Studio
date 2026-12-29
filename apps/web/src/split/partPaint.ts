/** The worker's side of clean colours: worked out once for the parts there are, and laid over whatever is shown or saved of them. */
import { splitterDefaults } from '@charm-studio/defaults';
import { carryColours, cleaningColours, type CleanedPart, type TriMesh, type Vec3 } from '@charm-studio/mesh';
import type { ColourAsk } from './colourAsk';
import { lookAgain, lookOf, type LockedLook } from './lockParts';
import { shownPart } from './partColour';

type Mesh = TriMesh & { source: Int32Array };
/** What the screen says of a part: its colours, the largest first, and pieces of other parts the cut left on it. */
export interface PartColours { colours: { hex: string; share: number }[]; one: boolean; recolouredMm2: number; left: { hex: string; areaMm2: number; at: Vec3; way: Vec3 }[] }

const hexOf = (c: readonly number[]): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

const rgbOf = (hex: string): Vec3 => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)) as Vec3;

/** `places`: the ones cleaned by hand, as text. */
interface Of { meshes: Mesh[]; rgb: Uint8Array; places: string }
interface Found extends Of { found: CleanedPart[] }
/** Lets the worker hear what else is asked of it, `noClean` too. */
const breath = (): Promise<void> => new Promise((r) => { setTimeout(r); });

export class PartPaint {
  private last: Found | null = null;
  private making: (Of & { stopped: boolean; done: Promise<Found | null> }) | null = null;
  constructor(private readonly part: (key: string) => Mesh, private readonly colours: () => Promise<{ rgb: Uint8Array; mixed: Uint8Array | null } | null>) {}

  /** Of the parts as they are cut, before pegs and rooms. The same parts are worked out only once, whether one of them is in one colour or not. */
  private async found({ keys, gone = [], places = [] }: ColourAsk): Promise<Found | null> {
    const own = await this.colours();
    if (!own) return null;
    // The deleted ones come last, so that a part is found by its place among the keys.
    const meshes = [...keys.map(this.part), ...gone.flatMap((k) => { try { return [this.part(k)]; } catch { return []; } })], as = JSON.stringify(places), same = (of: Of | null): boolean => !!of && of.rgb === own.rgb && of.places === as && of.meshes.length === meshes.length && meshes.every((m, i) => m === of.meshes[i]);
    if (same(this.last)) return this.last;
    if (same(this.making) && !this.making!.stopped) return this.making!.done;
    const mine: NonNullable<typeof this.making> = { meshes, rgb: own.rgb, places: as, stopped: false, done: Promise.resolve(null) };
    this.making = mine;
    return (mine.done = (async () => {
      try {
        const steps = cleaningColours(meshes, own.rgb, own.mixed, splitterDefaults.cleanColours.sizes, undefined, places.map((p) => ({ at: p.at, rgb: rgbOf(p.hex), areaMm2: p.mm2 })));
        for (;;) {
          const step = steps.next();
          if (step.done) return (this.last = { meshes, rgb: own.rgb, places: as, found: step.value });
          await breath();
          if (mine.stopped) return null;
        }
      } finally { if (this.making === mine) this.making = null; }
    })());
  }
  /** Ends the work that is under way. What is saved or counted is not hurt by it (`sure`). */
  stop(): void { if (this.making) this.making.stopped = true; }
  /** For what is saved or counted: a stop meant the picture on the screen, not this. */
  private async sure(ask: ColourAsk): Promise<Found | null> {
    for (;;) { const r = await this.found(ask); if (r || !(await this.colours())) return r; }
  }

  /** Gives each of these meshes as it is to be shown. Of a part nothing is changed on: the mesh itself. `moved`: it does not lie where the part does. */
  async over(ask: ColourAsk | null | undefined): Promise<(key: string, mesh: Mesh, moved?: boolean) => Mesh> {
    const plain = await this.cleaned(ask && (ask.on || ask.one.length) ? ask : null), locked = ask?.locked;
    if (!locked || !(await this.colours())) return plain;
    return (key, mesh, moved = false) => {
      const as = locked[key], from = as && this.part(key), look = as && lookAgain(from!.source, as);
      if (!as || !look) return plain(key, mesh, moved);
      return look === from!.source ? mesh : as.one !== undefined ? shownPart(mesh, as.one, () => mesh) : { ...mesh, source: from === mesh ? look : carryColours(from!, look, mesh, moved) };
    };
  }
  /** What a part shows now, to be kept with its lock. Null without colours. */
  async lookNow(ask: ColourAsk | null, key: string): Promise<LockedLook | null> {
    if (!(await this.colours())) return null;
    const mesh = this.part(key);
    return lookOf(mesh.source, (await this.over(ask))(key, mesh).source);
  }
  private async cleaned(ask: ColourAsk | null): Promise<(key: string, mesh: Mesh, moved?: boolean) => Mesh> {
    const made = ask && (await this.sure(ask));
    if (!made) return (_, mesh) => mesh;
    const { found, meshes } = made;
    const at = new Map(ask.keys.map((k, i) => [k, i])), one = new Set(ask.one);
    return (key, mesh, moved = false) => {
      const i = at.get(key), f = i === undefined ? undefined : found[i];
      if (!f) return mesh;
      return shownPart(mesh, one.has(key) ? f.main : null, () => {
        if (!ask.on || !f.shown) return mesh;
        const from = meshes[i!]!;
        return { ...mesh, source: from === mesh ? f.shown : carryColours(from, f.shown, mesh, moved) };
      });
    };
  }

  /** Null without colours, and when it was stopped. */
  async about(ask: ColourAsk): Promise<Record<string, PartColours> | null> {
    const found = (await this.found(ask))?.found;
    return found ? Object.fromEntries(ask.keys.map((k, i) => {
      const f = found[i]!;
      return [k, { colours: f.colours.map((c) => ({ hex: hexOf(c.rgb), share: c.share })), one: f.one, recolouredMm2: f.recolouredMm2, left: ask.locked?.[k] ? [] : f.raised.map((r) => ({ hex: hexOf(r.rgb), areaMm2: r.areaMm2, at: r.at, way: r.way })) }];
    })) : null;
  }
  forget(): void { this.last = null; this.stop(); }
}
