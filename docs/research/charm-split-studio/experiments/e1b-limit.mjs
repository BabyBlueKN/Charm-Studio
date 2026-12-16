import {Manifold,wasm,timed,r1,organic,soup,weld,toManifold} from './lib.mjs';
const n=+process.argv[2], free=process.argv[3]==='free'; const row={target:n,freeIntermediates:free,step:'start'};
const heap=()=>{try{return r1((wasm.HEAPU8??wasm.HEAP8).buffer.byteLength/2**20)}catch{return null}};
try{ const w=weld(soup(organic(n))); row.tris=w.idx.length/3; row.step='import'; const [m,ti]=timed(()=>{const x=toManifold(w);x.numTri();return x;}); row.status=m.status(); row.importMs=r1(ti); row.heapAfterImportMB=heap();
 row.step='oneCut'; const [p,t]=timed(()=>{const p=m.splitByPlane([.2,.1,1],3.7);p[0].numTri();p[1].numTri();return p;}); row.cutMs=r1(t); row.volErrRel=Math.abs(p[0].volume()+p[1].volume()-m.volume())/m.volume(); row.heapAfterCutMB=heap(); p[0].delete();p[1].delete();
 row.step='tenSlices'; row.slices=0; const [k,tt]=timed(()=>{let rest=m; const done=[]; for(let k=0;k<9;k++){const [a,b]=rest.splitByPlane([0,0,1],40-k*9); a.numTri(); b.numTri(); if(free&&rest!==m)rest.delete(); done.push(a); rest=b; row.slices++;} done.push(rest); return done;}); row.tenMs=r1(tt); row.parts=k.length; row.heapEndMB=heap(); row.step='done';
}catch(e){row.error=String(e.message??e).slice(0,90);} console.log(JSON.stringify(row));
