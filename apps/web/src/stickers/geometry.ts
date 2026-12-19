import {
  bounds, intersection, mapRegions, marchingSquares, normalize, offset, opening, rect, regionArea,
  ringsToRegions, simplify, totalArea, union, validateRegions,
  type Raster, type Region, type Ring, type Vec2,
} from '@charm-studio/contours';
import { findPosition, rotate, type Obstacle } from './search';
import type { Item, Move, Sheet } from './model';

// Fit a quadratic at each corner. Sample that same curve for both validation and the blade path.
export function rounded(ring: Ring, radius: number): Ring {
  if (!radius) return ring;
  const result: Ring = [];
  ring.forEach(([x,y],i) => {
    function toward([a,b]: Vec2): Vec2 {
      const f = Math.min(0.45,radius / Math.hypot(a-x,b-y));
      return [(a-x)*f,(b-y)*f];
    }
    const [a,b] = toward(ring[(i+ring.length-1)%ring.length]!);
    const [c,d] = toward(ring[(i+1)%ring.length]!);
    const steps = Math.max(2, Math.ceil(Math.sqrt(Math.max(Math.hypot(a,b),Math.hypot(c,d))/0.02)));
    for (let j = 0; j <= steps; j++) {
      const t = j/steps, u = (1-t)**2;
      result.push([x+a*u+c*t*t,y+b*u+d*t*t]);
    }
  });
  return result;
}

export function contours(image: Raster, item: Item) {
  const { width, height, preset: p } = item;
  const alpha = new Uint8Array(image.width * image.height);
  for (let i = 0; i < alpha.length; i++) alpha[i] = image.data[4*i+3]!;
  function trace(level: number) {
    return ringsToRegions(marchingSquares(alpha,image.width,image.height,level).map(r =>
      r.map(([x,y]): Vec2 => [x*width/image.width,y*height/image.height])));
  }
  const art = trace(127.5);
  const ink = trace(0.5);
  const border = p.border ? offset(art,p.border) : [];
  const bleed = p.bleed ? offset(art,p.border+p.bleed) : [];
  let cut = art.filter(g => regionArea(g) >= p.minArea);
  if (!p.holes) cut = normalize(cut.map(g => ({ outer: g.outer, holes: [] })));
  if (p.smoothing) {
    cut = simplify(cut,p.smoothing);
    const fit = (r: Ring) => rounded(r,p.smoothing);
    cut = normalize(cut.map(g => ({ outer: fit(g.outer), holes: g.holes.map(fit) })));
  }
  cut = offset(cut,p.border+p.offset);
  if (p.minWidth) cut = opening(cut,p.minWidth/2);
  const report = validateRegions(cut);
  if (!cut.length || !report.valid || report.touchings) throw new Error(`${item.name} has empty, crossing or touching cuts. Check mask and offsets.`);
  // Include even faint ink and rejected cut islands. Never place another copy inside a hole.
  const footprint = normalize(union(union(ink,cut),bleed.length ? bleed : border)
    .map(g => ({ outer: g.outer, holes: [] })));
  return { art, border, bleed, cut, footprint };
}

export type Shape = ReturnType<typeof contours> & { item: Item };
export type Placement = {
  id: number; x: number; y: number; angle: number; width: number; height: number;
  color: string; border: Region[]; bleed: Region[]; cut: Region[];
};
export type Page = { placements: Placement[]; utilisation: number; group: string };
type WorkingPage = Page & { obstacles: Obstacle[] };

const shift = (x: number,y: number) => ([a,b]: Vec2): Vec2 => [a+x,b+y];

function place(shape: Shape, sheet: Sheet, page: WorkingPage, angle: number) {
  const { item } = shape;
  const turn = rotate(angle);
  const rotated = mapRegions(shape.footprint,turn);
  const obstacles = page.obstacles.map(o => {
    const gap = Math.max(o.spacing,item.preset.spacing);
    const regions = gap ? offset(o.regions,gap+0.003) : o.regions;
    return { regions, box: bounds(regions)! };
  });
  const position = findPosition(rotated,bounds(rotated)!,sheet,obstacles);
  if (!position) return false;
  const { x,y } = position;
  const translate = shift(x,y);
  const regions = mapRegions(rotated,translate);
  if (obstacles.some(o => intersection(regions,o.regions).length)) {
    throw new Error('Insufficient clearance after rounding. Increase spacing.');
  }
  const move = (rs: Region[]) => mapRegions(rs,v => translate(turn(v)));
  const cut = move(shape.cut);
  page.placements.push({ id: item.id, x,y,angle,width: item.width,height: item.height,
    color: item.preset.color, cut,border: move(shape.border),bleed: move(shape.bleed) });
  page.utilisation += totalArea(cut)*100/(sheet.width*sheet.height);
  page.obstacles.push({ box: bounds(regions)!,regions,spacing: item.preset.spacing });
  return true;
}

function applyMoves(pages: WorkingPage[],sheet: Sheet,moves: Move[]) {
  for (const m of moves) {
    const page = pages[m.page];
    const p = page?.placements[m.index];
    if (!page || !p || p.id !== m.id) throw new Error('Placement has changed. Repack the sheets.');
    const translate = shift(m.x-p.x,m.y-p.y);
    const obstacle = page.obstacles[sheet.zones.length+m.index]!;
    obstacle.regions = mapRegions(obstacle.regions,translate);
    obstacle.box = bounds(obstacle.regions)!;
    p.cut = mapRegions(p.cut,translate);
    p.border = mapRegions(p.border,translate);
    p.bleed = mapRegions(p.bleed,translate);
    p.x = m.x;
    p.y = m.y;
  }
  // Validate the final layout together. Replaying edits one at a time could
  // incorrectly reject a copy moved to a space another copy has since vacated.
  for (const m of moves) {
    const obstacles = pages[m.page]!.obstacles;
    const a = obstacles[sheet.zones.length+m.index]!;
    const { min,max } = a.box;
    if (min[0] < sheet.margin || min[1] < sheet.margin || max[0] > sheet.width-sheet.margin
      || max[1] > sheet.height-sheet.margin) throw new Error('Move would cross a sheet margin.');
    for (const b of obstacles) {
      if (a === b) continue;
      const gap = Math.max(a.spacing,b.spacing);
      if (intersection(a.regions,gap ? offset(b.regions,gap+0.003) : b.regions).length) {
        throw new Error('Move would overlap another decoration or a restricted area.');
      }
    }
  }
}

export function nest(shapes: Shape[], sheet: Sheet,moves: Move[] = []): Page[] {
  const pages: WorkingPage[] = [];
  const zones = sheet.zones.map(z => {
    const regions = [rect(z.x,z.y,z.x+z.width,z.y+z.height)];
    return { regions, box: bounds(regions)!, spacing: 0 };
  });
  for (const shape of [...shapes].sort((a,b) => totalArea(b.footprint)-totalArea(a.footprint))) {
    const { item } = shape, p = item.preset;
    const group = JSON.stringify([p.material,p.cut,p.printer,p.setting,p.pressure,p.passes]);
    const tryPage = (page: WorkingPage) => page.group === group && (place(shape,sheet,page,item.rotation)
      || (sheet.rotate && place(shape,sheet,page,item.rotation+90)));
    // A failed page cannot gain space while adding identical copies.
    let first = 0;
    for (let i = 0; i < item.quantity; i++) {
      while (first < pages.length && !tryPage(pages[first]!)) first++;
      if (first < pages.length) continue;
      const page = { group, placements: [], utilisation: 0, obstacles: [...zones] };
      if (!tryPage(page)) throw new Error(`${item.name} cannot fit. Change paper or restrictions. Size was preserved.`);
      pages.push(page);
    }
  }
  applyMoves(pages,sheet,moves);
  return pages.map(({ group,placements,utilisation }) => ({ group,placements,utilisation }));
}
