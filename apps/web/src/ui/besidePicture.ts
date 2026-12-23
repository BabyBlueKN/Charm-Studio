import type { Vec3 } from '@charm-studio/core';
import { placeIn, type Box, type Room } from './viewRoom';

/** The box with the sliders of a piece (PieceSliders), px, and its distance from the picture. */
const BOX = 270, TALL = 76, CLEAR = 24;

/** Where that box covers nothing of the picture: beside it, on the side nearer to the piece at `x`, `y` first. Null without such a place. */
export function besidePicture(room: Room, whole: Box, x: number, y: number): [number, number] | null {
  const top = Math.min(Math.max(44, room.top, y - TALL / 2), room.bottom - 106);
  const lefts = [whole.right + CLEAR, whole.left - CLEAR - BOX];
  if (x < (whole.left + whole.right) / 2) lefts.reverse();
  const left = lefts.find((l) => l >= room.left && l + BOX <= room.right && placeIn(room, l, top, BOX, TALL)?.left === l);
  return left === undefined ? null : [left + BOX / 2, top];
}

export type Bounds = { min: Vec3; max: Vec3 };
/** Neighbours further away than this (mm) leave room for a size. */
export const ROOM_MM = 20;
/** The width goes in front and the height on the right, or on the opposite side when that has more room. */
export function freeSides(box: Bounds, near: readonly Bounds[]): [boolean, boolean] {
  const room = (axis: 0 | 1, up: boolean) => Math.min(ROOM_MM, ...near.filter((b) => b.min[1 - axis]! < box.max[1 - axis]! && b.max[1 - axis]! > box.min[1 - axis]!)
    .map((b) => (up ? b.min[axis] - box.max[axis] : box.min[axis] - b.max[axis])).filter((v) => v > -0.01));
  return [room(1, true) > room(1, false), room(0, false) > room(0, true)];
}
