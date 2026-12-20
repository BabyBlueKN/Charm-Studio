import { readFileSync } from 'node:fs';
import { describe,it,expect,vi } from 'vitest';
import { loadFont,VIETNAMESE_LETTERS } from '@charm-studio/typography';
import { stickerPresets,stickerSheet } from '@charm-studio/defaults';
import { parseInstructions,applyTasks } from './instructions';
import { offline,mock,route,http,serverless,type Input,type Provider } from './providers';
import { painted,processEdit,rasterOf,unpack,type Operation } from './editing';
import { renderLetters,straighten } from './lettering';
import { outside,inspect,composite,sampleBackground } from './quality';
import { revise,readJob,type Item,type Job } from './model';
import { resize } from './pixels';

const item:Item={id:1,ref:0,name:'Bottle',width:20,height:10,approved:true,revision:1,dpi:300,locked:true,
  rotation:0,quantity:1,preset:stickerPresets[0]!,strokes:[]};
const job:Job={version:2,next:3,name:'job',customer:'test',sheet:{...stickerSheet,zones:[]},
  references:[{name:'a',url:'data:image/png;base64,AAAA'}],items:[item,{...item,id:2,name:'Star'}]};
const raster=(width=12,height=6)=>({width,height,data:new Uint8Array(width*height*4).fill(255)});
const image=raster();
const style={x:100,y:40,text:'Mỹ Lệ',ink:'#111111',paper:'#ffffff',angle:0,spacing:0,arc:0,size:22,corners:'0,0 1,0 1,1 0,1'};
const op:Operation={mode:'D',prompt:'restore',authorisation:'licensed',scale:2,font:'',style,strokes:[{radius:2,points:[[4,3]]}]};
const input:Input={image,mask:painted(12,6,op.strokes),capability:'edit',params:{prompt:'',seed:1,mode:'D'}};
const signal=new AbortController().signal;
describe('instruction proposals',()=>{
  const bottle={kind:'size',axis:'height',target:'bottle',mm:152.4};
  it('binds named and remaining sizes and preserves NFC replacements',()=>{
    const plan=parseInstructions('Extract all six cake decorations. Change the name from Melissa to Mỹ Lệ, change 40 to 50, make the bottle 6 inches tall, and make the remaining decorations 2.5 inches tall.');
    expect(plan).toEqual({unknown:[],tasks:[{kind:'extract',count:6},{kind:'replace',from:'Melissa',to:'Mỹ Lệ'},
      {kind:'replace',from:'40',to:'50'},bottle,{kind:'size',axis:'height',target:'remaining',mm:63.5}]});
    expect(applyTasks(job,plan.tasks).items.map(i=>i.height)).toEqual([152.4,63.5]);
  });
  it('applies exceptions after the group',()=>{
    const plan=parseInstructions('Make all six items 2.5 inches tall, except the bottle, which should be 6 inches. Add a 1 mm white border to all items, then arrange them on as few Letter sheets as possible.');
    expect(plan).toEqual({unknown:[],tasks:[{kind:'size',axis:'height',target:'all',mm:63.5},bottle,
      {kind:'border',mm:1,color:'#ffffff'},{kind:'arrange',paper:'Letter',goal:'fewest'}]});
    expect(applyTasks(job,plan.tasks).items.map(i=>i.height)).toEqual([152.4,63.5]);
  });
  it('handles cm, widths, presets, invalid dimensions and unresolved names',()=>{
    const p=parseInstructions('Make the star 3 cm wide. Apply Kiss Cut. Make all 0 mm tall. Unknown');
    expect(p.tasks).toEqual([{kind:'size',axis:'width',target:'star',mm:30},{kind:'preset',name:'Kiss Cut'}]);
    expect(p.unknown).toHaveLength(2);
    expect(()=>applyTasks(job,parseInstructions('Make the bear 2 in tall').tasks)).toThrow(/bear/);
  });
});
describe('quality checks',()=>{
  const target={...item,width:1,height:.5};
  const proof={background:[0,0,0],expected:'Mỹ Lệ',detected:'Mỹ Lệ'.normalize('NFD')};
  it('passes a clean fixture and identifies uncertainty',()=>{
    expect(Object.values(inspect(image,image,target,proof)).every(c=>c.status==='pass')).toBe(true);
    expect(inspect(image,image,target,{expected:'a'}).text.status).toBe('warn');
  });
  it('detects fragmentation, contamination, isolated pixels, holes, halos, drift, resolution and spelling',()=>{
    const bad=raster();
    for(let y=0;y<6;y++) bad.data[(y*12+6)*4+3]=0;
    for(const i of [1,12,27]) bad.data[4*i+3]=0;
    bad.data.set([0,0,0,255],8);
    bad.data.set([0,0,0,150],16);
    const checks=inspect(image,bad,{...item,width:30},{...proof,detected:'My Le'});
    for(const key of ['resolution','background','halos','transparency','contours','stray','text','proportion'] as const)
      expect(checks[key].status,key).toBe('fail');
  });
  it('catches a tampering provider before compositing and preserves every unpainted byte',async()=>{
    const tamper:Provider={...mock,async run(i,s){const r=await mock.run(i,s);r.image!.data[0]=253;return r;}};
    const b=(await route(offline(),input,signal,[tamper])).image!;
    expect(outside(image,b,input.mask,2)).toBe(0);
    const changes=outside(image,b,input.mask);
    expect(inspect(image,b,target,{changes}).outside.status).toBe('fail');
    expect(outside(image,composite(image,b,input.mask),input.mask)).toBe(0);
  });
});
describe('providers and versions',()=>{
  it('requires consent and uses explicit fallback after refusal',async()=>{
    const run=vi.fn(async()=>{throw Error('refused');});
    const providers:Provider[]=[{...mock,name:'cloud',run},mock];
    const settings={...offline(),routes:{edit:['cloud','mock'] as Provider['name'][]}};
    expect((await route(settings,input,signal,providers)).provider).toBe('mock');
    expect(run).not.toHaveBeenCalled();
    expect((await route({...settings,allow:true},input,signal,providers)).failed).toEqual(['cloud']);
    expect(run).toHaveBeenCalledOnce();
  });
  it('retries transient OCR only and sends pinned ComfyUI operations',async()=>{
    const fetcher=vi.fn(async()=>new Response(null,{status:503}));
    vi.stubGlobal('fetch',fetcher);
    try {
      const endpoint={url:'https://example.invalid',token:'fixture'};
      const settings={allow:true,routes:{},endpoints:{'remote-http':endpoint,comfyui:endpoint}};
      await expect(http('remote-http',settings).run({...input,capability:'ocr'},signal)).rejects.toThrow();
      expect(fetcher).toHaveBeenCalledTimes(2);
      await expect(http('comfyui',settings).run(input,signal)).rejects.toThrow();
      expect(fetcher).toHaveBeenCalledTimes(3);
      const options=fetcher.mock.calls[2] as unknown as [URL,RequestInit];
      expect(JSON.parse(String((options[1].body as FormData).get('request'))).workflow.nodes).toContain('VAEEncodeForInpaint');
    } finally { vi.unstubAllGlobals(); }
  });
  it('saves a separate selective edit, inferred mask, provenance and revokes approval',async()=>{
    const next=(await processEdit(item,image,op,offline(),signal)).item!;
    const v=next.versions![0]!;
    expect(next.approved).toBe(false);
    expect(item.approved).toBe(true);
    expect(v.records[0]).toMatchObject({model:'fixture',revision:'1',provider:'mock',authorisation:'licensed',
      inputHash:expect.stringMatching(/^[0-9a-f]{64}$/),maskHash:expect.stringMatching(/^[0-9a-f]{64}$/),
      parameters:{prompt:'restore'},timestamp:expect.stringMatching(/T/)});
    expect(outside(image,rasterOf(v),input.mask)).toBe(0);
    expect(rasterOf(v).data).not.toEqual(image.data);
    expect(unpack(v.inferred,72)).toEqual(input.mask.map(a=>a?255:0));
    const approved=revise(next,{approved:true});
    expect(approved.final).toBe(0);
    expect(revise(approved,{height:4}).approved).toBe(false);
    expect(readJob(JSON.stringify({...job,items:[approved]})).items[0]).toEqual(approved);
  });
  it('requires permission for recreation and supplies three low-confidence candidates',async()=>{
    await expect(processEdit(item,image,{...op,mode:'C',authorisation:''},offline(),signal)).rejects.toThrow(/permission/);
    expect((await processEdit(item,image,{...op,mode:'C'},offline(),signal)).item?.versions).toHaveLength(3);
  });
  it.each([2,4] as const)('keeps %sx provider enlargement distinct from export resampling',async scale=>{
    const next=(await processEdit(item,image,{...op,scale,mode:'upscale'},offline(),signal)).item!;
    const v=next.versions![0]!;
    expect(v.width).toBe(12*scale);
    expect(v.records[0]!.parameters.scale).toBe(scale);
    expect(resize(rasterOf(v),100,50).width).toBe(100);
    expect(next.dpi).toBe(item.dpi);
    expect(v.width).toBe(12*scale);
  });
});
describe('deterministic lettering',()=>{
  const font=loadFont(readFileSync('apps/web/public/fonts/dejavu-sans/DejaVuSans.ttf'));
  const base=raster(200,80),mask=new Uint8Array(16000).fill(255);
  it('shapes every Vietnamese letter and renders the identical NFC string and pixels',()=>{
    expect(VIETNAMESE_LETTERS.every(ch=>font.has(ch.codePointAt(0)!))).toBe(true);
    const a=renderLetters(base,mask,font,style);
    const b=renderLetters(base,mask,font,{...style,text:style.text.normalize('NFD')});
    expect(a.text).toBe('Mỹ Lệ');
    expect(b.text).toBe(a.text);
    expect(Buffer.compare(Buffer.from(a.image.data),Buffer.from(b.image.data))).toBe(0);
    expect(a.image.data.some(x=>x!==255)).toBe(true);
    expect(straighten(image,0,style.corners).data).toEqual(image.data);
  });
  it('rejects missing glyphs, malformed input and clipping',()=>{
    expect(()=>renderLetters(base,mask,font,{...style,text:'🦄'})).toThrow(/glyph/);
    expect(()=>renderLetters(base,mask,font,{...style,text:'\uFFFD'})).toThrow(/Malformed/);
    expect(()=>renderLetters(base,new Uint8Array(16000),font,style)).toThrow(/clipped/);
  });
});

it('samples the adjacent background and supports curved and projected Vietnamese lettering',()=>{
  const source=raster(5,1);
  source.data[0]=11;
  expect(sampleBackground(source,Uint8Array.of(0,0,255,0,0))).toEqual([255,255,255]);
  const font=loadFont(readFileSync('apps/web/public/fonts/dejavu-sans/DejaVuSans.ttf'));
  const base=raster(200,80),mask=new Uint8Array(16000).fill(255);
  const result=renderLetters(base,mask,font,{...style,arc:30,angle:5,corners:'0,0 1,0 .95,1 .05,1'});
  expect(result.text).toBe('Mỹ Lệ');
  expect(result.image.data).not.toEqual(base.data);
  expect(()=>straighten(image,0,'0,0 1,1 1,0 0,1')).toThrow(/convex/);
});

it('carries RunPod usage through saved versions, excludes credentials and refuses reflected keys',async()=>{
  const settings=offline();
  settings.allow=true;
  const key='synthetic-secret-019';
  settings.gpu={...settings.gpu!,mode:'direct',endpoint:'unit',key,dollarsPerSecond:.005};
  settings.routes.edit=['runpod'];
  const logs=[vi.spyOn(console,'log'),vi.spyOn(console,'warn'),vi.spyOn(console,'error')];
  let model='fixture';
  const send=vi.fn(async (_url:string,opts:RequestInit)=>{
    const {payload}=JSON.parse(String(opts.body)).input;
    expect(opts.body).not.toContain(key);
    return Response.json({status:'COMPLETED',id:'job',executionTime:2000,delayTime:900,
      output:{model,revision:'pin',rgba:payload.rgba,account:key}});
  });
  vi.stubGlobal('fetch',send);
  try {
    const edited=(await processEdit(item,image,op,settings,signal)).item!;
    const json=JSON.stringify({...job,items:[edited]});
    expect(json).not.toContain(key);
    const [record]=readJob(json).items[0]!.versions![0]!.records;
    expect(record).toMatchObject({provider:'runpod',usage:{executionMs:2000,delayMs:900,estimatedUSD:.01}});
    expect(rasterOf(edited.versions![0]!).data).toEqual(image.data);
    model=key;
    await expect(route(settings,input,signal)).rejects.toThrow(/No result/);
    expect(JSON.stringify(logs.map(l=>l.mock.calls))).not.toContain(key);
    const urls={rgba:'https://objects.invalid/pixels',mask:'https://objects.invalid/mask'};
    model='ocr';
    send.mockResolvedValueOnce(Response.json({status:'COMPLETED',id:'job',output:{model,revision:'1',text:'Test'}}));
    expect((await serverless(settings).run({...input,urls,capability:'ocr'},signal)).text).toBe('Test');
    const payload=JSON.parse(String(send.mock.calls[2]![1].body)).input.payload;
    expect(payload.urls).toEqual(urls);
    expect(payload.rgba).toBeUndefined();
  } finally {vi.unstubAllGlobals();vi.restoreAllMocks();}
});
