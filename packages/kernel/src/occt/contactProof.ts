import { bounds, difference, mapRegions, silhouetteCutter, stampBacking, union,
  type Region, type Ring } from '@charm-studio/contours';
import type { CutterNode, StampNode } from '@charm-studio/document';
import { stampContactFaces, stampParams } from './stampNodes';

function path(regions: Region[]) {
  return regions.flatMap(r => [r.outer,...r.holes]).map(ring =>
    'M' + ring.map(([x,y]) => x + ',' + y).join('L') + 'Z').join('');
}

function span(regions: Region[]) {
  const box = bounds(regions);
  if (!box) throw new Error('Missing review geometry.');
  const [x,y] = box.min;
  const w = box.max[0] - x, h = box.max[1] - y;
  return { viewBox: [x,y,w,h].join(' '), longestMm: Math.max(w,h) };
}

/** Read the terminal polygons of the same exact CAD face set used to construct the solid.
 * This local-coordinate proof does not verify downstream mesh or machine transforms. */
export function contactProof(stamp: StampNode, cutters: CutterNode[]) {
  const built = stampContactFaces(stamp);
  const p = stampParams(stamp.settings);
  const z = p.backingMm + (p.mode === 'deboss' ? p.detailMm : -p.detailMm);
  const xy = (ring: [number,number,number][]): Ring => ring.map(([x,y]) => [x,y]);
  const face = built.faces.filter(f => f.outer.every(v => v[2] === z))
    .map(f => ({ outer: xy(f.outer), holes: f.holes.map(xy) }));
  if (!face.length) throw new Error('No contact polygons at the requested height.');
  const master = union(stamp.artwork.detail, []);
  const impression = mapRegions(face, ([x,y]) => [-x,y], true);
  const registered = p.mirror && !difference(master,impression).length && !difference(impression,master).length;
  const body = stampBacking(stamp.artwork.detail, stamp.artwork.silhouette, p);
  const frame = span(body);
  return {
    id: stamp.id, name: stamp.name, mode: p.mode, standard: stamp.settings.standard, registered,
    backing: path(body), face: path(face), ...frame,
    warnings: built.issues.filter(i => i.severity !== 'info').map(i => i.message),
    cutters: cutters.map(c => {
      if (c.stampId !== stamp.id) throw new Error('Mismatched cutter and stamp.');
      const cut = silhouetteCutter(body,c.settings);
      const issue = cut.issues.find(i => i.severity === 'error');
      if (issue) throw new Error(issue.message);
      return { id: c.id, name: c.name, standard: c.settings.standard, boreMm: span(cut.inner).longestMm,
        clearanceMm: cut.clearanceMeasuredMm, heightMm: c.settings.heightMm, ...span(cut.lip),
        section: path(cut.lip) + path(cut.inner) };
    }),
  };
}
