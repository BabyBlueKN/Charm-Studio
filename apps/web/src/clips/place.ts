/** Where the clip of a tool goes: beside the button, never on it or the tools around it, and never on the model. */
export interface Box { left: number; top: number; right: number; bottom: number }
export interface Room { width: number; height: number }

/** Room to the button, to the edge of the window, to the model, px. */
const GAP = 10, EDGE = 8, CLEAR = 4;
const meet = (a: Box, b: Box, room = 0): boolean => Math.min(a.right, b.right + room) > Math.max(a.left, b.left - room) && Math.min(a.bottom, b.bottom + room) > Math.max(a.top, b.top - room);
const within = (v: number, size: number, from: number, to: number): number => Math.max(from + EDGE, Math.min(v, to - size - EDGE));

/** The heights at the side of the button, the nearest first. */
const STEP = 8;

/**
 * `tools`: the row or column the button is in. `sizes`: the one it has, then smaller ones for when there is no room. `view`: where the model is
 * shown. A small clip there, close to the button, is better than a large one over the panel.
 * `others`: more tools that stay free as long as there is any place for it beside them.
 * `presses`: what can be pressed in the panel. On the panel it lies where it hides none of them, close to the button.
 * `strict`: it came by itself, and the next press is in the panel: rather no clip than one on top of that, or one far away in a corner.
 * Null: it would cover the tools or the model wherever it is, or with `strict` something to press.
 */
export function placeClip(button: Box, tools: Box, model: Box | null, sizes: readonly Room[], room: Room, view?: Box, others: readonly Box[] = [], presses: readonly Box[] = [], strict = false): { left: number; top: number; size: number } | null {
  const all: Box = { left: 0, top: 0, right: room.width, bottom: room.height };
  type At = [left: number, top: number];
  const first = (area: Box, free: readonly Box[], places: (w: number, h: number) => At[]): { left: number; top: number; size: number } | null => {
    for (const [size, { width: w, height: h }] of sizes.entries()) for (const [left, top] of places(w, h)) {
      const box = { left, top, right: left + w, bottom: top + h };
      if (left < area.left + EDGE || top < area.top + EDGE || box.right > area.right - EDGE || box.bottom > area.bottom - EDGE) continue;
      if (!meet(box, tools) && (!model || !meet(box, model, CLEAR)) && !others.some((o) => meet(box, o, CLEAR)) && !free.some((o) => meet(box, o, CLEAR))) return { left, top, size };
    }
    return null;
  };
  // Right and left of it, higher or lower there, over and under it.
  const near = (area: Box) => (w: number, h: number): At[] => {
    const beside = within(button.top, h, area.top, area.bottom), along = within((button.left + button.right - w) / 2, w, area.left, area.right), next = Math.max(tools.right + GAP, area.left + EDGE);
    return [[next, beside], [tools.left - GAP - w, beside], [next, area.top + EDGE], [next, area.bottom - h - EDGE], [along, tools.top - GAP - h], [along, tools.bottom + GAP]];
  };
  // Beside it, a little higher or lower each time.
  const side = (w: number, h: number): At[] => {
    const from = within(button.top, h, 0, room.height), at: At[] = [];
    for (let d = 0; d < room.height; d += STEP) at.push([tools.right + GAP, from + d], [tools.right + GAP, from - d]);
    return at;
  };
  // The corners of the window: the lower ones first, as a panel has its first buttons at the top.
  const corners = (w: number, h: number): At[] => {
    const low = room.height - h - EDGE, right = room.width - w - EDGE;
    return [[right, low], [EDGE, low], [right, EDGE], [EDGE, EDGE]];
  };
  const at = (view && first(view, [], near(view))) ?? (presses.length ? first(all, presses, side) : null);
  if (at) return at;
  if (!strict || !presses.length) {
    const one = first(all, [], (w, h) => [...near(all)(w, h), ...corners(w, h)]);
    if (one) return one;
  }
  return others.length ? placeClip(button, tools, model, sizes, room, view, [], presses, strict) : null;
}
