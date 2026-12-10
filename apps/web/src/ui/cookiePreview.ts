/**
 * Cookie preview: a display-only cookie next to each cutter, cut by the cutter and pressed by its
 * stamp. Outlines come from the kernel worker (2D, cached per stamp edit); the viewport extrudes
 * them. Not a document node, so it is never saved, arranged or exported.
 */
import { useEffect } from 'react';
import { cookiePreviewDefaults } from '@webcad/defaults';
import type { NodeId, Project, StampNode } from '@webcad/document';
import type { CookiePreviewRegions, NodeResult } from '@webcad/kernel/browser';
import type { CookieView } from '@webcad/render';
import { kernel, useApp, viewportRef } from '../state/app';

const cache = new WeakMap<StampNode, Map<number, Promise<CookiePreviewRegions>>>();
/** Every edit makes a new stamp object (immutable document), so its identity is the version. */
const versions = new WeakMap<StampNode, number>();
let nextVersion = 1;
const versionOf = (s: StampNode) => versions.get(s) ?? (versions.set(s, nextVersion++), nextVersion - 1);

function regionsFor(stamp: StampNode, clearanceMm: number): Promise<CookiePreviewRegions> {
  let m = cache.get(stamp);
  if (!m) cache.set(stamp, (m = new Map()));
  let p = m.get(clearanceMm);
  if (!p) {
    p = kernel.cookiePreview(stamp, clearanceMm);
    m.set(clearanceMm, p);
    p.catch(() => m!.delete(clearanceMm));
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
  const out: { id: NodeId; stamp: StampNode; clearanceMm: number; bounds: NonNullable<NodeResult['bounds']> }[] = [];
  for (const id of project.rootIds) {
    const n = project.nodes[id];
    if (!n || n.kind !== 'cutter' || !n.visible || !n.stampId) continue;
    const st = project.nodes[n.stampId];
    const b = results.get(id)?.bounds;
    if (st?.kind !== 'stamp' || !b) continue;
    out.push({ id, stamp: st, clearanceMm: n.settings.clearanceMm, bounds: b });
  }
  return out;
}

export function useCookiePreview(): void {
  const on = useApp((s) => s.cookiePreview);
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
          const r = await regionsFor(c.stamp, c.clearanceMm);
          if (!r.outline.length) return null;
          const ob = boundsOf(r.outline);
          // In front of the cutter (−Y), centred on it in X.
          const position: [number, number, number] = [(c.bounds.min[0] + c.bounds.max[0]) / 2 - (ob.x0 + ob.x1) / 2, c.bounds.min[1] - d.gapMm - ob.y1, 0];
          const view: CookieView = { id: c.id, key: `${c.id}:${versionOf(c.stamp)}:${c.clearanceMm}`, outline: r.outline, top: r.top, thicknessMm: d.doughThicknessMm, imprintDepthMm: d.imprintDepthMm, colour: d.colour, position };
          return view;
        } catch {
          return null; // the stamp has an error; its cutter shows it
        }
      }),
    ).then((views) => {
      if (!stale) viewportRef.current?.setCookies(views.filter((v): v is CookieView => !!v));
    });
    return () => {
      stale = true;
    };
  }, [on, project, results]);
}
