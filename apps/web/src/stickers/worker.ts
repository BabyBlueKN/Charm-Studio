import { zipSync, strToU8 } from 'fflate';
import type { Raster } from '@charm-studio/contours';
import { stickerItem, stickerPresets } from '@charm-studio/defaults';
import { pixels, readJob, size, slug, stem, type Item, type Job, type Move, type Stroke } from './model';
import { extract, manual, resize } from './pixels';
import { pdf, png, svg } from './formats';
import { contours, nest, type Page, type Shape } from './geometry';
import { processEdit,provenance,rasterOf,unpack,type Operation } from './editing';
import { inspect,sampleBackground } from './quality';
import { route,type Settings } from './providers';
import { applyTasks,type Task,type Interpreter } from './instructions';
import { validTask,type Provenance } from './model';
import { papers } from '@charm-studio/defaults';

type Action = 'preview' | 'proof' | 'sheets' | 'png' | 'pdf' | 'svg' | 'archive' | 'save' | 'open' | 'add' | 'correct';
export interface Request {
  action: Action|'recover'|'process'|'tasks'|'interpret'|'blank';
  instruction?:string;
  interpretation?:Provenance;
  operation?:Operation;
  settings?:Settings;
  tasks?:Task[];
  job: Job;
  id?: number;
  ref?: number;
  stroke?: Stroke;
  page?: number;
  file?: File;
  move?: Move;
}
export interface Result {
  proposal?:{tasks:Task[];record:Provenance};
  detection?:Awaited<ReturnType<typeof processEdit>>['detection'];
  checks?:ReturnType<typeof inspect>;
  comparison?:{source:string;raw?:string;overlay?:string;final:string;width:number;height:number};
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

const controller=new AbortController();
async function run({ action,job,id,ref,stroke,page = 0,file,move,operation,settings,tasks,instruction,interpretation }: Request): Promise<Result> {
  if (action === 'open') return { job: readJob(await file!.text()) };
  const json = JSON.stringify(job);
  if (action==='recover') return {job:readJob(json)};
  readJob(json);
  if (action === 'save') return { file: { name: 'project.json',data: strToU8(JSON.stringify({ ...job,provider: manual.id })) } };
  const item = job.items.find(i => i.id === id);
  if(action==='blank') {
    const width=1024,height=1024;
    const url=urlFor(await png({width,height,data:new Uint8Array(width*height*4).fill(255)}));
    job.references.push({name:'Blank canvas',url});
    return run({action:'add',job,ref:job.references.length-1,stroke:{mode:'add',points:[[0,0]],tolerance:0}});
  }
  if(action==='interpret') {
    let record:Provenance;
    const interpreter:Interpreter={async propose(prompt) {
      const image={width:1,height:1,data:new Uint8Array(4)},mask=new Uint8Array(1);
      const params={mode:'instructions',seed:1,prompt};
      const answer=await route(settings!,{capability:'understand',params,image,mask},controller.signal);
      record=await provenance(image,mask,answer.provider,answer,params,'');
      const list:Task[]=JSON.parse(answer.text!);
      if(!Array.isArray(list)||!list.length||list.length>100||!list.every(t=>validTask(t)
        && (t.kind!=='preset'||stickerPresets.some(p=>p.name===t.name))
        && (t.kind!=='arrange'||Object.hasOwn(papers,t.paper)))) throw Error('Invalid proposal. Use the rule parser.');
      return list;
    }};
    return {proposal:{tasks:await interpreter.propose(instruction!),record:record!}};
  }
  if(action==='tasks') return {job:readJob(JSON.stringify({...applyTasks(job,tasks!),interpretation}))};
  if (action === 'process'||action === 'add' || action === 'correct' || action === 'preview' || action === 'proof' || action === 'png') {
    const index = action === 'add' ? ref! : item!.ref;
    const source = await decode(job.references[index]!.url);
    if (action === 'correct') item!.strokes.push(stroke!);
    const { raster:native,x,y,mask } = await extract(source,action === 'add' ? [stroke!] : item!.strokes);
    if(action==='process'&&item) {
      const result=await processEdit(item,native,operation!,settings!,controller.signal);
      if(result.item) { Object.assign(item,result.item); return {job}; }
      return {detection:result.detection};
    }
    if (action === 'correct' && item) {
      if (item.locked) Object.assign(item,size(native.width,native.height,'longest',Math.max(item.width,item.height),true));
      delete item.versions;
      delete item.selected;
      delete item.final;
      item.approved = false;
      item.revision++;
      return { job };
    }
    if (action === 'add') {
      job.items.push({ id: job.next, name: 'Decoration '+job.next++, ref: index, strokes: [stroke!],
        ...size(native.width,native.height,'longest',stickerItem.longest,true), locked: true,
        quantity: stickerItem.quantity, rotation: stickerItem.rotation, dpi: stickerItem.dpi,
        preset: { ...stickerPresets[0]! }, approved: false, revision: 1 });
      return { job };
    }
    const v=item!.versions?.[item!.selected??-1];
    const raster=v?rasterOf(v):native;
    if (action === 'png') return { file: { name: (item!.approved?'':'draft-')+stem(item!)+'.png',data: await output(raster,item!) } };
    const background=sampleBackground(source,mask);
    let overlay;
    if(v) {
      const data=new Uint8Array(v.width*v.height*4);
      unpack(v.inferred,v.width*v.height).forEach((a,i)=>{if(a)data.set([255,30,150,140],4*i);});
      overlay=urlFor(await png({width:v.width,height:v.height,data}));
    }
    const url=urlFor(await png(raster));
    const exportWidth=pixels(item!.width,item!.dpi),exportHeight=pixels(item!.height,item!.dpi);
    const renderExport=action==='preview'&&item!.dpi&&exportWidth*exportHeight<=4000000
      && Math.max(exportWidth,exportHeight)<=32768;
    return { preview: { url,width: raster.width,height: raster.height,x,y },
      comparison:{source:v?urlFor(await png(native)):url,width:native.width,height:native.height,
        raw:v?.raw?urlFor(await png(rasterOf(v,true))):v?url:undefined,overlay,final:renderExport?urlFor(await output(raster,item!)):url},
      checks:inspect(native,raster,item!,{...v,background}),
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
      const { raster:native,mask } = await extract(source,i.strokes);
      const final=i.versions?.[i.final??-1];
      const raster=final?rasterOf(final):native;
      if (archive) {
        const data = new Uint8Array(mask.length*4);
        mask.forEach((v,j) => { data.fill(v,4*j,4*j+3); data[4*j+3] = 255; });
        tree[root+'Masks/'+stem(i)+'.png'] = await png({ width: source.width,height: source.height,data });
        tree[root+'Extracted/'+stem(i)+'.png'] = await png(native);
        for(const [n,v] of (i.versions??[]).entries())
          tree[root+'Reconstructed/'+stem(i)+'-v'+(n+1)+'.png']=await png(rasterOf(v));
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
  if(!data) { controller.abort(); return; }
  void run(data).then(result => self.postMessage(result)).catch(error => self.postMessage({ error: String(error) }));
};
