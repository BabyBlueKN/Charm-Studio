import Module from 'manifold-3d';
import os from 'node:os';
export const wasm = await Module(); wasm.setup();
export const { Manifold, Mesh, CrossSection } = wasm;
export const now = () => performance.now();
export function timed(f){ const t=now(); const r=f(); return [r, now()-t]; }
export const r1 = x => Math.round(x*10)/10;
export const r3 = x => Math.round(x*1000)/1000;
export function env(){ return {node:process.version, cpu:os.cpus()[0].model, ramGB:r1(os.totalmem()/2**30)}; }
// Bumpy organic closed surface: icosphere subdivided by n, displaced by smooth noise. Synthetic, deterministic.
export function organic(nTriTarget, radius=60){
  // UV-sphere style grid gives controllable triangle counts: tris = 2*u*(v-1)
  const v = Math.max(8, Math.round(Math.sqrt(nTriTarget/4))), u = 2*v;
  const pos = [], idx = [];
  const disp=(x,y,z)=> 1+0.12*Math.sin(5*x+1.3)*Math.cos(4*y)+0.07*Math.sin(11*z+x*3)+0.025*Math.sin(31*x)*Math.sin(29*y)*Math.sin(27*z);
  const push=(x,y,z)=>{const d=radius*disp(x,y,z); pos.push(x*d,y*d,z*d);};
  push(0,0,-1);
  for(let j=1;j<v;j++){const th=-Math.PI/2+Math.PI*j/v; for(let i=0;i<u;i++){const ph=2*Math.PI*i/u; push(Math.cos(th)*Math.cos(ph),Math.cos(th)*Math.sin(ph),Math.sin(th));}}
  push(0,0,1);
  const top=pos.length/3-1; const at=(j,i)=>1+(j-1)*u+((i+u)%u);
  for(let i=0;i<u;i++) idx.push(0,at(1,i+1),at(1,i));
  for(let j=1;j<v-1;j++) for(let i=0;i<u;i++){const a=at(j,i),b=at(j,i+1),c=at(j+1,i),d=at(j+1,i+1); idx.push(a,b,d,a,d,c);}
  for(let i=0;i<u;i++) idx.push(at(v-1,i),at(v-1,i+1),top);
  return {pos:new Float32Array(pos), idx:new Uint32Array(idx)};
}
// Plain triangle soup the way an STL arrives (every triangle has its own 3 vertices)
export function soup({pos,idx}){ const o=new Float32Array(idx.length*3); for(let k=0;k<idx.length;k++){o[3*k]=pos[3*idx[k]];o[3*k+1]=pos[3*idx[k]+1];o[3*k+2]=pos[3*idx[k]+2];} const t=new Uint32Array(idx.length); for(let i=0;i<t.length;i++)t[i]=i; return {pos:o,idx:t}; }
export function weld({pos}){ // exact-bit weld
  const n=pos.length/3, map=new Map(), remap=new Uint32Array(n), out=[];
  for(let i=0;i<n;i++){const k=pos[3*i]+','+pos[3*i+1]+','+pos[3*i+2]; let j=map.get(k); if(j===undefined){j=out.length/3; map.set(k,j); out.push(pos[3*i],pos[3*i+1],pos[3*i+2]);} remap[i]=j;}
  return {pos:new Float32Array(out), idx:remap};
}
export function toManifold({pos,idx}, extra){ const m=new Mesh({numProp:3,vertProperties:pos,triVerts:idx,...extra}); return new Manifold(m); }
export function meshVolume(pos,idx,stride=3){let v=0;for(let t=0;t<idx.length;t+=3){const a=idx[t]*stride,b=idx[t+1]*stride,c=idx[t+2]*stride; v+=pos[a]*(pos[b+1]*pos[c+2]-pos[b+2]*pos[c+1])-pos[a+1]*(pos[b]*pos[c+2]-pos[b+2]*pos[c])+pos[a+2]*(pos[b]*pos[c+1]-pos[b+1]*pos[c]);}return v/6;}
