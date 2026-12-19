// Curved cut by nearest surface: every point belongs to the closer skin area (hair or rest). The border is the zero level of
// phi = distance(rest skin) - distance(hair skin). Inside the solid the nearest skin is always directly visible, so the border can only reach the skin at the area's edge.
// The border becomes a closed cutter (Manifold levelSet) and the cut is an ordinary boolean.
import * as T from 'three'; import {MeshBVH} from 'three-mesh-bvh'; import fs from 'node:fs';
import {load,adjacency,islands} from './e7-colour.mjs'; import {toManifold,Manifold,Mesh,r1,r3,env} from './lib.mjs';
const H=+(process.env.H??0.5), tag=process.env.TAG??'', only=process.argv[2]?process.argv[2].split(',').map(Number):[1,2,3,4,5,6];
const out={env:env(),gridMm:H,rows:[]};
export const bvh=(pos,idx)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(pos,3));g.setIndex(new T.BufferAttribute(idx,1));return new MeshBVH(g,{indirect:true});};
const save=(m,f)=>fs.writeFileSync(f,Buffer.concat([Buffer.from(Uint32Array.of(m.pos.length,m.idx.length).buffer),Buffer.from(m.pos.buffer,m.pos.byteOffset,m.pos.byteLength),Buffer.from(m.idx.buffer,m.idx.byteOffset,m.idx.byteLength),Buffer.from(m.src.buffer,m.src.byteOffset,m.src.byteLength)]));
for(const n of only){
 const d=load(n),{pos,idx}=d,nF=idx.length/3,sel=fs.readFileSync(`out/fig${n}.lab`),ms={};let t=performance.now();const lap=k=>{const q=performance.now();ms[k]=Math.round(q-t);t=q;};
 const A=[],B=[];for(let f=0;f<nF;f++)(sel[f]?A:B).push(idx[3*f],idx[3*f+1],idx[3*f+2]);
 const bh=bvh(pos,Uint32Array.from(A)),bb=bvh(pos,Uint32Array.from(B));const p=new T.Vector3(),hit={},hit2={};let evals=0;
const CAP=4,all=bvh(pos,idx);let skin=0;
 // phi from the nearest skin (which side it belongs to) and the distance to the other side, capped
 const exact=(x,y,z)=>{evals++;p.set(x,y,z);const q=all.closestPointToPoint(p,hit);const d=skin=q.distance,s=sel[q.faceIndex]?1:-1;const u=(s>0?bb:bh).closestPointToPoint(p,hit2,0,d+CAP);return s*(u?Math.min(CAP,u.distance-d):CAP);};lap('trees');
 const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(let i=0;i<pos.length;i++){lo[i%3]=Math.min(lo[i%3],pos[i]);hi[i%3]=Math.max(hi[i%3],pos[i]);}
 // 1 mm map of the solid, grown by 2 mm: outside it the cutter does not matter, so no distances are computed there
 const o=lo.map(x=>Math.floor(x)-4),N=hi.map((x,k)=>Math.ceil(x)+5-o[k]);let occ=new Uint8Array(N[0]*N[1]*N[2]);const at=(i,j,k)=>(k*N[1]+j)*N[0]+i;const ray=new T.Ray(new T.Vector3(),new T.Vector3(0,0,1));
 for(let j=0;j<N[1];j++)for(let i=0;i<N[0];i++){ray.origin.set(o[0]+i+.00137,o[1]+j+.00071,o[2]-1);const z=all.raycast(ray,T.DoubleSide).map(h=>h.distance-1).sort((x,y)=>x-y);for(let q=0;q+1<z.length;q+=2)for(let k=Math.max(0,Math.ceil(z[q]));k<=z[q+1]&&k<N[2];k++)occ[at(i,j,k)]=1;}
 let deep=occ.slice();for(let r=0;r<1;r++)for(const s of [1,N[0],N[0]*N[1]]){const c=deep.slice();for(let i=s;i<deep.length-s;i++)if(!deep[i-s]||!deep[i+s])c[i]=0;deep=c;}
 for(let i=0;i<pos.length;i+=3)occ[at(Math.round(pos[i]-o[0]),Math.round(pos[i+1]-o[1]),Math.round(pos[i+2]-o[2]))]=1;
 for(let r=0;r<2;r++)for(const s of [1,N[0],N[0]*N[1]]){const c=occ.slice();for(let i=s;i<occ.length-s;i++)if(occ[i-s]||occ[i+s])c[i]=1;occ=c;}lap('map');
 // inside: relax phi to a smooth (harmonic) field between the fixed values near the skin; a harmonic field has no closed bubbles
 const G=new Float32Array(occ.length).fill(-1),un=[];const X=N[0],Y=N[0]*N[1];for(let k=0;k<N[2];k++)for(let j=0;j<N[1];j++)for(let i=0;i<N[0];i++){const q=at(i,j,k);if(!occ[q])continue;if(deep[q]){un.push(q);G[q]=0;}else G[q]=exact(o[0]+i,o[1]+j,o[2]+k);}lap('border values');
 let it=0,chg=1;for(;it<600&&chg>1e-3;it++){chg=0;for(const q of un){const v=(G[q-1]+G[q+1]+G[q-X]+G[q+X]+G[q-Y]+G[q+Y])/6,e=1.85*(v-G[q]);G[q]+=e;if(e>chg)chg=e;else if(-e>chg)chg=-e;}}lap('smooth');
 const phi=v=>{const x=v[0]-o[0],y=v[1]-o[1],z=v[2]-o[2],i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);if(i<0||j<0||k<0||i+1>=N[0]||j+1>=N[1]||k+1>=N[2])return -1;const q=at(i,j,k);if(!(occ[q]||occ[q+1]||occ[q+X]||occ[q+Y]||occ[q+1+X+Y]))return -1;
  const a=x-i,b=y-j,c=z-k;const g=(1-c)*((1-b)*(G[q]*(1-a)+G[q+1]*a)+b*(G[q+X]*(1-a)+G[q+X+1]*a))+c*((1-b)*(G[q+Y]*(1-a)+G[q+Y+1]*a)+b*(G[q+X+Y]*(1-a)+G[q+X+Y+1]*a));
  if(Math.abs(g)>3||(deep[q]&&deep[q+1]&&deep[q+X]&&deep[q+X+1]&&deep[q+Y]&&deep[q+Y+1]&&deep[q+X+Y]&&deep[q+X+Y+1]))return g;const f=exact(v[0],v[1],v[2]),w=Math.max(0,Math.min(1,(skin-.3)/1.2)),s=w*w*(3-2*w);return f*(1-s)+g*s;};
 const C=Manifold.levelSet(phi,{min:lo.map(x=>x-3),max:hi.map(x=>x+3)},H,0);C.numTri();lap('cutter');
 const id=Manifold.reserveIDs(1),W=new Manifold(new Mesh({numProp:3,vertProperties:pos,triVerts:idx,runIndex:Uint32Array.of(0,idx.length),runOriginalID:Uint32Array.of(id),faceID:Uint32Array.from({length:nF},(_,i)=>i+1)}));
 // main hair piece = largest piece; everything else goes back to the body
 const big=m=>m.decompose().sort((a,b)=>b.volume()-a.volume());const hp=big(W.intersect(C));let hair=hp[0],bp=big(W.subtract(hair));const body=bp[0];if(bp.length>1)hair=W.subtract(body); /* crumbs cut off from the body stay on the hair */ const hairPieces=big(hair).length;hair.numTri();body.numTri();lap('boolean');
 const read=m=>{const q=m.getMesh(),src=new Int32Array(q.triVerts.length/3).fill(-1);for(let r=0;r<q.runOriginalID.length;r++)if(q.runOriginalID[r]===id)for(let f=q.runIndex[r]/3;f<q.runIndex[r+1]/3;f++)src[f]=q.faceID[f]-1;const pp=new Float32Array(q.vertProperties.length/q.numProp*3);for(let i=0;i<pp.length/3;i++)for(let k=0;k<3;k++)pp[3*i+k]=q.vertProperties[q.numProp*i+k];return {pos:pp,idx:q.triVerts,src};};
 const a=read(hair),b=read(body);save(a,`out/n${n}${tag}-a.bin`);save(b,`out/n${n}${tag}-b.bin`);
 const ar=(m,f)=>{const v=[0,1,2].map(e=>3*m.idx[3*f+e]);return new T.Vector3(m.pos[v[1]]-m.pos[v[0]],m.pos[v[1]+1]-m.pos[v[0]+1],m.pos[v[1]+2]-m.pos[v[0]+2]).cross(new T.Vector3(m.pos[v[2]]-m.pos[v[0]],m.pos[v[2]+1]-m.pos[v[0]+1],m.pos[v[2]+2]-m.pos[v[0]+2])).length()/2;};
 let wrongA=0,wrongB=0,skinA=0,cap=0;for(let f=0;f<a.src.length;f++){const s=ar(a,f);if(a.src[f]<0)cap+=s;else{skinA+=s;if(!sel[a.src[f]])wrongA+=s;}}for(let f=0;f<b.src.length;f++)if(b.src[f]>=0&&sel[b.src[f]])wrongB+=ar(b,f);
 const V=W.volume();const row={figure:n,tris:nF,cutterTris:C.numTri(),evals,smoothSteps:it,status:[W,C,hair,body].map(m=>m.status()),genus:[W.genus(),hair.genus(),body.genus()],volumes:{whole:r1(V),hair:r1(hair.volume()),body:r1(body.volume())},volumeError:Math.abs(hair.volume()+body.volume()-V)/V,overlapMm3:r3(hair.intersect(body).volume()),
  looseHairPieces:hp.length-1,looseHairMm3:r3(hp.slice(1).reduce((s,m)=>s+m.volume(),0)),looseBodyPieces:bp.length-1,looseBodyMm3:r3(bp.slice(1).reduce((s,m)=>s+m.volume(),0)),
  innerAreaMm2:r1(cap),hairSkinMm2:r1(skinA),bodyColourOnHairMm2:r1(wrongA),hairColourOnBodyMm2:r1(wrongB),hairPieces,tris2:[a.src.length,b.src.length]};lap('measure');row.ms=ms;out.rows.push(row);console.log(JSON.stringify(row));
 fs.writeFileSync(`out/e11${tag}.json`,JSON.stringify(out,null,1));}
