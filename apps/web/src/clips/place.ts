/** Where the clip of a tool goes: beside the button, never on it or the tools around it, and never on the model. */
export interface Box { left: number; top: number; right: number; bottom: number }
export interface Room { width: number; height: number }

/** Room to the button, to the edge of the window, px. */
const GAP = 10, EDGE = 8;
const over = (a: Box, b: Box): number => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
const within = (v: number, size: number, room: number): number => Math.max(EDGE, Math.min(v, room - size - EDGE));

/** `tools`: the row or column the button is in. `sizes`: the one it has, then smaller ones for when there is no room. Null: it would cover the tools or the model wherever it is. */
export function placeClip(button: Box, tools: Box, model: Box | null, sizes: readonly Room[], room: Room): { left: number; top: number; size: number } | null {
  for (const [size, { width: w, height: h }] of sizes.entries()) {
    if (w + 2 * EDGE > room.width || h + 2 * EDGE > room.height) continue;
    const beside = within(button.top, h, room.height), along = within((button.left + button.right - w) / 2, w, room.width), low = room.height - h - EDGE, right = room.width - w - EDGE;
    // Right and left of it, over and under it, then the corners of the window.
    const at: [number, number][] = [[tools.right + GAP, beside], [tools.left - GAP - w, beside], [along, tools.top - GAP - h], [along, tools.bottom + GAP], [right, EDGE], [right, low], [EDGE, low], [EDGE, EDGE]];
    for (const [left, top] of at) {
      const box = { left, top, right: left + w, bottom: top + h };
      if (left < EDGE || top < EDGE || box.right > room.width - EDGE || box.bottom > room.height - EDGE) continue;
      if (over(box, tools) === 0 && (!model || over(box, model) === 0)) return { left, top, size };
    }
  }
  return null;
}
