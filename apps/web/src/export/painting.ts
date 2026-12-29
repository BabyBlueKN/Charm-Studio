/**
 * One part whose support is painted, for any page that has a part to paint (W-83 d): the list of several files, or the parts of a split figure. The page gives the mesh, the way it
 * lies, its hidden faces and what was painted before, and takes the marks in the end. It knows nothing of where the part comes from.
 */
import { hidesSome, type FigureInput } from '@charm-studio/bambu3mf';
import { supportPaintDefaults } from '@charm-studio/defaults';
import { laid, layDown } from '@charm-studio/mesh';
import { shownPart, type PrintCost, type ShownPart } from './shownPart';
import { asksSupport, hangs, onlyPainted, SupportPaint, type Marks, type PaintedShape, type SupportBrush } from './supportPaint';

export interface ToPaint {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  /** 1 for each triangle that is not seen once all is put together. Missing: that is not known. */
  hidden?: ArrayLike<number>;
  marks?: Marks;
  /** It may have support where it shows too, not only on `hidden`. */
  seen?: boolean;
  /** The direction of the part that goes to the plate. Missing: it lies as its points say. */
  down?: readonly [number, number, number];
}
/** The part to draw, with what hangs over in another colour, and what is painted already. */
export interface PaintOpened { shape: ShownPart['shape']; painted: PaintedShape }
/** What the part takes as it is painted now, and without any painting. */
export interface PaintCosts { now: PrintCost; plain: PrintCost }
export type PaintStep = 'undo' | 'clear' | 'hidden';

export class Painting {
  private readonly on: SupportPaint;
  private readonly mesh: { positions: Float32Array; indices: Uint32Array };
  private readonly hidden: ArrayLike<number> | undefined;
  private readonly seen: boolean;
  constructor({ positions, indices, hidden, marks, seen, down }: ToPaint) {
    this.seen = !!seen;
    const at = Float32Array.from(positions);
    this.mesh = { positions: down ? laid(at, layDown(at, [...down])) : at, indices: Uint32Array.from(indices) };
    // One that hides nothing was never cut: support comes wherever it hangs.
    this.hidden = hidesSome(hidden) ? hidden : undefined;
    this.on = new SupportPaint(this.mesh, marks ?? new Map());
  }
  get marks(): Marks { return this.on.marks; }
  opened(): PaintOpened {
    const { shape } = shownPart({ ...this.mesh, filament: 1 }, ['#888888']), over = hangs(this.mesh, supportPaintDefaults.hangDeg), colours = new Uint8Array(9 * over.length);
    for (let i = 0; i < colours.length; i++) colours[i] = supportPaintDefaults[!over[Math.floor(i / 9)] ? 'rest' : !this.hidden || this.seen || this.hidden[Math.floor(i / 9)] ? 'hangs' : 'bare'][i % 3]!;
    return { shape: { ...shape, colours }, painted: this.on.shape() };
  }
  /** Null: it met nothing. */
  stroke(eye: [number, number, number], ways: [number, number, number][], radiusMm: number, how: SupportBrush): PaintedShape | null { return this.on.stroke(eye, ways, radiusMm, how) ? this.on.shape() : null; }
  /** The whole face under a click. Null: it met nothing. */
  area(eye: [number, number, number], way: [number, number, number], how: SupportBrush): PaintedShape | null { return this.on.area(eye, way, how, this.hidden) ? this.on.shape() : null; }
  /** `hidden`: no support on faces that show. */
  step(what: PaintStep): PaintedShape {
    if (what === 'undo') this.on.undo(); else if (what === 'clear') this.on.clear(); else if (this.hidden) this.on.onlyHidden(this.hidden);
    return this.on.shape();
  }
  costs(of: (marks: Marks | undefined) => PrintCost): PaintCosts { return { now: of(new Map(this.on.marks)), plain: of(undefined) }; }
}

/** A part for the file with what was painted on it. `off`: it gets no support by itself, only where it was painted green. */
export function withPainted<T extends Pick<FigureInput['parts'][number], 'indices' | 'marks' | 'support'>>(part: T, marks: Marks | undefined, off: boolean): T {
  const asks = !!marks?.size && asksSupport(marks);
  return { ...part, ...(off && !asks && { support: false as const }), ...(marks?.size && (!off || asks) && { marks: new Map([...(part.marks ?? []), ['paint_supports', off ? onlyPainted(marks, part.indices.length / 3) : marks]]) }) };
}
