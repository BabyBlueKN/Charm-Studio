import {expect,it,vi} from 'vitest';
import {GpuQueue,gpuDefaults,maxGpuBytes,runPod} from './gpuRemote';

const gpu={...gpuDefaults(),endpoint:'shared',dollarsPerSecond:.002};
const direct={...gpu,mode:'direct' as const,key:'test-private-key'};
const job={workload:'sticker-edit',vramGB:48,priority:2};
const signal=new AbortController().signal;
const reply=(status:string)=>Response.json({status,id:'j-1',executionTime:1500,delayTime:200,output:{value:42}});
const fake=(...states:string[])=>vi.fn(async (_url:RequestInfo|URL,_init?:RequestInit)=>{
  const next=states.shift();
  if(!next) throw Error(direct.key);
  return reply(next);
});

it('polls a cold endpoint through completion and uses workload overrides',async()=>{
  const send=fake('IN_QUEUE','IN_PROGRESS','COMPLETED');
  const result=await runPod({...direct,endpoints:{'sticker-edit':'edit'}},job,{},signal,{send,pollMs:1});
  expect(send.mock.calls.map(([u,o])=>[u,o?.method])).toEqual([
    ['https://api.runpod.ai/v2/edit/run','POST'],
    ['https://api.runpod.ai/v2/edit/status/j-1','GET'],
    ['https://api.runpod.ai/v2/edit/status/j-1','GET']]);
  expect(send.mock.calls[0]![1]?.headers).toMatchObject({Authorization:'Bearer '+direct.key});
  expect(result).toEqual({output:{value:42},usage:{executionMs:1500,delayMs:200,estimatedUSD:.003}});
  expect(JSON.stringify(result)).not.toContain(direct.key);
});
it.each(['FAILED','TIMED_OUT','CANCELLED'])('stops on %s',async status=>{
  const send=fake('IN_QUEUE',status);
  await expect(runPod(gpu,job,{},signal,{send,pollMs:0})).rejects.toThrow(status);
  expect(send).toHaveBeenCalledTimes(2);
});
it.each([true,false])('sends remote cancellation for manual abort=%s or deadline',async manual=>{
  const controller=new AbortController();
  const send=fake('IN_PROGRESS','CANCELLED');
  const pending=runPod(gpu,job,{},controller.signal,{send,timeoutMs:manual?5000:30});
  if(manual) setTimeout(()=>controller.abort(),10);
  await expect(pending).rejects.toThrow(manual?'Cancelled':'timeout');
  expect(send.mock.calls[1]?.[0]).toBe('/api/gpu/shared/cancel/j-1');
  expect(send.mock.calls[1]?.[1]?.method).toBe('POST');
});
it('replays proxy submissions with identical key and bytes, without a browser credential',async()=>{
  const send=fake('','COMPLETED');
  await runPod({...gpu,key:direct.key},job,{photo:'synthetic'},signal,{send,pollMs:1,short:true});
  const [first,last]=send.mock.calls;
  expect(first![0]).toBe('/api/gpu/shared/runsync');
  expect(first![1]?.body).toEqual(last![1]?.body);
  const {input}=JSON.parse(String(first![1]?.body));
  expect(input).toMatchObject({task:'sticker-edit',vramGB:48,priority:2,idempotencyKey:expect.any(String)});
  for(const [,options] of send.mock.calls) {
    expect(options?.headers).toMatchObject({'Idempotency-Key':input.idempotencyKey});
    expect(JSON.stringify(options)).not.toContain(direct.key);
  }
});
it('never resubmits an ambiguous direct request and retries status reads only',async()=>{
  const send=fake('','COMPLETED');
  await expect(runPod(direct,job,{},signal,{send})).rejects.toThrow('unconfirmed');
  expect(send).toHaveBeenCalledOnce();
  const poll=fake('IN_QUEUE','','COMPLETED');
  await runPod(direct,job,{},signal,{send:poll,pollMs:1});
  expect(poll.mock.calls.map(c=>c[1]?.method)).toEqual(['POST','GET','GET']);
});
it('measures UTF-8 bytes of the entire envelope before dispatch',async()=>{
  const send=fake('COMPLETED');
  await expect(runPod(gpu,job,'ệ'.repeat(maxGpuBytes/3),signal,{send})).rejects.toThrow('9 MB');
  expect(send).not.toHaveBeenCalled();
});
it('shares a priority queue across 3D and sticker jobs while other endpoints proceed',async()=>{
  const queue=new GpuQueue();
  const order:string[]=[];
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const submit=(endpoint:string,workload:string,priority:number,stop=signal)=>
    queue.schedule(endpoint,{...job,workload,priority},stop,async()=>{
      order.push(workload);
      if(workload==='image-to-3d') await gate;
    });
  const running=submit('one','image-to-3d',1);
  const low=submit('one','sticker-upscale',1);
  const high=submit('one','sticker-edit',4);
  const controller=new AbortController();
  const waiting=submit('one','cancel',5,controller.signal);
  controller.abort();
  await expect(waiting).rejects.toThrow('Cancelled');
  await submit('two','ocr',2);
  expect(order).toEqual(['image-to-3d','ocr']);
  release();
  await Promise.all([running,low,high]);
  expect(order).toEqual(['image-to-3d','ocr','sticker-edit','sticker-upscale']);
});
