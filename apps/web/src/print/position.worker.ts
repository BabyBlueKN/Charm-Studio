/** Looks for the best way up of one part (export/position.ts), beside the page and beside the worker that makes the plates. With `layers` also whether tilting it helps, for a whole figure (export/tilted.ts). */
import * as Comlink from 'comlink';
import { positionOf, type Position } from '../export/position';
import type { Shape, Vec3 } from '../export/saferWay';
import { tiltOf, type TiltLayers, type TiltOffer } from '../export/tilted';

const api = {
  position(shape: Shape, now: Vec3, known: readonly Vec3[], layers: TiltLayers | null): Position & { tilt: TiltOffer | null } {
    const found = positionOf(shape, now, known);
    return { ...found, tilt: layers && tiltOf(shape, found.best.down, layers) };
  },
};
export type PositionApi = typeof api;
Comlink.expose(api);
