/** Looks for the best way up of one part (export/position.ts), beside the page and beside the worker that makes the plates. With `layers` also whether tilting it helps, for a whole figure (export/tilted.ts). `canFin`: the page gives a thin part on its edge its fins, so that side may be the best one; with the layers they will be made for. */
import * as Comlink from 'comlink';
import { positionOf, type FinLayers, type Position } from '../export/position';
import type { Shape, Vec3 } from '../export/saferWay';
import { tiltOf, type TiltLayers, type TiltOffer } from '../export/tilted';

const api = {
  position(shape: Shape, now: Vec3, known: readonly Vec3[], layers: TiltLayers | null, canFin: boolean | FinLayers = false): Position & { tilt: TiltOffer | null } {
    const found = positionOf(shape, now, known, canFin);
    return { ...found, tilt: layers && tiltOf(shape, found.best.down, layers) };
  },
};
export type PositionApi = typeof api;
Comlink.expose(api);
