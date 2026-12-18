import type { Raster, Region } from '@charm-studio/contours';
import type { Page } from './geometry';
import type { Sheet } from './model';

const bytes = (s: string) => new TextEncoder().encode(s);
function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n,p) => n+p.length,0));
  let pos = 0;
  for (const p of parts) {
    out.set(p,pos);
    pos += p.length;
  }
  return out;
}
async function deflate(data: Uint8Array) {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
function word(n: number) {
  const data = new Uint8Array(4);
  new DataView(data.buffer).setUint32(0,n);
  return data;
}
const crcTable = Uint32Array.from({ length: 256 },(_,n) => {
  for (let j = 0; j < 8; j++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  return n;
});
function chunk(tag: string, data: Uint8Array) {
  const payload = join([bytes(tag),data]);
  let crc = -1;
  for (const b of payload) crc = crcTable[(crc ^ b)&255]! ^ (crc >>> 8);
  return join([word(data.length),payload,word(~crc)]);
}
export async function png({ width,height,data }: Raster, dpi = 0) {
  const stride = width*4;
  const rows = new Uint8Array((stride+1)*height);
  for (let y = 0; y < height; y++) rows.set(data.subarray(y*stride,(y+1)*stride),y*(stride+1)+1);
  const ppm = word(Math.round(dpi/0.0254));
  return join([
    Uint8Array.of(137,80,78,71,13,10,26,10),
    chunk('IHDR',join([word(width),word(height),Uint8Array.of(8,6,0,0,0)])),
    chunk('sRGB',Uint8Array.of(0)),
    ...(dpi ? [chunk('pHYs',join([ppm,ppm,Uint8Array.of(1)]))] : []),
    chunk('IDAT',await deflate(rows)),chunk('IEND',new Uint8Array()),
  ]);
}

const num = (n: number) => String(+n.toFixed(7));
export function path(rs: Region[], pdf = false) {
  return rs.flatMap(g => [g.outer,...g.holes]).map(r => r.map(([x,y],i) => {
    const xy = num(x)+' '+num(y);
    return pdf ? xy+(i ? ' l' : ' m') : (i ? 'L' : 'M')+xy;
  }).join(' ')+(pdf ? ' h' : 'Z')).join(' ');
}

export function svg(page: Page, { width,height }: Sheet) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">`+
    page.placements.map(p => `<path fill="none" stroke="#000" stroke-width="0.1" d="${path(p.cut)}"/>`).join('')+'</svg>';
}

// One page, reusable RGB image objects with straight alpha soft masks. No cut paths.
export async function pdf(page: Page, sheet: Sheet, images: Map<number,Raster>) {
  const objects: Uint8Array[] = [];
  function stream(dict: string, data: Uint8Array) {
    return join([bytes(`<< ${dict} /Length ${data.length} >>\nstream\n`),data,bytes('\nendstream')]);
  }
  objects.push(bytes('<< /Type /Catalog /Pages 2 0 R >>'),bytes('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),new Uint8Array());
  const refs = new Map<number,number>();
  const scale = 72/25.4, w = num(sheet.width*scale), h = num(sheet.height*scale);
  const commands = [`${num(scale)} 0 0 -${num(scale)} 0 ${h} cm`];
  for (const p of page.placements) {
    if (!refs.has(p.id)) {
      const { width,height,data } = images.get(p.id)!;
      const rgb = new Uint8Array(width*height*3), mask = new Uint8Array(width*height);
      for (let i = 0; i < mask.length; i++) {
        for (let c = 0; c < 3; c++) rgb[3*i+c] = data[4*i+c]!;
        mask[i] = data[4*i+3]!;
      }
      const dict = `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /BitsPerComponent 8 /Filter /FlateDecode`;
      objects.push(stream(dict+' /ColorSpace /DeviceGray',await deflate(mask)));
      objects.push(stream(dict+` /ColorSpace /DeviceRGB /SMask ${objects.length} 0 R`,await deflate(rgb)));
      refs.set(p.id,objects.length);
    }
    const ink = p.bleed.length ? p.bleed : p.border;
    if (ink.length) {
      const color = [1,3,5].map(i => num(parseInt(p.color.slice(i,i+2),16)/255)).join(' ');
      commands.push(color+' rg',path(ink,true)+' f*');
    }
    const a = p.angle*Math.PI/180, c = Math.cos(a), s = Math.sin(a);
    const matrix = [c*p.width,s*p.width,s*p.height,-c*p.height,p.x-s*p.height,p.y+c*p.height];
    commands.push(`q ${matrix.map(num).join(' ')} cm /I${p.id} Do Q`);
  }
  objects.push(stream('',bytes(commands.join('\n'))));
  const resources = Array.from(refs,([id,n]) => `/I${id} ${n} 0 R`).join(' ');
  objects[2] = bytes(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << ${resources} >> >> /Contents ${objects.length} 0 R >>`);
  const chunks = [bytes('%PDF-1.4\n%ÿÿÿÿ\n')];
  let length = Number(chunks[0]!.length);
  const xref = ['0000000000 65535 f '];
  objects.forEach((body,i) => {
    xref.push(String(length).padStart(10,'0')+' 00000 n ');
    const object = join([bytes(`${i+1} 0 obj\n`),body,bytes('\nendobj\n')]);
    chunks.push(object);
    length += object.length;
  });
  chunks.push(bytes(`xref\n0 ${xref.length}\n${xref.join('\n')}\ntrailer\n<< /Size ${xref.length} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
  return join(chunks);
}
