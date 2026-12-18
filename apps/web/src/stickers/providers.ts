import { GpuUnconfirmed,maxGpuBytes,gpuDefaults,postGpu,runPod,type GpuJob,type GpuSettings,type GpuUsage,type Gateway } from '@charm-studio/core';
import { deflateSync,inflateSync } from 'fflate';
import type { Raster } from '@charm-studio/contours';
import type { Zone } from './model';
import { parseInstructions } from './instructions';

export const capabilities = ['segment','matte','inpaint','edit','upscale','ocr','generate','understand'] as const;
export type Capability = typeof capabilities[number];
export const names = ['mock','runpod','remote-http','comfyui','cloud'] as const;
export type Name = typeof names[number];
export type Settings = {
  allow:boolean;
  gpu?:GpuSettings;
  routes:Partial<Record<Capability,Name[]>>;
  endpoints:Partial<Record<Name,Gateway>>;
};
export const offline = ():Settings=>({allow:false,gpu:gpuDefaults(),routes:{},endpoints:{}});
export type Params = { prompt:string; seed:number; scale?:2|4; mode:string };
export type Input = { capability:Capability; image:Raster; mask:Uint8Array; params:Params; urls?:{rgba:string;mask:string} };
export type Answer = { usage?:GpuUsage; model:string; revision:string; image?:Raster; text?:string; box?:Zone & {angle?:number}; confidence?:number };
export interface Provider {
  name:Name;
  capabilities:readonly Capability[];
  run(input:Input,signal:AbortSignal):Promise<Answer>;
}

export const mock:Provider = {
  name:'mock',capabilities,
  async run({image,mask,params,capability}) {
    const info = {model:'fixture',revision:'1',confidence:0.5};
    const {width:w,height:h} = image;
    if (capability==='ocr') return {...info,text:'Melissa',box:{x:w*.1,y:h*.25,width:w*.8,height:h*.5,angle:0}};
    if (capability==='understand') return {...info,text:JSON.stringify(parseInstructions(params.prompt).tasks)};
    const k = params.scale ?? 1;
    const width=w*k,height=h*k,data=new Uint8Array(width*height*4);
    for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
      const i=Math.floor(y/k)*w+Math.floor(x/k), j=4*(y*width+x);
      for (let c=0;c<4;c++) data[j+c]=image.data[4*i+c]!;
      if (!mask[i] || capability==='upscale') continue;
      if (capability==='segment'||capability==='matte') data[j+3]=Math.min(data[j+3]!,mask[i]!,
        x===0||y===0||x===width-1||y===height-1?capability==='segment'?0:128:255);
      else data.set([(x+params.seed*71)%256,(y+81)%256,168,
        capability==='generate' && Math.hypot((x+.5)/w-.5,(y+.5)/h-.5)>.49?0:255],j);
    }
    return {...info,image:{width,height,data}};
  },
};

// Immutable gateway templates. The server resolves only these operation IDs.
const workflows = {
  inpaint:{version:1,nodes:['LoadImage','VAEEncodeForInpaint','KSampler','VAEDecode','SaveImage']},
  edit:{version:1,nodes:['LoadImage','VAEEncodeForInpaint','KSampler','VAEDecode','SaveImage']},
  generate:{version:1,nodes:['EmptyLatentImage','KSampler','VAEDecode','SaveImage']},
  upscale:{version:1,nodes:['LoadImage','UpscaleModelLoader','ImageUpscaleWithModel','SaveImage']},
} as const;

function descriptor(cap:Capability):GpuJob {
  if(cap==='ocr') return {workload:'ocr',priority:3,vramGB:0};
  if(cap==='upscale') return {workload:'sticker-upscale',priority:1,vramGB:6};
  return {workload:'sticker-edit',priority:2,vramGB:({segment:8,matte:2,inpaint:4,edit:48,generate:48,understand:24})[cap]};
}

type Metadata=Omit<Answer,'image'|'usage'> & {refused?:boolean};
function decode(meta:Metadata,input:Input,rgba?:Raster['data']):Answer {
  const {image,capability,params}=input;
  if (!meta || meta.refused || typeof meta.model!=='string' || !meta.model ||
    typeof meta.revision!=='string' || !meta.revision) throw Error('Invalid result');
  const info={model:meta.model,revision:meta.revision,confidence:typeof meta.confidence==='number'&&meta.confidence>=0&&meta.confidence<=1?meta.confidence:undefined};
  if (capability==='ocr'||capability==='understand') {
    if (typeof meta.text!=='string') throw Error('Missing text');
    const b=meta.box;
    if (b && (![b.x,b.y,b.width,b.height,b.angle??0].every(Number.isFinite) || b.x<0 || b.y<0 ||
      b.width<=0 || b.height<=0 || b.x+b.width>image.width || b.y+b.height>image.height)) throw Error('Invalid box');
    return {...info,text:meta.text,box:b?{x:b.x,y:b.y,width:b.width,height:b.height,angle:b.angle}:undefined};
  }
  const scale=params.scale??1,width=image.width*scale,height=image.height*scale;
  if (!rgba||rgba.length!==width*height*4) throw Error('Invalid image');
  return {...info,image:{width,height,data:rgba}};
}

export function http(name:Exclude<Name,'mock'|'runpod'>,settings:Settings):Provider {
  return {name,capabilities:name==='comfyui'?Object.keys(workflows) as Capability[]:capabilities,
    async run(input,signal) {
      const {capability,image,mask,params}=input;
      const endpoint=settings.endpoints[name];
      if (!settings.allow || !endpoint?.token) throw Error('Remote disabled or missing token.');
      const workflow=name==='comfyui'?workflows[capability as keyof typeof workflows]:undefined;
      if (name==='comfyui' && !workflow) throw Error('Unsupported workflow.');
      const body=new FormData();
      body.set('request',JSON.stringify({version:1,capability,width:image.width,height:image.height,params,workflow}));
      body.set('rgba',new Blob([image.data as BlobPart]));
      body.set('mask',new Blob([mask as BlobPart]));
      const form=await postGpu(endpoint,descriptor(capability),body,signal,['ocr','understand','segment','matte'].includes(capability));
      const rgba=form.get('rgba');
      return decode(JSON.parse(String(form.get('result'))),input,rgba instanceof Blob?new Uint8Array(await rgba.arrayBuffer()):undefined);
    }};
}

function chunks(bytes:Raster['data']) {
  const data=deflateSync(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),{level:1});
  if(data.length>maxGpuBytes*3/4) throw Error('GPU payload exceeds 9 MB. Use signed URLs.');
  const parts:string[]=[];
  for(let i=0;i<data.length;i+=12288) parts.push(btoa(String.fromCharCode(...data.subarray(i,i+12288))));
  return parts;
}
type Output=Metadata & {rgba?:string[]};
export function serverless(settings:Settings):Provider {
  return {name:'runpod',capabilities,async run(input,signal){
    const {image,mask,capability,params,urls}=input;
    if(!settings.allow||!settings.gpu) throw Error('Remote disabled');
    if(urls && ![urls.rgba,urls.mask].every(s=>new URL(s).protocol==='https:')) throw Error('HTTPS required');
    const payload={version:1,capability,width:image.width,height:image.height,params,
      ...(urls?{urls}:{rgba:chunks(image.data),mask:chunks(mask)})};
    const {output,usage}=await runPod<Output>(settings.gpu,descriptor(capability),payload,signal);
    const length=image.width*image.height*4*(params.scale??1)**2;
    let data;
    if(output?.rgba) {
      if(!Array.isArray(output.rgba)||!output.rgba.every(s=>typeof s==='string'&&s.length<=16384)) throw Error('Invalid chunks');
      const compressed=Uint8Array.from(atob(output.rgba.join('')),c=>c.charCodeAt(0));
      data=inflateSync(compressed,{out:new Uint8Array(length+1)});
    }
    return {...decode(output,input,data),usage};
  }};
}

export async function route(settings:Settings,input:Input,signal=new AbortController().signal,
  providers:Provider[]=[mock,serverless(settings),http('remote-http',settings),http('comfyui',settings),http('cloud',settings)]) {
  const failed:Name[]=[];
  for (const name of settings.routes[input.capability]??['mock']) {
    const provider=providers.find(p=>p.name===name && p.capabilities.includes(input.capability));
    if (!provider || name!=='mock' && !settings.allow) continue;
    signal.throwIfAborted();
    try {
      const answer=await provider.run(input,signal);
      signal.throwIfAborted();
      const secrets=[settings.gpu?.key,...Object.values(settings.endpoints).map(e=>e?.token)];
      const metadata=[answer.model,answer.revision,answer.text];
      if (secrets.some(s=>s&&metadata.some(value=>value?.includes(s)))) throw Error('Unsafe response');
      return {...answer,provider:name,failed};
    } catch (error) {
      if(error instanceof GpuUnconfirmed) throw error;
      if(error instanceof Error && error.message.startsWith('GPU payload') && settings.routes[input.capability]?.length===1) throw error;
      signal.throwIfAborted();
      failed.push(name);
    }
  }
  throw Error('No result. Check consent, HTTPS and credentials, choose another provider, or use exact extraction or local text.');
}
