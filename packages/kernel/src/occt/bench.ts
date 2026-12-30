/** A place to put together a solid from others (W-86). */
import { draw, type Drawing, type Shape3D } from 'replicad';
import { joined } from './joining';

export type P2 = [number, number];
/** Holds every solid that is made on the way, and frees all but the one that is handed on. */
export class Bench {
  private made = new Set<Shape3D>();
  keep(s: Shape3D): Shape3D { this.made.add(s); return s; }
  turned(profile: P2[]): Shape3D { let pen = draw(profile[0]!); for (const p of profile.slice(1)) pen = pen.lineTo(p); return this.keep(pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]) as Shape3D); }
  up(d: Drawing, from: number, to: number): Shape3D { return this.keep(d.sketchOnPlane('XY', from).extrude(to - from) as Shape3D); }
  /** Faces stay as they are: merging them would look at every turn of a thread. */
  with(a: Shape3D, b: Shape3D, how: 'fuse' | 'cut' | 'common' = 'fuse'): Shape3D { return this.keep(joined(a, b, how, false)); }
  done(s: Shape3D): Shape3D { this.made.delete(s); this.free(); return s; }
  free(): void { for (const s of this.made) s.delete(); this.made.clear(); }
}
