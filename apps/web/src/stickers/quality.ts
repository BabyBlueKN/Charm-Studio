import type { Raster } from '@charm-studio/contours';
import type { Item } from './model';

export function outside(a:Raster,b:Raster,mask:Uint8Array,tolerance=0) {
  if (a.width!==b.width || a.height!==b.height || mask.length!==a.width*a.height) throw Error('Edit dimensions changed.');
  let changes=0;
  for (let i=0;i<mask.length;i++) {
    if (mask[i]) continue;
    for (let j=i*4;j<i*4+4;j++) if (Math.abs(a.data[j]!-b.data[j]!)>tolerance) { changes++; break; }
  }
  return changes;
}

export function composite(a:Raster,b:Raster,mask:Uint8Array):Raster {
  if (a.width!==b.width || a.height!==b.height || mask.length!==a.width*a.height) throw Error('Edit dimensions changed.');
  const data=a.data.slice();
  for (let i=0;i<mask.length;i++) {
    if (!mask[i]) continue;
    const j=4*i,t=mask[i]!/255,old=(1-t)*a.data[j+3]!,next=t*b.data[j+3]!;
    for (let k=j;k<j+3;k++) data[k]=Math.round((old*a.data[k]!+next*b.data[k]!)/(old+next||1));
    data[j+3]=Math.round(old+next);
  }
  return {width:a.width,height:a.height,data};
}

// Sample the exterior immediately beside the selection instead of a distant corner.
export function sampleBackground(source:Raster,mask:Uint8Array) {
  const {width:w,data}=source;
  const bins=new Map<number,number>();
  let best=0, sample:number[]|undefined;
  for (let i=0;i<mask.length;i++) {
    if (mask[i] || data[4*i+3]!==255 ||
      !(mask[i-w] || mask[i+w] || (i%w && mask[i-1]) || (i%w<w-1 && mask[i+1]))) continue;
    const key=(data[4*i]!>>4)*256+(data[4*i+1]!>>4)*16+(data[4*i+2]!>>4);
    const n=(bins.get(key)??0)+1;
    bins.set(key,n);
    if (n>best) { best=n; sample=Array.from(data.subarray(4*i,4*i+3)); }
  }
  return sample;
}

export type Check = {status:'pass'|'warn'|'fail';reason:string};
export type Audit = { changes?:number; background?:number[]; expected?:string; detected?:string };
export function inspect(source:Raster,image:Raster,item:Pick<Item,'width'|'height'|'dpi'>,audit:Audit={}) {
  const {width:w,height:h,data:d}=image,n=w*h;
  const seen=new Uint8Array(n),queue=new Uint32Array(n);
  let islands=0,specks=0,holes=0,halo=0,contamination=0;
  const alpha=(p:number)=>d[p*4+3]!;
  const neighbours=(p:number)=>[p%w?p-1:-1,p%w<w-1?p+1:-1,p>=w?p-w:-1,p<n-w?p+w:-1];
  // Count enclosed transparent components separately from the exterior.
  for (let i=0;i<n;i++) {
    const a=alpha(i);
    if (a && (audit.background || a<245)) {
      const adj=neighbours(i);
      if (a>=245 && audit.background && adj.some(j=>j<0||alpha(j)<128)
        && audit.background.every((v,c)=>Math.abs(v-d[4*i+c]!)<=16)) contamination++;
      if (a<245 && adj.some(j=>j>=0 && alpha(j)>=245 && [0,1,2].some(c=>Math.abs(d[j*4+c]!-d[i*4+c]!)>72))) halo++;
    }
    if (seen[i]) continue;
    const solid=a>=128;
    let edge=false,end=1;
    seen[i]=1;
    queue[0]=i;
    for (let k=0;k<end;k++) for (const j of neighbours(queue[k]!)) {
      if (j<0) edge=true;
      else if (!seen[j] && (alpha(j)>=128)===solid) {
        queue[end++]=j;
        seen[j]=1;
      }
    }
    if (solid) { if (end===1) specks++; else islands++; }
    else if (!edge) holes++;
  }
  const ppi=Math.min(source.width/item.width,source.height/item.height)*25.4;
  const drift=Math.max(Math.abs(w/h*source.height/source.width-1),Math.abs(item.width/item.height*source.height/source.width-1));
  const check=(fail:boolean,reason:string,warn=false):Check=>({status:fail?'fail':warn?'warn':'pass',reason});
  const {changes=0,expected,detected}=audit;
  return {
    outside:check(changes>0,changes+' pixels changed outside mask before protection'),
    resolution:check(ppi+1e-6<(item.dpi||0),ppi.toFixed(1)+' native ppi · '+(item.dpi||'native')+' target'),
    background:check(contamination>0,audit.background?contamination+' edge matches':'No opaque background sample',!audit.background),
    halos:check(halo>0,halo+' contrasting translucent pixels'),
    transparency:check(holes>0,holes+' enclosed transparent regions'),
    contours:check(islands!==1,islands+' connected shapes'),
    stray:check(specks>0,specks+' isolated pixels'),
    text:check(!!expected && detected!==undefined && expected.normalize()!==detected.normalize(),
      expected?'Expected “'+expected+'” · OCR '+(detected??'unverified'):'No requested lettering',!!expected && detected===undefined),
    proportion:check(drift>0.02+1e-9,(drift*100).toFixed(2)+'% aspect drift'),
  };
}
