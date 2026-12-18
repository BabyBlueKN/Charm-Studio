import type { Raster } from '@charm-studio/contours';
import type { Stroke } from './model';

export interface SegmentationProvider {
  id: string;
  select(source: Raster, stroke: Stroke): Promise<Uint8Array>;
}

// Four scan lines per pixel, with exact horizontal coverage at each sample.
function polygon(w: number, h: number, { points }: Stroke) {
  const coverage = new Float32Array(w * h);
  for (let row = 0; row < h * 4; row++) {
    const y = (row + 0.5) / 4;
    const xs: number[] = [];
    for (let j = 0; j < points.length; j++) {
      const [a,b] = points[j]!, [c,d] = points[(j + 1) % points.length]!;
      if ((b > y) !== (d > y)) xs.push(a + (y - b) * (c - a) / (d - b));
    }
    xs.sort((a,b) => a - b);
    for (let k = 1; k < xs.length; k += 2) {
      const l = Math.max(0,xs[k - 1]!), r = Math.min(w,xs[k]!);
      for (let x = Math.floor(l); x < r; x++) {
        const i = (row >> 2) * w + x;
        coverage[i] = coverage[i]! + (Math.min(x + 1,r) - Math.max(x,l)) / 4;
      }
    }
  }
  return Uint8Array.from(coverage, c => Math.round(c * 255));
}

export const manual: SegmentationProvider = {
  id: 'connected-rgba-lasso-v1',
  async select({ width: w, height: h, data }, stroke) {
    if (stroke.points.length >= 3) return polygon(w,h,stroke);
    const [x,y] = stroke.points[0]!;
    const seed = Math.floor(y) * w + Math.floor(x);
    if (x < 0 || y < 0 || x >= w || y >= h || !data[4 * seed + 3]) throw new Error('Click inside visible artwork.');
    const mask = new Uint8Array(w * h);
    const queue = new Uint32Array(w * h);
    let end = 0;
    function visit(i: number) {
      if (mask[i] || !data[4*i+3]) return;
      for (let c = 0; c < 3; c++) {
        if (Math.abs(data[4*i+c]! - data[4*seed+c]!) > stroke.tolerance) return;
      }
      mask[i] = 255;
      queue[end++] = i;
    }
    visit(seed);
    for (let j = 0; j < end; j++) {
      const i = queue[j]!;
      if (i % w) visit(i-1);
      if (i % w < w-1) visit(i+1);
      if (i >= w) visit(i-w);
      if (i+w < w*h) visit(i+w);
    }
    return mask;
  },
};

export async function extract(source: Raster, strokes: Stroke[], provider = manual) {
  const { width: w, height: h, data } = source;
  const mask = new Uint8Array(w*h);
  for (const stroke of strokes) {
    const layer = await provider.select(source,stroke);
    if (layer.length !== mask.length) throw new Error('Mask dimensions do not match.');
    for (let i = 0; i < mask.length; i++) {
      mask[i] = stroke.mode === 'add' ? Math.max(mask[i]!,layer[i]!) : Math.min(mask[i]!,255-layer[i]!);
    }
  }
  let x = w, y = h, right = 0, bottom = 0;
  for (let i = 0; i < mask.length; i++) {
    if (Math.round(data[4*i+3]! * mask[i]! / 255) === 0) continue;
    const u = i % w, v = Math.floor(i/w);
    x = Math.min(x,u);
    y = Math.min(y,v);
    right = Math.max(right,u+1);
    bottom = Math.max(bottom,v+1);
  }
  if (right <= x) throw new Error('Empty selection. Undo or select a visible region.');
  const width = right-x, height = bottom-y;
  const rgba = new Uint8Array(width*height*4);
  for (let j = 0; j < width*height; j++) {
    const i = (y+Math.floor(j/width))*w+x+j%width;
    const alpha = Math.round(data[4*i+3]! * mask[i]! / 255);
    if (alpha) {
      rgba[4*j] = data[4*i]!;
      rgba[4*j+1] = data[4*i+1]!;
      rgba[4*j+2] = data[4*i+2]!;
      rgba[4*j+3] = alpha;
    }
  }
  return { raster: { width,height,data: rgba }, mask, x,y };
}

// Interpolate premultiplied channels so transparent RGB cannot create fringes.
export function resize(src: Raster, width: number, height: number): Raster {
  if (width === src.width && height === src.height) return src;
  if (width * height > 40_000_000 || width > 32768 || height > 32768) throw new Error('Output too large. Reduce DPI or choose native.');
  const data = new Uint8ClampedArray(width*height*4);
  for (let y = 0; y < height; y++) {
    const v = Math.max(0,(y+0.5)*src.height/height-0.5);
    const t = Math.floor(v), fy = v-t;
    for (let x = 0; x < width; x++) {
      const u = Math.max(0,(x+0.5)*src.width/width-0.5);
      const l = Math.floor(u), fx = u-l;
      let r = 0, g = 0, b = 0, a = 0;
      for (let k = 0; k < 4; k++) {
        const i = 4*(Math.min(t+(k>>1),src.height-1)*src.width+Math.min(l+(k&1),src.width-1));
        const weight = (k&1 ? fx : 1-fx)*(k&2 ? fy : 1-fy)*src.data[i+3]!;
        a += weight;
        r += weight*src.data[i]!;
        g += weight*src.data[i+1]!;
        b += weight*src.data[i+2]!;
      }
      const i = (y*width+x)*4;
      data[i+3] = a;
      if (data[i+3]) {
        data[i] = r/a;
        data[i+1] = g/a;
        data[i+2] = b/a;
      }
    }
  }
  return { width,height,data };
}
