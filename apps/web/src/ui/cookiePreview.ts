/**
 * Cookie preview: a display-only cookie next to each cutter, cut by the cutter and pressed by its
 * stamp. Outlines come from the kernel worker (2D, cached per stamp edit); the viewport extrudes
 * them. Not a document node, so it is never saved, arranged or exported.
 */
import { useEffect, useMemo, useState } from 'react';
import { placeParts, plateRect, type PartFootprint } from '@charm-studio/catalog';
import { cookiePreviewDefaults, printingDefaults } from '@charm-studio/defaults';
import type { Region } from '@charm-studio/contours';
import { isMirrored, defaultCutterSettings, type CutterSettings, type NodeId, type Project, type StampNode, type StampSettings } from '@charm-studio/document';
import type { CookiePreviewRegions, NodeResult } from '@charm-studio/kernel/browser';
import type { CookieView } from '@charm-studio/render';
import { keepCookieInView } from '../state/actions';
import { planInPicture, turned, turnsPicture } from '../state/pictureWay';
import { kernel, useApp, viewportRef } from '../state/app';
import { geometryFor, usePrinting } from '../printing/printing';

// Keep the stamp upright in its own frame. A group reflection reverses the impression too.
// Stable identity lets all views share the worker result even while the group moves.
const reflected = new WeakMap<StampNode, StampNode>();
export function previewStamp(project: Project, stamp: StampNode): StampNode {
  if (!stamp.parentId || !isMirrored(project.nodes, stamp.parentId)) return stamp;
  let copy = reflected.get(stamp);
  if (!copy) {
    const [x, y, z] = stamp.transform.mirror;
    copy = { ...stamp, transform: { ...stamp.transform, mirror: [!x, y, z] } };
    reflected.set(stamp, copy);
  }
  return copy;
}

const cache = new WeakMap<StampNode, Map<string, Promise<CookiePreviewRegions>>>();
/** What the outline of a cookie follows in its cutter. */
const cutKey = (c: CutterSettings) => `${c.standard} ${c.clearanceMm} ${c.cuttingEdgeMm}`;
/** Every edit makes a new stamp object (immutable document), so its identity is the version. */
const versions = new WeakMap<StampNode, number>();
let nextVersion = 1;
const versionOf = (s: StampNode) => versions.get(s) ?? (versions.set(s, nextVersion++), nextVersion - 1);

export function regionsFor(stamp: StampNode, cutter: CutterSettings): Promise<CookiePreviewRegions> {
  let m = cache.get(stamp);
  if (!m) cache.set(stamp, (m = new Map()));
  const key = cutKey(cutter);
  let p = m.get(key);
  if (!p) {
    p = kernel.cookiePreview(stamp, cutter);
    m.set(key, p);
    p.catch(() => m!.delete(key));
  }
  return p;
}

function boundsOf(rs: CookiePreviewRegions['outline']) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rs) for (const [x, y] of r.outer) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/** Cutters to preview: visible, with a stamp, and a current result. */
function cutters(project: Project, results: ReadonlyMap<NodeId, NodeResult>) {
  const out: { id: NodeId; stamp: StampNode; settings: CutterSettings; bounds: NonNullable<NodeResult['bounds']> }[] = [];
  for (const id of project.rootIds) {
    const n = project.nodes[id];
    if (!n || n.kind !== 'cutter' || !n.visible || !n.stampId) continue;
    const st = project.nodes[n.stampId];
    const b = results.get(id)?.bounds;
    if (st?.kind !== 'stamp' || !b) continue;
    out.push({ id, stamp: previewStamp(project, st), settings: n.settings, bounds: b });
  }
  return out;
}

/**
 * Cookies go in free space on the plate (nearest to the spot in front of their cutter), never on
 * top of a part. Display only: the parts themselves never move for a preview. With no free spot
 * the cookie waits just in front of the plate, below its cutter.
 */
function placeOnPlate(project: Project, results: ReadonlyMap<NodeId, NodeResult>, list: { view: CookieView; ob: { x0: number; y0: number; x1: number; y1: number } }[]): void {
  if (!list.length) return;
  const g = geometryFor(project, usePrinting.getState().catalog);
  const parts: PartFootprint[] = [];
  for (const id of project.rootIds) {
    const n = project.nodes[id];
    const b = results.get(id)?.bounds;
    if (n?.visible && b) parts.push({ id, min: [...b.min] as [number, number, number], max: [...b.max] as [number, number, number], extruders: [] });
  }
  const ids = new Set<string>();
  for (const { view, ob } of list) {
    const id = `cookie:${view.id}`;
    ids.add(id);
    const [px, py] = view.position;
    parts.push({ id, min: [ob.x0 + px, ob.y0 + py, 0], max: [ob.x1 + px, ob.y1 + py, view.thicknessMm], extruders: [] });
  }
  const r = placeParts(g, parts, ids, new Set(), { spacingMm: printingDefaults.arrangeSpacingMm, edgeMarginMm: printingDefaults.arrangeEdgeMarginMm, plateCount: project.printing.plates.length });
  for (const m of r.moves) {
    const v = list.find((x) => `cookie:${x.view.id}` === m.id)!.view;
    v.position = [v.position[0] + m.dx, v.position[1] + m.dy, v.position[2]];
  }
  // No room on any plate: in a row just in front of the plates (never over a part).
  const front = plateRect(g, 0).y0 - cookiePreviewDefaults.gapMm;
  let x = -Infinity;
  const waiting = r.noRoom.map((id) => list.find((q) => `cookie:${q.view.id}` === id)!).sort((a, b) => a.view.position[0] + a.ob.x0 - (b.view.position[0] + b.ob.x0));
  for (const c of waiting) {
    const v = c.view, ob = c.ob;
    const wantX = v.position[0];
    const px = Math.max(wantX, x - ob.x0);
    v.position = [px, front - ob.y1, v.position[2]];
    x = px + ob.x1 + printingDefaults.arrangeSpacingMm;
  }
}

/** `always`: whatever is chosen for the 3D view on the computer. */
export function useCookiePreview(hidden: boolean, always = false): void {
  const chosen = useApp((s) => s.cookiePreview), on = (always || chosen) && !hidden;
  const project = useApp((s) => s.project);
  const results = useApp((s) => s.results);
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    if (!on) {
      vp.setCookies([]);
      return;
    }
    let stale = false;
    const d = cookiePreviewDefaults;
    const list = cutters(project, results);
    void Promise.all(
      list.map(async (c) => {
        try {
          const r = await regionsFor(c.stamp, c.settings);
          if (!r.outline.length) return null;
          const ob = boundsOf(r.outline);
          // In front of the cutter (−Y), centred on it in X; moved into free plate space below.
          const position: [number, number, number] = [(c.bounds.min[0] + c.bounds.max[0]) / 2 - (ob.x0 + ob.x1) / 2, c.bounds.min[1] - d.gapMm - ob.y1, 0];
          const view: CookieView = { id: c.id, key: `${c.id}:${versionOf(c.stamp)}:${cutKey(c.settings)}`, outline: r.outline, top: r.top, thin: r.thin, thinColour: d.thinColour, thicknessMm: d.doughThicknessMm, imprintDepthMm: d.imprintDepthMm, colour: d.colour, imprintColour: d.imprintColour, position };
          return { view, ob };
        } catch {
          return null; // the stamp has an error; its cutter shows it
        }
      }),
    ).then((found) => {
      if (stale) return;
      const list = found.filter((v): v is { view: CookieView; ob: ReturnType<typeof boundsOf> } => !!v);
      placeOnPlate(project, results, list);
      viewportRef.current?.setCookies(list.map((x) => x.view));
      keepCookieInView();
    });
    return () => {
      stale = true;
    };
  }, [on, project, results]);
}

type PictureArt = { detail: Region[]; silhouette: Region[]; transform?: StampNode['transform'] } | null;
const standardCutter = defaultCutterSettings();

/**
 * The outline of the cookie a new set will cut, for the start pages: the same 2D boundary the 3D
 * preview uses, from artwork that is not in the project yet. Null until known, or when it cannot
 * be built (the page reports why). It lies round the picture as drawn. `art` and `settings` are compared by identity.
 */
export function useCookieOutline(art: PictureArt, settings: StampSettings | null): Region[] | null {
  const { plan } = useCookiePlan(art, settings, standardCutter, false);
  return useMemo(() => (plan && art && settings ? planInPicture(plan, { settings, transform: art.transform }).outline : null), [plan, art, settings]);
}

/** What a page shows of a cookie. `now`: it is the real one of this very picture. */
export interface Impression { outline: Region[]; pressed: Region[]; now: boolean }

/** The real cookie once it is known. Until then the last one may stay (`last`); without it, and where the cookie cannot be made, the picture itself (`drawn`), turned the way the cookie would show it. */
export function impressionOf(plan: CookiePreviewRegions | null, waiting: boolean, last: CookiePreviewRegions | null, drawn: PictureArt, settings: StampSettings | null): Impression {
  const shown = plan ?? (waiting && drawn ? last : null);
  // Even-odd fill of the cookie minus the high surface shows where the stamp pressed.
  if (shown) return { outline: shown.outline, pressed: [...shown.outline, ...shown.top], now: !!plan };
  if (!drawn) return { outline: [], pressed: [], now: false };
  const way = settings && turnsPicture({ settings, transform: drawn.transform }) ? turned : (rs: Region[]) => rs;
  return { outline: way(drawn.silhouette), pressed: way(drawn.detail), now: false };
}

/** `drawn`: what is there already while `art` waits, or can never be made into a cookie. `keep`: the cookie of the picture before may stay until this one is known; otherwise only that of the same picture with other settings. */
export function useImpression(art: PictureArt, settings: StampSettings | null, drawn: PictureArt = art, keep = false): Impression {
  const { plan, working, found } = useCookiePlan(art, settings, standardCutter, false);
  const waiting = working || !art, last = found && (keep || found.art === art) ? found.plan : null;
  return useMemo(() => impressionOf(plan, waiting, last, drawn, settings), [plan, waiting, last, drawn, settings]);
}

/** The picture canvas waits for the real edge and lip before drawing the cutter. They lie round the picture as drawn. `working`: they are still being worked out. */
export function usePictureCookie(art: PictureArt, settings: StampSettings, showCutter: boolean, cutter = standardCutter) {
  const { plan: cookie, working } = useCookiePlan(art, settings, cutter, showCutter), transform = art?.transform;
  const plan = useMemo(() => cookie && planInPicture(cookie, { settings, transform }), [cookie, settings, transform]);
  return useMemo(() => ({
    outline: plan?.outline ?? null,
    growMm: settings.backingClearanceMm + cutter.clearanceMm,
    cutter: plan?.cutter ?? null,
    working: showCutter && working,
  }), [plan, working, showCutter, settings, cutter]);
}

/** The last answer, and what it was for. `plan` is null when it could not be made. */
export interface FoundPlan { art: object; settings: object; cutter: CutterSettings; withCutter: boolean; plan: CookiePreviewRegions | null }

/** An answer to an older question does not count; one that failed is no longer worked on. */
export function planNow(found: FoundPlan | null, art: PictureArt, settings: StampSettings | null, cutter: CutterSettings, withCutter: boolean): { plan: CookiePreviewRegions | null; working: boolean } {
  if (found && found.art === art && found.settings === settings && found.cutter === cutter && found.withCutter === withCutter) return { plan: found.plan, working: false };
  return { plan: null, working: !!art?.detail.length && !!settings };
}

function useCookiePlan(art: PictureArt, settings: StampSettings | null, cutter: CutterSettings, withCutter: boolean) {
  const [found, setFound] = useState<FoundPlan | null>(null);
  useEffect(() => {
    if (!art || !settings || !art.detail.length) return;
    let live = true;
    const { transform, ...picture } = art;
    const artwork = { ...picture, source: null, text: null };
    void kernel.cookiePreview({ kind: 'stamp', artwork, settings, transform } as StampNode, cutter, withCutter).then((r) => r, () => null).then((plan) => {
      if (live) setFound({ art, settings, cutter, withCutter, plan });
    });
    return () => { live = false; };
  }, [art, settings, cutter, withCutter]);
  return { ...planNow(found, art, settings, cutter, withCutter), found };
}
