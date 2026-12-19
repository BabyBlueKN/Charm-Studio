import { zipSync, strToU8 } from 'fflate';
import type { Raster } from '@charm-studio/contours';
import { stickerItem, stickerPresets } from '@charm-studio/defaults';
import { pixels, readJob, size, slug, stem, type Item, type Job, type Move, type Stroke } from './model';
import { extract, manual, resize } from './pixels';
import { pdf, png, svg } from './formats';
import { contours, nest, type Page, type Shape } from './geometry';

type Action = 'preview' | 'proof' | 'sheets' | 'png' | 'pdf' | 'svg' | 'archive' | 'save' | 'open' | 'add' | 'correct';
export interface Request {
  action: Action;
  job: Job;
  id?: number;
  ref?: number;
  stroke?: Stroke;
  page?: number;
  file?: File;
  move?: Move;
}
export interface Result {
  job?: Job;
  error?: string;
  file?: { name: string; data: Uint8Array };
  preview?: { url: string; width: number; height: number; x: number; y: number };
  pages?: Page[];
  images?: Record<number,string>;
  proof?: ReturnType<typeof contours>;
}

function original(url: string) {
  return Uint8Array.from(atob(url.split(',')[1]!),c => c.charCodeAt(0));
}
async function decode(url: string): Promise<Raster> {
  const bitmap = await createImageBitmap(new Blob([original(url)]));
  try {
    const { width,height } = bitmap;
    if (width*height > 24_000_000) throw new Error('Reference exceeds 24 megapixels.');
    const ctx = new OffscreenCanvas(width,height).getContext('2d',{ colorSpace: 'srgb' })!;
    ctx.drawImage(bitmap,0,0);
    return ctx.getImageData(0,0,width,height);
  } finally {
    bitmap.close();
  }
}
const urlFor = (data: Uint8Array) => new FileReaderSync().readAsDataURL(new Blob([data as BlobPart],{ type: 'image/png' }));
const output = (r: Raster,i: Item) => png(i.dpi ? resize(r,pixels(i.width,i.dpi),pixels(i.height,i.dpi)) : r,i.dpi);

async function run({ action,job,id,ref,stroke,page = 0,file,move }: Request): Promise<Result> {
  if (action === 'open') return { job: readJob(await file!.text()) };
  const json = JSON.stringify(job);
  readJob(json);
  if (action === 'save') return { file: { name: 'project.json',data: strToU8(JSON.stringify({ ...job,provider: manual.id })) } };
  const item = job.items.find(i => i.id === id);
  if (action === 'add' || action === 'correct' || action === 'preview' || action === 'proof' || action === 'png') {
    const index = action === 'add' ? ref! : item!.ref;
    const source = await decode(job.references[index]!.url);
    if (action === 'correct') item!.strokes.push(stroke!);
    const { raster,x,y } = await extract(source,action === 'add' ? [stroke!] : item!.strokes);
    if (action === 'correct' && item) {
      if (item.locked) Object.assign(item,size(raster.width,raster.height,'longest',Math.max(item.width,item.height),true));
      item.approved = false;
      item.revision++;
      return { job };
    }
    if (action === 'add') {
      job.items.push({ id: job.next, name: 'Decoration '+job.next++, ref: index, strokes: [stroke!],
        ...size(raster.width,raster.height,'longest',stickerItem.longest,true), locked: true,
        quantity: stickerItem.quantity, rotation: stickerItem.rotation, dpi: stickerItem.dpi,
        preset: { ...stickerPresets[0]! }, approved: false, revision: 1 });
      return { job };
    }
    if (action === 'png') return { file: { name: stem(item!)+'.png',data: await output(raster,item!) } };
    return { preview: { url: urlFor(await png(raster)),width: raster.width,height: raster.height,x,y },
      proof: action === 'proof' ? contours(raster,item!) : undefined };
  }

  const sheet = job.sheet;
  const images = new Map<number,Raster>();
  const previews: Record<number,string> = {};
  const shapes: Shape[] = [];
  const tree: Record<string,Uint8Array> = {};
  const root = `CharmStudio/Projects/${slug(job.customer)}_${slug(job.name)}/`;
  const archive = action === 'archive';
  if (archive) {
    for (const dir of ['References','Masks','Extracted','Reconstructed','Approved','PrintSheets','CutFiles','Calibration']) {
      tree[root+dir+'/'] = new Uint8Array();
    }
    job.references.forEach((r,k) => {
      const ext = r.url.slice(11,r.url.indexOf(';'));
      tree[root+'References/'+(k+1)+'-'+slug(r.name)+'.'+ext] = original(r.url);
    });
  }
  for (const [k,r] of job.references.entries()) {
    const items = job.items.filter(i => i.ref === k && (i.approved || archive));
    if (!items.length) continue;
    const source = await decode(r.url);
    for (const i of items) {
      const { raster,mask } = await extract(source,i.strokes);
      if (archive) {
        const data = new Uint8Array(mask.length*4);
        mask.forEach((v,j) => { data.fill(v,4*j,4*j+3); data[4*j+3] = 255; });
        tree[root+'Masks/'+stem(i)+'.png'] = await png({ width: source.width,height: source.height,data });
        tree[root+'Extracted/'+stem(i)+'.png'] = await png(raster);
        if (i.approved) tree[root+'Approved/'+stem(i)+'.png'] = await output(raster,i);
      }
      if (!i.approved) continue;
      images.set(i.id,raster);
      shapes.push({ item: i,...contours(raster,i) });
      if (action === 'sheets') previews[i.id] = urlFor(await png(raster));
    }
  }
  if (move) job.moves = [...(job.moves ?? []).filter(m => m.page !== move.page || m.index !== move.index),move];
  const pages = nest(shapes,sheet,job.moves);
  if (move) return { job };
  if (action === 'sheets') return { pages,images: previews };
  const basename = (n: number) => 'sheet-'+String(n+1).padStart(3,'0');
  if (archive) {
    tree[root+'project.json'] = strToU8(JSON.stringify({ ...job,provider: manual.id,layout: pages }));
    for (const [n,p] of pages.entries()) {
      tree[root+'PrintSheets/'+basename(n)+'.pdf'] = await pdf(p,sheet,images);
      tree[root+'CutFiles/'+basename(n)+'.svg'] = strToU8(svg(p,sheet));
    }
    return { file: { name: slug(job.name)+'.zip',data: zipSync(tree,{ level: 1 }) } };
  }
  const selected = pages[page];
  if (!selected) throw new Error('Approve artwork and arrange a sheet first.');
  return { file: { name: basename(page)+'.'+action,
    data: action === 'pdf' ? await pdf(selected,sheet,images) : strToU8(svg(selected,sheet)) } };
}

self.onmessage = ({ data }: MessageEvent<Request>) => {
  void run(data).then(result => self.postMessage(result)).catch(error => self.postMessage({ error: String(error) }));
};
