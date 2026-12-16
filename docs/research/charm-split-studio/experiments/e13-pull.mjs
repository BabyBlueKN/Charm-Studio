// Can the hair be slid off in one straight move? Real collision test: move the hair in steps and measure how much solid overlaps the body.
import {rd} from './e12-strict.mjs'; import {Manifold,Mesh,r1,r3,env} from './lib.mjs'; import fs from 'node:fs';
const out={env:env(),note:'overlap in mm3, simplified to 0.03 mm, rigid straight move, no clearance',rows:[]};const only=process.argv[2].split(',').map(Number);
for(const n of only){const t0=performance.now(),A=rd(`out/n${n}-a.bin`),B=rd(`out/n${n}-b.bin`);
 const N=[],W=[];for(let f=0;f<A.src.length;f++){if(A.src[f]>=0)continue;const [a,b,c]=[0,1,2].map(e=>3*A.idx[3*f+e]),p=A.pos;const u=[0,1,2].map(k=>p[b+k]-p[a+k]),v=[0,1,2].map(k=>p[c+k]-p[a+k]);const x=u[1]*v[2]-u[2]*v[1],y=u[2]*v[0]-u[0]*v[2],z=u[0]*v[1]-u[1]*v[0],l=Math.hypot(x,y,z);if(l<1e-12)continue;N.push([x/l,y/l,z/l]);W.push(l/2);}
 const tot=W.reduce((a,b)=>a+b,0),D=[];for(let i=0;i<500;i++){const z=1-2*(i+.5)/500,ph=i*2.399963,s=Math.sqrt(1-z*z),d=[s*Math.cos(ph),s*Math.sin(ph),z];let j=0;for(let f=0;f<N.length;f++){const q=N[f][0]*d[0]+N[f][1]*d[1]+N[f][2]*d[2];if(q>.02)j+=W[f]*q;}D.push([j/tot,d]);}D.sort((a,b)=>a[0]-b[0]);
 const mk=m=>{const q=new Mesh({numProp:3,vertProperties:m.pos,triVerts:m.idx});q.merge?.();return new Manifold(q).simplify(.03);};const a=mk(A),b=mk(B);const V=a.volume();
 const sweep=d=>{let worst=0,at=0;for(const s of [.5,1.5,3,5,8,12,18,26,40,60,90,130]){const v=a.translate(d.map(x=>x*s)).intersect(b).volume();if(v>worst){worst=v;at=s;}}return {worst,at};};
 const R=D.slice(0,14).map(([jam,d])=>({dir:d.map(r3),jamPct:r1(100*jam),...sweep(d)})).sort((x,y)=>x.worst-y.worst);const g=R[0];
 const row={figure:n,best:{...g,worst:r1(g.worst),pctOfHair:r3(100*g.worst/V)},others:R.slice(1,4).map(x=>r1(x.worst)),ms:Math.round(performance.now()-t0)};out.rows.push(row);console.log(JSON.stringify(row));}
fs.writeFileSync('out/e13.json',JSON.stringify(out,null,1));
