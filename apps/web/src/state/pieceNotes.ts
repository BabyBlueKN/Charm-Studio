/** Notes that name the pieces they are about. Many of one kind are said once, with their number: a picture can have dozens of them. */
export interface PieceNote { severity: 'info' | 'warning' | 'error'; code: string; message: string; pieces?: number[] }
/** `groups`: the pieces of each note that went into it. Each is a piece with its own neighbor, and they stay apart. */
export type JoinedNote<N extends PieceNote = PieceNote> = Omit<N, 'pieces'> & { groups?: number[][]; /** What each of them said, when there are several. */ each?: string[] };

const MANY: Record<string, (n: number) => string> = {
  'detail-lost': (n) => `${n} small pieces of the picture are left out of the stamp, because pieces of another depth lie too close to them. Choose the stamp to see the places in red. Move the pieces apart, or give them the same depth.`,
  'height-overlap': (n) => `In ${n} places, pieces overlap but press to different depths. Move them apart, or give them the same depth.`,
};

/** In the order they came; what has no pieces, or is the only one of its kind, stays as it is. */
export function joinPieceNotes<N extends PieceNote>(issues: readonly N[]): JoinedNote<N>[] {
  const out: JoinedNote<N>[] = [], kinds = new Map<string, JoinedNote<N>>();
  for (const { pieces, ...i } of issues) {
    const note = i as JoinedNote<N>, many = pieces && MANY[i.code], key = `${i.severity} ${i.code}`, had = many && kinds.get(key);
    if (!had) {
      out.push(note);
      if (pieces) note.groups = [pieces];
      if (many) kinds.set(key, note);
      continue;
    }
    had.each = [...(had.each ?? [had.message]), i.message];
    had.groups!.push(pieces);
    had.message = many(had.groups!.length);
  }
  return out;
}

/** Groups that share a piece have to end at one depth: a neighbor that is raised would otherwise cut into the piece beside it again. */
export function linkedGroups<T>(groups: readonly (readonly T[])[]): T[][] {
  let out: Set<T>[] = [];
  for (const g of groups) {
    const touching = out.filter((o) => g.some((i) => o.has(i)));
    out = [...out.filter((o) => !touching.includes(o)), new Set([...touching.flatMap((o) => [...o]), ...g])];
  }
  return out.map((o) => [...o]);
}
