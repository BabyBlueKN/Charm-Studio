/** Where the clip of a tool goes: beside the button, never on it or the tools around it, and never on the model. */
export interface Box { left: number; top: number; right: number; bottom: number }
export interface Room { width: number; height: number }

/** Room to the button, to the edge of the window, to the model, px. */
const GAP = 10, EDGE = 8, CLEAR = 4;
const meet = (a: Box, b: Box, room = 0): boolean => Math.min(a.right, b.right + room) > Math.max(a.left, b.left - room) && Math.min(a.bottom, b.bottom + room) > Math.max(a.top, b.top - room);
const within = (v: number, size: number, from: number, to: number): number => Math.max(from + EDGE, Math.min(v, to - size - EDGE));

/**
 * `tools`: the row or column the button is in. `sizes`: the one it has, then smaller ones for when there is no room. `view`: where the model is
 * shown. A small clip there, close to the button, is better than a large one over the panel with the next thing to press.
 * `others`: more tools that stay free as long as there is any place for it beside them.
 * Null: it would cover the tools or the model wherever it is.
 */
export function placeClip(button: Box, tools: Box, model: Box | null, sizes: readonly Room[], room: Room, view?: Box, others: readonly Box[] = [], panel?: Box): { left: number; top: number; size: number } | null {
  const all: Box = { left: 0, top: 0, right: room.width, bottom: room.height };
  for (const area of view ? [view, all] : [all]) for (const [size, { width: w, height: h }] of sizes.entries()) {
    const beside = within(button.top, h, area.top, area.bottom), along = within((button.left + button.right - w) / 2, w, area.left, area.right), low = area.bottom - h - EDGE, right = area.right - w - EDGE, high = area.top + EDGE, next = Math.max(tools.right + GAP, area.left + EDGE);
    // Right and left of it, higher or lower there, over and under it.
    const at: [number, number][] = [[next, beside], [tools.left - GAP - w, beside], [next, high], [next, low], [along, tools.top - GAP - h], [along, tools.bottom + GAP]];
    // Then the corners of the window: the lower ones first, as a panel has its first buttons at the top.
    if (area === all) at.push([right, low], [area.left + EDGE, low], [right, high], [area.left + EDGE, high]);
    for (const [left, top] of at) {
      const box = { left, top, right: left + w, bottom: top + h };
      if (left < area.left + EDGE || top < high || box.right > area.right - EDGE || box.bottom > area.bottom - EDGE) continue;
      if (panel && meet(box, panel, CLEAR)) continue;
      if (!meet(box, tools) && (!model || !meet(box, model, CLEAR)) && !others.some((o) => meet(box, o, CLEAR))) return { left, top, size };
    }
  }
  return others.length ? placeClip(button, tools, model, sizes, room, view, [], panel) : null;
}
