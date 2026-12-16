import {Manifold,Mesh,wasm,now,timed,r1,r3,env,organic,soup,weld,toManifold} from './lib.mjs';
import fs from 'node:fs';
const rows=[];
for(const n of [100e3,300e3,1e6,2e6,4e6]){
  const src=organic(n); const tris=src.idx.length/3; const row={tris};
  try{
    const s=soup(src); const [w,tw]=timed(()=>weld(s)); row.weldMs=r1(tw); row.weldVerts=w.pos.length/3;
    const [m,ti]=timed(()=>{const x=toManifold(w); x.numTri(); return x;}); row.importMs=r1(ti); row.status=m.status(); row.vol=m.volume();
    const cuts=[]; for(let rep=0;rep<3;rep++){ const [p,t]=timed(()=>{const p=m.splitByPlane([0.2,0.1,1],3.7+rep); p[0].numTri();p[1].numTri(); return p;}); cuts.push(t);
      if(rep===0){ row.volErrRel=Math.abs(p[0].volume()+p[1].volume()-row.vol)/row.vol; row.partTris=[p[0].numTri(),p[1].numTri()]; row.genus=[p[0].genus(),p[1].genus()];
        const [g,tg]=timed(()=>p[0].getMesh()); row.getMeshMs=r1(tg);
        const keys=new Set(); const S=src.pos; for(let i=0;i<S.length;i+=3) keys.add(S[i]+','+S[i+1]+','+S[i+2]);
        const nrm=Math.hypot(.2,.1,1); let un=0,off=0,maxOff=0; const st=g.numProp;
        for(let i=0;i<g.vertProperties.length;i+=st){const x=g.vertProperties[i],y=g.vertProperties[i+1],z=g.vertProperties[i+2]; if(keys.has(x+','+y+','+z))un++; else {off++; maxOff=Math.max(maxOff,Math.abs((.2*x+.1*y+z)/nrm-3.7));}}
        row.vertsBitIdentical=un; row.vertsNew=off; row.newVertMaxDistToPlaneMm=maxOff; }
      p[0].delete();p[1].delete(); }
    row.splitMs=cuts.map(r1);
    const [pp,tp]=timed(()=>{let l=[m]; for(let k=0;k<9;k++){const nx=[]; const [a,b]=l.pop().splitByPlane([0,0,1],40-k*9); a.numTri(); l.push(a,b);} l.at(-1).numTri(); return l;}); row.tenSlicesMs=r1(tp); row.tenSlicesParts=pp.length;
    pp.forEach(x=>{try{x.delete()}catch{}});
    row.wasmHeapMB=r1((wasm.HEAPU8?.length??0)/2**20); row.rssMB=r1(process.memoryUsage().rss/2**20);
  }catch(e){row.error=String(e.message??e);}
  rows.push(row); console.log(JSON.stringify(row));
}
fs.writeFileSync('out/e1.json',JSON.stringify({env:env(),rows},null,1));
