import type { Raster } from '@charm-studio/contours';
import type { Zone } from './model';
import { parseInstructions } from './instructions';

export const capabilities = ['segment','matte','inpaint','edit','upscale','ocr','generate','understand'] as const;
export type Capability = typeof capabilities[number];
export const names = ['mock','remote-http','comfyui','cloud'] as const;
export type Name = typeof names[number];
export type Settings = {
  allow:boolean;
  routes:Partial<Record<Capability,Name[]>>;
  endpoints:Partial<Record<Name,{ url:string; token:string }>>;
};
export const offline = ():Settings=>({allow:false,routes:{},endpoints:{}});
export type Params = { prompt:string; seed:number; scale?:2|4; mode:string };
export type Input = { capability:Capability; image:Raster; mask:Uint8Array; params:Params };
export type Answer = { model:string; revision:string; image?:Raster; text?:string; box?:Zone & {angle?:number}; confidence?:number };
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

export function http(name:Exclude<Name,'mock'>,settings:Settings):Provider {
  return {name,capabilities:name==='comfyui'?Object.keys(workflows) as Capability[]:capabilities,
    async run({capability,image,mask,params},signal) {
      const endpoint=settings.endpoints[name];
      if (!settings.allow || !endpoint?.token) throw Error('Remote disabled or missing token.');
      const url=new URL(endpoint.url);
      if (url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname))) throw Error('HTTPS required.');
      const workflow=name==='comfyui'?workflows[capability as keyof typeof workflows]:undefined;
      if (name==='comfyui' && !workflow) throw Error('Unsupported workflow.');
      const body=new FormData();
      body.set('request',JSON.stringify({version:1,capability,width:image.width,height:image.height,params,workflow}));
      body.set('rgba',new Blob([image.data as BlobPart]));
      body.set('mask',new Blob([mask as BlobPart]));
      const attempts=['ocr','understand','segment','matte'].includes(capability)?2:1;
      for (let k=0;k<attempts;k++) {
        const timeout=AbortSignal.timeout(90000);
        const response=await fetch(url,{method:'POST',body,headers:{Authorization:'Bearer '+endpoint.token},
          credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.any([timeout,signal])})
          .catch(()=>undefined);
        if (signal.aborted) throw Error('Cancelled');
        if (!response || [502,503,504].includes(response.status)) continue;
        if (!response.ok) throw Error('Request refused');
        const form=await response.formData();
        const meta=JSON.parse(String(form.get('result')));
        if (!meta || meta.refused || typeof meta.model!=='string' || !meta.model ||
          typeof meta.revision!=='string' || !meta.revision) throw Error('Invalid result');
        const info={model:meta.model,revision:meta.revision,confidence:typeof meta.confidence==='number'?meta.confidence:undefined};
        if (capability==='ocr'||capability==='understand') {
          if (typeof meta.text!=='string') throw Error('Missing text');
          const b=meta.box;
          if (b && (![b.x,b.y,b.width,b.height,b.angle??0].every(Number.isFinite) || b.x<0 || b.y<0 ||
            b.width<=0 || b.height<=0 || b.x+b.width>image.width || b.y+b.height>image.height)) throw Error('Invalid box');
          return {...info,text:meta.text,box:b};
        }
        const rgba=form.get('rgba'),scale=params.scale??1,width=image.width*scale,height=image.height*scale;
        if (!(rgba instanceof Blob) || rgba.size!==width*height*4) throw Error('Invalid image');
        return {...info,image:{width,height,data:new Uint8Array(await rgba.arrayBuffer())}};
      }
      throw Error('Service unavailable');
    }};
}

export async function route(settings:Settings,input:Input,signal=new AbortController().signal,
  providers:Provider[]=[mock,http('remote-http',settings),http('comfyui',settings),http('cloud',settings)]) {
  const failed:Name[]=[];
  for (const name of settings.routes[input.capability]??['mock']) {
    const provider=providers.find(p=>p.name===name && p.capabilities.includes(input.capability));
    if (!provider || name!=='mock' && !settings.allow) continue;
    signal.throwIfAborted();
    try {
      const answer=await provider.run(input,signal);
      signal.throwIfAborted();
      return {...answer,provider:name,failed};
    } catch {
      signal.throwIfAborted();
      failed.push(name);
    }
  }
  throw Error('No result. Check consent, HTTPS and credentials, choose another provider, or use exact extraction or local text.');
}
