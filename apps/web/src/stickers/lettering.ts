import { loadFont,layoutText,defaultTextStyle,type TypeFont } from '@charm-studio/typography';
import type { Raster,Vec2 } from '@charm-studio/contours';
import type { Zone } from './model';
import { composite } from './quality';

export const fonts=['dejavu-sans/DejaVuSans.ttf','nunito/Nunito-wght.ttf','pacifico/Pacifico-Regular.ttf'];
export type Style = { text:string; x:number; y:number; size:number; angle:number; arc:number; spacing:number;
  ink:string; paper:string; corners:string };
const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));

// Project the unit square to TL, TR, BR, BL in normalised image coordinates.
function projection(corners:string) {
  const v=corners.trim().split(/[\s,]+/).map(Number);
  if (v.length!==8 || !v.every(n=>Number.isFinite(n)&&n>=0&&n<=1)) throw Error('Enter four x,y pairs.');
  const [x,y,a,b,c,d,e,f]=v as [number,number,number,number,number,number,number,number];
  for(let i=0;i<8;i+=2) {
    const dx=v[(i+2)%8]!-v[i]!,dy=v[(i+3)%8]!-v[i+1]!;
    if(dx*(v[(i+5)%8]!-v[i+1]!)-dy*(v[(i+4)%8]!-v[i]!)<=0)
      throw Error('Use four convex corners in TL TR BR BL order.');
  }
  const det=(a-c)*(f-d)-(e-c)*(b-d);
  const g=((x-a+c-e)*(f-d)-(e-c)*(y-b+d-f))/det;
  const h=((a-c)*(y-b+d-f)-(x-a+c-e)*(b-d))/det;
  if (![g,h,g+h].every(t=>Number.isFinite(t)&&t>-.999)) throw Error('Use a convex quadrilateral.');
  return (u:number,v:number):Vec2=>[
    (x+(a*(1+g)-x)*u+(e*(1+h)-x)*v)/(1+g*u+h*v),
    (y+(b*(1+g)-y)*u+(f*(1+h)-y)*v)/(1+g*u+h*v),
  ];
}

export function straighten(image:Raster,angle:number,corners:string):Raster {
  const project=projection(corners),{width:w,height:h}=image;
  const t=-angle*Math.PI/180,s=Math.sin(t),c=Math.cos(t);
  const data=new Uint8Array(w*h*4);
  for (let i=0;i<w*h;i++) {
    const u=i%w+.5-w/2,v=Math.floor(i/w)+.5-h/2;
    const [x,y]=project((c*u-s*v)/w+.5,(c*v+s*u)/h+.5);
    if (x>=0&&y>=0&&x<1&&y<1) {
      const j=4*(Math.floor(y*h)*w+Math.floor(x*w));
      data.set(image.data.subarray(j,j+4),4*i);
    }
  }
  return {width:w,height:h,data};
}

function shape(font:TypeFont,input:string,arc=0,spacing=0) {
  const text=input.normalize();
  if (!text.trim() || /[\p{C}\p{M}\uFFFD]/u.test(text) || text.length>256) throw Error('Malformed or empty text.');
  for (const ch of text) if (!font.has(ch.codePointAt(0)!)) throw Error('Missing glyph for '+ch);
  const style=defaultTextStyle();
  style.capHeightMm=10;
  style.letterSpacingMm=spacing;
  if (arc) style.curve={...style.curve,mode:'arc',by:'angle',angleDeg:Math.abs(arc),direction:arc>0?'up':'down'};
  const layout=layoutText(font,text,style);
  if (layout.issues.length || !layout.inkBounds) throw Error(layout.issues[0]?.message??'No glyphs');
  return {text,regions:layout.regions,box:layout.inkBounds};
}

export function renderLetters(image:Raster,mask:Uint8Array,font:TypeFont,style:Style) {
  const {width:w,height:h}=image;
  const {size,x,y,angle,spacing,arc}=style;
  if (style.ink.toLowerCase()===style.paper.toLowerCase()) throw Error('Choose contrasting ink and paper.');
  const project=projection(style.corners);
  const {text,regions,box}=shape(font,style.text,arc,spacing*10/size);
  const t=angle*Math.PI/180,s=Math.sin(t),c=Math.cos(t);
  const rings=regions.flatMap(r=>[r.outer,...r.holes]).map(r=>r.map(([a,b]):Vec2=>{
    const u=(a-(box.min[0]+box.max[0])/2)*size/10,v=((box.min[1]+box.max[1])/2-b)*size/10;
    const [px,py]=project((x+c*u-s*v)/w,(y+s*u+c*v)/h);
    if (!(px>=0&&py>=0&&px<=1&&py<=1)) throw Error('Letters extend outside the decoration. Reduce size.');
    return [px*w,py*h];
  }));
  // Even/odd scan conversion of the shaped outlines, including counters.
  const cover=new Float32Array(w*h);
  for (let row=0;row<4*h;row++) {
    const y=(row+.5)/4,xs:number[]=[];
    for (const ring of rings) ring.forEach(([a,b],i)=>{
      const [c,d]=ring[(i+1)%ring.length]!;
      if ((b>y)!==(d>y)) xs.push(a+(y-b)*(c-a)/(d-b));
    });
    xs.sort((a,b)=>a-b);
    for (let j=1;j<xs.length;j+=2) {
      const l=xs[j-1]!,r=xs[j]!;
      for(let k=Math.floor(l);k<r;k++) {
        const i=(row>>2)*w+k;
        if (mask[i]!==255) throw Error('Text would be clipped. Expand the mask or reduce size.');
        cover[i]=cover[i]!+(Math.min(k+1,r)-Math.max(k,l))/4;
      }
    }
  }
  if (!cover.some(v=>v>0)) throw Error('Letters too small.');
  const paper=rgb(style.paper),ink=rgb(style.ink),data=image.data.slice();
  cover.forEach((a,i)=>{
    if (!mask[i]) return;
    for (let j=0;j<3;j++) data[i*4+j]=Math.round((1-a)*paper[j]!+a*ink[j]!);
    data[i*4+3]=255;
  });
  return {text,image:composite(image,{width:w,height:h,data},mask)};
}

export async function fontFor(name:string,file?:File) {
  if (file && name==='upload') return loadFont(new Uint8Array(await file.arrayBuffer()));
  if (!fonts.includes(name)) throw Error('Select a font.');
  return loadFont(new Uint8Array(await (await fetch('/fonts/'+name)).arrayBuffer()));
}

export async function estimate(image:Raster,box:Zone & {angle?:number},text:string,file?:File) {
  const counts=new Map<string,number>();
  for(let y=Math.floor(box.y);y<box.y+box.height;y++) for(let x=Math.floor(box.x);x<box.x+box.width;x++) {
    const j=(y*image.width+x)*4;
    if (!image.data[j+3]) continue;
    const hex='#'+Array.from(image.data.slice(j,j+3),v=>v.toString(16).padStart(2,'0')).join('');
    counts.set(hex,(counts.get(hex)??0)+1);
  }
  const [paper,ink]=[...counts].sort((a,b)=>b[1]-a[1]).map(([k])=>k);
  const choices=[];
  for (const name of [...fonts,...(file?['upload']:[])]) {
    try {
      const {box:b}=shape(await fontFor(name,file),text);
      const size=10*box.height/(b.max[1]-b.min[1]);
      const gap=box.width-(b.max[0]-b.min[0])*size/10;
      choices.push({name,size,gap});
    } catch { /* Not a match. */ }
  }
  const best=choices.sort((a,b)=>Math.abs(a.gap)-Math.abs(b.gap))[0];
  if (!best) throw Error('No matching font with all glyphs.');
  return {font:best.name,box,text,style:{x:box.x+box.width/2,y:box.y+box.height/2,size:best.size,
    spacing:best.gap/Math.max(1,text.length-1),angle:box.angle??0,ink:ink??'#000000',paper:paper??'#ffffff'}};
}
