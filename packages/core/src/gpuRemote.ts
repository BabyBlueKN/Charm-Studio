/** Shared by GPU workloads. Keep payload codecs and model selection in the caller. */
export interface GpuJob {
  workload: 'sticker-edit' | 'sticker-upscale' | 'ocr' | 'image-to-3d' | (string & {});
  vramGB: number;
  priority: number;
}
export interface GpuSettings {
  mode: 'direct' | 'proxy';
  endpoint: string;
  endpoints: Record<string,string>;
  key?: string;
  dollarsPerSecond: number;
}
export interface GpuUsage {
  executionMs: number;
  delayMs: number;
  estimatedUSD: number;
}
export interface Gateway { url: string; token: string }
export const gpuDefaults = (): GpuSettings => ({mode:'proxy',endpoint:'',endpoints:{},dollarsPerSecond:0});
export const maxGpuBytes = 9_000_000;

type Entry = { priority:number; start:()=>void };
export class GpuQueue {
  private lanes = new Map<string,{running:number;waiting:Entry[]}>();
  constructor(private limit=1) {
    if (!Number.isSafeInteger(limit)||limit<1) throw Error('Invalid concurrency');
  }
  schedule<T>(endpoint:string,job:GpuJob,signal:AbortSignal,run:()=>Promise<T>):Promise<T> {
    return new Promise((resolve,reject)=>{
      signal.throwIfAborted();
      const lane=this.lanes.get(endpoint)??{running:0,waiting:[] as Entry[]};
      this.lanes.set(endpoint,lane);
      const pump=()=>{
        while (lane.running<this.limit && lane.waiting.length) lane.waiting.shift()!.start();
        if (!lane.running) this.lanes.delete(endpoint);
      };
      const cancel=()=>{
        lane.waiting.splice(lane.waiting.indexOf(entry),1);
        reject(Error('Cancelled'));
      };
      const entry:Entry={priority:job.priority,start:()=>{
        signal.removeEventListener('abort',cancel);
        lane.running++;
        // Serialize the default single-GPU lane across dedicated workers and tabs too.
        const execute=async()=>{
          const locks=globalThis.navigator?.locks;
          if (this.limit===1 && locks) return locks.request('charm-gpu:'+endpoint,{signal},run);
          return run();
        };
        void execute().then(resolve,reject).finally(()=>{ lane.running--; pump(); });
      }};
      signal.addEventListener('abort',cancel,{once:true});
      lane.waiting.push(entry);
      lane.waiting.sort((a,b)=>b.priority-a.priority);
      pump();
    });
  }
}
export const gpuQueue = new GpuQueue();

function pause(ms:number,signal:AbortSignal) {
  return new Promise<void>((resolve,reject)=>{
    signal.throwIfAborted();
    const cancel=()=>{clearTimeout(timer);reject(Error('Cancelled'));};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},ms);
    signal.addEventListener('abort',cancel,{once:true});
  });
}

export class GpuUnconfirmed extends Error {
  constructor(reason='GPU job unconfirmed') { super(reason+'. Check the provider queue before retrying.'); }
}

class GpuRefusal extends Error {
  constructor() { super('GPU request refused'); }
}

const safeId = (s:unknown):s is string => typeof s==='string' && /^[a-zA-Z0-9_-]{1,160}$/.test(s);
const privateFetch = {redirect:'error',referrerPolicy:'no-referrer',credentials:'omit'} as const;
type Options = {short?:boolean; timeoutMs?:number; pollMs?:number; send?:typeof fetch};
export function runPod<T>(settings:GpuSettings,job:GpuJob,payload:unknown,signal:AbortSignal,options:Options={}) {
  const endpoint=settings.endpoints[job.workload]||settings.endpoint;
  return gpuQueue.schedule(endpoint,job,signal,async()=>{
    const direct=settings.mode==='direct';
    if (!safeId(endpoint)||direct&&!settings.key) throw Error('Check GPU settings');
    const rate=settings.dollarsPerSecond;
    if (!Number.isFinite(rate)||rate<0) throw Error('Invalid rate');
    const base=(direct?'https://api.runpod.ai/v2/':'/api/gpu/')+endpoint+'/';
    const idempotencyKey=crypto.randomUUID();
    const {workload,vramGB,priority}=job;
    const body=JSON.stringify({input:{workload,vramGB,priority,task:workload,idempotencyKey,payload}});
    if (new TextEncoder().encode(body).length>maxGpuBytes) throw Error('GPU payload exceeds 9 MB. Use signed URLs.');
    const send=options.send??fetch;
    const deadline=AbortSignal.timeout(options.timeoutMs??900000);
    const active=AbortSignal.any([deadline,signal]);
    const headers:Record<string,string>={'Content-Type':'application/json','Idempotency-Key':idempotencyKey};
    if (direct) headers.Authorization='Bearer '+settings.key;
    const request=async(path:string,method:string,data?:string,stop=active)=>{
      const controller=AbortSignal.timeout(60000);
      const response=await send(base+path,{...privateFetch,credentials:direct?'omit':'same-origin',
        method,headers,body:data,signal:AbortSignal.any([stop,controller])});
      if (!response.ok) {
        if (response.status>=400 && response.status<500) return undefined;
        throw Error('GPU request failed');
      }
      return response;
    };
    // Direct /run has no assumed deduplication guarantee. Only replay through
    // the contracted proxy or retry reads of an already known job.
    async function read(path:string,data?:string) {
      const attempts=data&&direct?1:2;
      for(let i=0;i<attempts;i++) {
        try {
          const res=await request(path,data?'POST':'GET',data);
          if (!res) throw new GpuRefusal();
          return await res.json() as {id:string;status:string;executionTime?:number;delayTime?:number;output:T};
        } catch (error) {
          if (error instanceof GpuRefusal) throw error;
          active.throwIfAborted();
          if(i+1<attempts) await pause(options.pollMs??750,active);
        }
      }
      throw new GpuUnconfirmed();
    }
    let id:string|undefined;
    try {
      let result=await read(options.short?'runsync':'run',body);
      if (!safeId(result?.id)) throw new GpuUnconfirmed();
      id=result.id;
      let delay=options.pollMs??1000;
      for (;;) {
        active.throwIfAborted();
        if (result?.id!==id) throw new GpuUnconfirmed();
        switch(result.status) {
          case 'COMPLETED': {
            const {executionTime:executionMs,delayTime:delayMs}=result;
            const usage:GpuUsage|undefined=typeof executionMs==='number'&&typeof delayMs==='number'
              &&[executionMs,delayMs].every(n=>Number.isFinite(n)&&n>=0)
              ?{executionMs,delayMs,estimatedUSD:executionMs*rate/1000}:undefined;
            return {output:result.output,usage};
          }
          case 'FAILED': case 'CANCELLED': case 'TIMED_OUT': throw Error('GPU job '+result.status);
          case 'IN_QUEUE': case 'IN_PROGRESS': break;
          default: throw new GpuUnconfirmed();
        }
        await pause(delay,active);
        delay=Math.min(10000,Math.ceil(delay*1.6));
        result=await read('status/'+id);
      }
    } catch (error) {
      if (active.aborted) {
        if (id) await request('cancel/'+id,'POST',undefined,AbortSignal.timeout(4000)).catch(()=>undefined);
        // Avoid exposing a fetch error, including its URL, to callers.
        if (!signal.aborted) throw new GpuUnconfirmed('GPU timeout');
        throw Error('Cancelled',{cause:error});
      }
      throw error;
    }
  });
}

/** Authenticated multipart gateway, including persistent Pod proxy URLs. */
export function postGpu(endpoint:Gateway,job:GpuJob,body:FormData,signal:AbortSignal,idempotent:boolean) {
  let url:URL;
  try {url=new URL(endpoint.url);} catch {throw Error('Invalid endpoint');}
  if (url.username||url.password||url.search||url.hash||!endpoint.token||
    url.protocol!=='https:' && !(url.protocol==='http:' && ['localhost','127.0.0.1'].includes(url.hostname)))
    throw Error('Use a trusted HTTPS gateway and token');
  return gpuQueue.schedule(url.origin,job,signal,async()=>{
    const headers={Authorization:'Bearer '+endpoint.token,'Idempotency-Key':crypto.randomUUID()};
    for(let k=0;k<(idempotent?2:1);k++){
      const response=await fetch(url,{...privateFetch,method:'POST',body,headers,
        signal:AbortSignal.any([AbortSignal.timeout(90000),signal])}).catch(()=>undefined);
      signal.throwIfAborted();
      if (!response || [502,503,504].includes(response.status)) continue;
      if (!response.ok) throw Error('Request refused');
      return response.formData();
    }
    throw Error('Service unavailable');
  });
}
