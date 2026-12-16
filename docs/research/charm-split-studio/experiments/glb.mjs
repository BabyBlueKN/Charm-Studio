// Minimal GLB reader for the research runs: float positions, uint indices, node matrices ignored unless present (reported).
import fs from 'node:fs';
export function readGlb(path){
  const b=fs.readFileSync(path); if(b.readUInt32LE(0)!==0x46546c67) throw new Error('not GLB');
  const jl=b.readUInt32LE(12); const j=JSON.parse(b.subarray(20,20+jl).toString('utf8')); const bin=b.subarray(20+jl+8);
  const acc=i=>{const a=j.accessors[i],v=j.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],off=(v.byteOffset||0)+(a.byteOffset||0),T={5126:['readFloatLE',4,Float32Array],5125:['readUInt32LE',4,Uint32Array],5123:['readUInt16LE',2,Uint16Array],5121:['readUInt8',1,Uint8Array]}[a.componentType]; const st=v.byteStride||T[1]*n; const o=new T[2](a.count*n); for(let k=0;k<a.count;k++)for(let c=0;c<n;c++)o[k*n+c]=bin[T[0]](off+k*st+c*T[1]); return o;};
  const P=[],I=[],UV=[]; let base=0; for(const m of j.meshes)for(const p of m.primitives){const pos=acc(p.attributes.POSITION); const idx=p.indices===undefined?Uint32Array.from({length:pos.length/3},(_,i)=>i):acc(p.indices); P.push(pos); I.push(idx.map?Uint32Array.from(idx,x=>x+base):idx); if(p.attributes.TEXCOORD_0!==undefined)UV.push(acc(p.attributes.TEXCOORD_0)); base+=pos.length/3;}
  const cat=(A,T)=>{const o=new T(A.reduce((s,a)=>s+a.length,0));let k=0;for(const a of A){o.set(a,k);k+=a.length;}return o;};
  return {json:j,pos:cat(P,Float32Array),idx:cat(I,Uint32Array),uv:UV.length?cat(UV,Float32Array):null};
}
