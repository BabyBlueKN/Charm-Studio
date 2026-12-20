import { deflateSync,inflateSync } from 'fflate';
import type { Raster,Vec2 } from '@charm-studio/contours';
import { route,type Settings,type Input,type Answer } from './providers';
import { composite,outside } from './quality';
import type { Style } from './lettering';
import { revise,type Item,type Provenance,type Version,type Zone } from './model';

export type Paint = {radius:number; points:Vec2[]};
export type Operation = {
  mode:'A'|'B'|'C'|'D'|'E'|'text'|'ocr'|'upscale'|'segment'|'matte';
  detection?:Provenance;
  strokes:Paint[]; prompt:string; authorisation:string; scale:2|4;
  style:Style; font:string; file?:File; box?:Zone;
};
export function pack(bytes:Raster['data']) {
  const data=deflateSync(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),{level:1});
  let s='';
  for(let j=0;j<data.length;j+=8192) s+=String.fromCharCode(...data.subarray(j,j+8192));
  return btoa(s);
}
export function unpack(s:string,length:number) {
  const data=inflateSync(Uint8Array.from(atob(s),c=>c.charCodeAt(0)),{out:new Uint8Array(length+1)});
  if(data.length!==length) throw Error('Invalid pixel buffer.');
  return data;
}
export function rasterOf(v:Version,raw=false):Raster {
  return {width:v.width,height:v.height,data:unpack(raw&&v.raw?v.raw:v.rgba,v.width*v.height*4)};
}
export function painted(w:number,h:number,strokes:Paint[],box?:Zone) {
  const mask=new Uint8Array(w*h);
  if (box) for(let y=Math.floor(box.y);y<box.y+box.height;y++)
    mask.fill(255,y*w+Math.floor(box.x),y*w+Math.ceil(box.x+box.width));
  for (const {radius:r,points} of strokes) points.forEach(([x,y],i)=>{
    const [a,b]=points[i-1]??[x,y];
    const steps=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)/Math.max(.5,r/3)));
    for(let j=1;j<=steps;j++) {
      const u=a+(x-a)*j/steps,v=b+(y-b)*j/steps;
      for(let row=Math.max(0,Math.floor(v-r));row<Math.min(h,v+r);row++) {
        for(let col=Math.max(0,Math.floor(u-r));col<Math.min(w,u+r);col++) {
          const k=row*w+col;
          const coverage=Math.max(0,Math.min(1,r-Math.hypot(col+.5-u,row+.5-v)));
          mask[k]=Math.max(mask[k]!,Math.round(coverage*255));
        }
      }
    }
  });
  return mask;
}
async function hash(data:Raster['data']) {
  const digest=await crypto.subtle.digest('SHA-256',data as BufferSource);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
export async function provenance(image:Raster,mask:Uint8Array,provider:string,answer:Pick<Answer,'model'|'revision'|'usage'>,
  parameters:Record<string,unknown>,authorisation:string):Promise<Provenance> {
  return {provider,usage:answer.usage,model:answer.model,revision:answer.revision,parameters,authorisation,
    timestamp:new Date().toISOString(),inputHash:await hash(image.data),maskHash:await hash(mask)};
}

export async function processEdit(item:Item,source:Raster,op:Operation,settings:Settings,signal:AbortSignal) {
  const {mode,style,authorisation}=op;
  const parent=mode==='A'||mode==='E'?-1:item.selected??-1;
  const prev=item.versions?.[parent];
  const base=prev?rasterOf(prev):source;
  const image=mode==='E'?{...base,data:new Uint8Array(base.width*base.height*4)}:base;
  const {width:w,height:h}=image;
  const localised=['B','D','text'].includes(mode);
  const mask=localised?painted(w,h,op.strokes,mode==='text'&&!op.strokes.length?op.box:undefined):new Uint8Array(w*h).fill(255);
  if (!mask.some(Boolean)) throw Error('Paint the region to change first.');
  if (mode==='C'&&!authorisation.trim()) throw Error('Record permission to recreate this artwork first.');
  const scale=mode==='upscale'||mode==='C'?op.scale:undefined;
  if (w*h*(scale??1)**2>24000000) throw Error('Result exceeds 24 MP.');
  const versions=[...item.versions??[]],selected=versions.length;
  let count=1;
  for (let seed=1;seed<=count;seed++) {
    const records:Provenance[]=[];
    const infer=async(capability:Input['capability'],input=image)=>{
      const params={prompt:['ocr','upscale','segment','matte'].includes(capability)?'':op.prompt,seed,mode,scale:capability==='ocr'?undefined:scale};
      const area=input===image?mask:new Uint8Array(input.width*input.height).fill(255);
      const answer=await route(settings,{image:input,mask:area,capability,params},signal);
      records.push(await provenance(input,area,answer.provider,answer,{...params,capability,failed:answer.failed,
        confidence:answer.confidence},authorisation));
      return answer;
    };
    let result:Raster,raw:string|undefined,changes=0;
    let inferred=prev?unpack(prev.inferred,w*h):new Uint8Array(w*h);
    let expected=prev?.expected,detected:string|undefined;
    if (mode==='ocr') {
      const {estimate}=await import('./lettering');
      const answer=await infer('ocr');
      if (!answer.text || !answer.box) throw Error('No text box. Paint a text mask manually.');
      return {detection:{...await estimate(image,answer.box,answer.text,op.file),record:records[0]!}};
    }
    if (mode==='A'||mode==='text') {
      const {fontFor,renderLetters,straighten}=await import('./lettering');
      if(mode==='A') result=straighten(image,style.angle,style.corners);
      else {
        const font=await fontFor(op.font,op.file);
        const rendered=renderLetters(image,mask,font,style);
        expected=rendered.text;
        result=rendered.image;
        if (expected!==style.text.normalize()) throw Error('Lettering mismatch.');
        mask.forEach((a,i)=>{if(a===255) inferred[i]=0;});
        if(op.detection) records.push(op.detection);
      }
      records.unshift(await provenance(image,mask,'local',{model:mode==='A'?'rectify':'HarfBuzz',revision:'1'},
        {mode,style:{...style,text:style.text.normalize()},font:op.file&&op.font==='upload'?op.file.name:op.font},authorisation));
    } else {
      const answer=await infer(mode==='upscale'||mode==='segment'||mode==='matte'?mode:mode==='B'?'inpaint':mode==='E'?'generate':'edit');
      const candidate=answer.image!;
      if (candidate.width!==w*(scale??1)||candidate.height!==h*(scale??1)) throw Error('Wrong provider dimensions.');
      if (mode==='C'&&(answer.confidence??0)<.8) count=3;
      if (localised) {
        changes=outside(image,candidate,mask);
        result=composite(image,candidate,mask);
        raw=pack(candidate.data);
        mask.forEach((a,i)=>{if(a) inferred[i]=255;});
      } else if(mode==='segment'||mode==='matte') {
        const data=image.data.slice();
        for(let j=3;j<data.length;j+=4) data[j]=Math.min(data[j]!,candidate.data[j]!);
        result={width:w,height:h,data};
      } else {
        result=candidate;
        inferred=new Uint8Array(result.width*result.height).fill(255);
      }
    }
    if(expected) {
      try {
        const proof=await infer('ocr',result);
        if(proof.provider!=='mock') detected=proof.text;
      } catch { signal.throwIfAborted(); }
    }
    versions.push({width:result.width,height:result.height,rgba:pack(result.data),raw,mask:pack(mask),
      inferred:pack(inferred),records,parent,changes,expected,detected});
  }
  return {item:revise(item,{versions,selected})};
}
