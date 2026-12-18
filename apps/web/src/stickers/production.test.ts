import { describe, expect, it } from 'vitest';
import { bounds, intersection, offset, rect, validateRegions, type Raster, type Region } from '@charm-studio/contours';
import { stickerSheet, stickerPresets } from '@charm-studio/defaults';
import { contours, nest, type Shape } from './geometry';
import { pixels, readJob, size, type Item, type Job, type Sheet } from './model';
import { extract, resize } from './pixels';
import { pdf, png, svg } from './formats';

const item: Item = {
  id: 1, name: 'Flower', ref: 0, strokes: [{ points: [[0,0]],mode: 'add',tolerance: 0 }],
  approved: true, revision: 1, locked: true, width: 12, height: 10, rotation: 0, quantity: 1, dpi: 300,
  preset: { ...stickerPresets[1]!,smoothing: 0,minArea: 0 },
};
const sheet: Sheet = { ...stickerSheet,zones: [] };
function shape(i: Item, cut: Region[] = [rect(0,0,i.width,i.height)]): Shape {
  return { item: i,art: cut,cut,footprint: cut,bleed: [],border: [] };
}
function raster(): Raster {
  const data = new Uint8Array(12*10*4);
  for (let y = 0; y < 10; y++) for (let x = 0; x < 12; x++) {
    if (x < 9 && !(x >= 2 && x < 6 && y >= 3 && y < 7) || (x === 11 && y === 1)) {
      data.set([128,50,20,255],4*(y*12+x));
    }
  }
  return { width: 12,height: 10,data };
}

describe('photo production',() => {
  it('keeps transparent holes and drops disconnected colour on click',async () => {
    const { raster: r } = await extract(raster(),item.strokes);
    expect(r.width).toBe(9);
    expect(r.data[(9*4+3)*4+3]).toBe(0);
    const out = await png(resize(r,18,20),600);
    expect(new DataView(out.buffer).getUint32(16)).toBe(18);
    expect(out[25]).toBe(6);
  });
  it('converts physical sizes, preserving the other axis when unlocked',() => {
    expect(pixels(63.5,600)).toBe(1500);
    expect(size(12,10,'width',6,false)).toEqual({ width: 6,height: 10 });
    expect(size(12,10,'longest',24,true)).toEqual({ width: 24,height: 20 });
  });
  it('preserves separate islands until filtering and optionally cuts holes',() => {
    const r = raster();
    const a = contours(r,item);
    expect(a.cut).toHaveLength(2);
    expect(a.cut[0]!.holes).toHaveLength(0);
    const b = contours(r,{ ...item,preset: { ...item.preset,holes: true,minArea: 1,smoothing: 0.05,border: 0.3,bleed: 0.4 } });
    expect(b.cut).toHaveLength(1);
    expect(b.cut[0]!.holes).toHaveLength(1);
    expect(bounds(b.bleed)!.min[0]).toBeLessThan(bounds(b.border)!.min[0]);
    expect(validateRegions(b.cut).valid).toBe(true);
    expect(validateRegions([{ outer: [[0,0],[4,4],[4,0],[0,4]],holes: [] }]).crossings).toBeGreaterThan(0);
    expect(() => contours(r,{ ...item,preset: { ...item.preset,offset: -100 } })).toThrow(/empty/);
  });
  it('allows overlapping boxes for compatible disjoint polygons',() => {
    const s = { ...sheet,width: 14,height: 14,margin: 0,rotate: false };
    const triangle: Region = { outer: [[0,0],[10,0],[0,10]],holes: [] };
    const pages = nest([shape(item,[triangle]),shape({ ...item,id: 2,rotation: 180 },[triangle])],s);
    expect(pages).toHaveLength(1);
    const [a,b] = pages[0]!.placements;
    expect(bounds(a!.cut)!.max[0]).toBeGreaterThan(bounds(b!.cut)!.min[0]);
    expect(intersection(offset(a!.cut,1.99),b!.cut)).toHaveLength(0);
  });
  it('respects restrictions, requested copies, spacing, rotation and exact dimensions',() => {
    const stock = { ...sheet,width: 16,height: 46,margin: 2,zones: [{ x: 0,y: 0,width: 16,height: 5 }] };
    const i = { ...item,width: 15,height: 10,quantity: 5 };
    const pages = nest([shape(i)],stock);
    expect(pages).toHaveLength(3);
    expect(pages.flatMap(p => p.placements)).toHaveLength(5);
    for (const p of pages) {
      for (const [n,a] of p.placements.entries()) {
        expect(a.angle).toBe(90);
        expect(a.width).toBe(15);
        expect(bounds(a.cut)!.min[1]).toBeGreaterThanOrEqual(7);
        for (const b of p.placements.slice(n+1)) expect(intersection(offset(a.cut,2),b.cut)).toEqual([]);
      }
    }
    expect(() => nest([shape(i)],{ ...stock,rotate: false })).toThrow(/cannot fit/);
  });
  it('separates cut modes and uses the same coordinates for both formats',async () => {
    const pages = nest([shape(item),shape({ ...item,id: 2,preset: stickerPresets[2]! })],sheet);
    expect(pages).toHaveLength(2);
    const page = pages[0]!;
    const file = new TextDecoder().decode(await pdf(page,sheet,new Map([[1,raster()],[2,raster()]])));
    expect(file).toContain('/MediaBox [0 0 612 792]');
    expect(file).toContain('12 0 0 -10 6 16 cm');
    expect(svg(page,sheet)).toContain('width="215.9mm" height="279.4mm" viewBox="0 0 215.9 279.4"');
    expect(svg(page,sheet)).toContain('M6 6');
  });
  it('moves ink and cut together and rejects overlaps and off-page edits',() => {
    const shapes = [shape({ ...item,quantity: 2 })];
    const move = { page: 0,index: 1,id: 1,x: 45,y: 50 };
    const p = nest(shapes,sheet,[move])[0]!.placements[1]!;
    expect([p.x,p.y]).toEqual([45,50]);
    expect(bounds(p.cut)!.min).toEqual([45,50]);
    expect(() => nest(shapes,sheet,[{ ...move,x: 6,y: 6 }])).toThrow(/overlap/);
    expect(() => nest(shapes,sheet,[{ ...move,x: -1 }])).toThrow(/margin/);
  });
  it('reopens v1 recipes and rejects future versions',() => {
    const job: Job = { version: 2,name: 'Cake',customer: 'Test',next: 2,sheet,items: [item],
      references: [{ name: 'test.png',url: 'data:image/png;base64,AAAA' }] };
    expect(readJob(JSON.stringify(job))).toEqual(job);
    expect(readJob(JSON.stringify({...job,version:1}))).toEqual(job);
    expect(() => readJob(JSON.stringify({ ...job,version: 3 }))).toThrow();
  });
});
