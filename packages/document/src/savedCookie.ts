/**
 * One cookie on its own: a stamp with its cutter and its handle, as a small project. The app keeps
 * such a project in "My shapes" and adds it to any design. What decides the shape of the parts (artwork,
 * settings, added features, left or right hand) is copied as it is, so the parts come out the same;
 * places, groups, locks and filaments belong to the design it came from and are left there.
 */
import { newId } from '@charm-studio/core';
import { parseProject } from './serialize';
import { createProject, cutPieceOfSet, setPartsOf, sharedCutterOf, sharedHandleOf, uniqueName } from './project';
import { profileBounds } from './profile';
import { validateStampArtwork, validateStampSettings } from './stamp';
import { workplaneTransform, type CookieSetIds } from './commands';
import type { DocumentStore } from './store';
import type { CutterNode, HandleNode, NodeId, Project, SceneNode, StampNode } from './types';

type Part = StampNode | CutterNode | HandleNode;

/** Why this cookie cannot be kept on its own now, in plain words; null when it can. */
export function savedCookieProblem(p: Project, stampId: NodeId): string | null {
  if (p.nodes[stampId]?.kind !== 'stamp') return 'The stamp is no longer in this design.';
  return cutPieceOfSet(p, stampId) ? 'A part of this cookie has been cut in two. Put the pieces back together first.' : null;
}

/** Turned over by the mirror tool, by itself or with a group it is in. */
function leftHand(p: Project, id: NodeId): boolean {
  let left = false;
  for (let n: SceneNode | undefined = p.nodes[id]; n; n = n.parentId ? p.nodes[n.parentId] : undefined)
    if (n.transform.mirror.filter(Boolean).length % 2) left = !left;
  return left;
}

/**
 * What becomes of each field of a part: kept as it is, made new for the place it goes to, or left behind with the design it was in.
 * Every field has to be named here: a new one on a stamp, a cutter or a handle does not compile until it is, so none is lost unseen.
 */
const FIELDS: Record<keyof StampNode | keyof CutterNode | keyof HandleNode, 'kept' | 'new' | 'left'> = {
  name: 'kept', kind: 'kept', color: 'kept', artwork: 'kept', settings: 'kept', features: 'kept', support: 'kept', brim: 'kept', seam: 'kept', ironing: 'kept',
  id: 'new', parentId: 'new', transform: 'new', visible: 'new', locked: 'new', role: 'new', stampId: 'new',
  // A filament of the design it was in, and the settings of a file opened there (never on a part of a cookie).
  filamentId: 'left', filePrint: 'left',
};
const KEPT = Object.entries(FIELDS).flatMap(([k, what]) => (what === 'kept' ? [k] : []));

/** Only the fields a part of a cookie has, whatever else came with it, free of the design it was in. */
function plain<T extends Part>(n: T, id: NodeId, mirrored: boolean): T {
  const kept: Record<string, unknown> = {
    id, parentId: null, visible: true, locked: false, role: 'solid',
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], mirror: [mirrored, false, false] },
  };
  const more = n as unknown as Record<string, unknown>;
  for (const k of KEPT) if (more[k] !== undefined && (k !== 'artwork' || n.kind === 'stamp')) kept[k] = more[k];
  return structuredClone(kept) as unknown as T;
}

/** A project with just these parts, named and side by side: handle, stamp, cutter. */
function together(stamp: StampNode, cutter: CutterNode | null, handle: HandleNode | null, name: string, mirrored: (n: Part) => boolean): Project {
  const p = createProject(name);
  const s = plain(stamp, newId(), mirrored(stamp));
  const parts: Part[] = [s];
  if (cutter) parts.push({ ...plain(cutter, newId(), mirrored(cutter)), stampId: s.id });
  if (handle) parts.push({ ...plain(handle, newId(), mirrored(handle)), stampId: s.id });
  for (const n of parts) {
    n.name = `${name} ${n.kind}`;
    p.nodes[n.id] = n;
    p.rootIds.push(n.id);
  }
  return p;
}

/** The cookie this stamp makes, on its own. A cutter or handle it borrows from another cookie comes along as its own. */
export function savedCookie(p: Project, stampId: NodeId, name: string): Project {
  const problem = savedCookieProblem(p, stampId);
  if (problem) throw new Error(problem);
  const { cutterIds, handleIds } = setPartsOf(p, stampId);
  const cutter = p.nodes[cutterIds[0] ?? sharedCutterOf(p, stampId) ?? ''], handle = p.nodes[handleIds[0] ?? sharedHandleOf(p, stampId) ?? ''];
  return together(p.nodes[stampId] as StampNode, cutter?.kind === 'cutter' ? cutter : null, handle?.kind === 'handle' ? handle : null, name, (n) => leftHand(p, n.id));
}

/** Read a cookie that was kept, also from a file of unknown origin: a valid project with one stamp and at most one cutter and one handle for it. */
export function readSavedCookie(text: string): Project {
  const p = parseProject(text);
  const nodes = Object.values(p.nodes);
  const of = (kind: SceneNode['kind']) => nodes.filter((n) => n.kind === kind);
  const stamps = of('stamp') as StampNode[], cutters = of('cutter') as CutterNode[], handles = of('handle') as HandleNode[];
  const stamp = stamps[0];
  if (!stamp || stamps.length > 1 || cutters.length > 1 || handles.length > 1 || nodes.length !== 1 + cutters.length + handles.length || [...cutters, ...handles].some((n) => n.stampId !== stamp.id))
    throw new Error('This is not one cookie with its cutter and handle.');
  return together(stamp, cutters[0] ?? null, handles[0] ?? null, p.name, (n) => leftHand(p, n.id));
}

/** Add a kept cookie to the design, side by side on the active workplane, in one undo step. */
export function addSavedCookie(store: DocumentStore, cookie: Project, name: string): CookieSetIds {
  const p = store.project, parts = cookie.rootIds.map((id) => cookie.nodes[id]!);
  const from = parts.find((n): n is StampNode => n.kind === 'stamp');
  if (!from) throw new Error('This shape has no stamp.');
  const err = validateStampArtwork(from.artwork) ?? validateStampSettings(from.settings);
  if (err) throw new Error(err);
  const base = name.trim().slice(0, 100) || 'Cookie';
  // Room for each part by its outline and what goes around it; the app moves parts that still touch.
  const b = profileBounds(from.artwork.silhouette, 1), { backing } = from.settings;
  const half = Math.max(b.max[0] - b.min[0], backing.sizing === 'manual' ? backing.widthMm : 0) / 2 + from.settings.backingClearanceMm + from.settings.detailMm;
  const gap = 10, stampId = newId();
  const added = parts.map((n): Part => {
    let id = stampId, x = 0;
    if (n.kind === 'cutter') [id, x] = [newId(), 2 * half + gap + n.settings.clearanceMm + n.settings.baseWallMm + n.settings.lipExtensionMm];
    if (n.kind === 'handle') [id, x] = [newId(), -(half + gap + (n.settings.style === 'fin' ? n.settings.baseWidthMm : n.settings.gripDiameterMm) / 2)];
    const part = plain(n as Part, id, !!n.transform.mirror[0]);
    part.name = uniqueName(p, `${base} ${n.kind}`);
    part.transform = { ...workplaneTransform(p.settings.workplane, [x, 0, 0]), mirror: part.transform.mirror };
    return part.kind === 'stamp' ? part : { ...part, stampId };
  });
  store.transact(`Add ${base}`, (d) => {
    for (const n of added) {
      d.nodes[n.id] = n;
      d.rootIds.push(n.id);
    }
  });
  const idOf = (kind: Part['kind']) => added.find((n) => n.kind === kind)?.id ?? null;
  return { stampId, cutterId: idOf('cutter'), handleId: idOf('handle') };
}
