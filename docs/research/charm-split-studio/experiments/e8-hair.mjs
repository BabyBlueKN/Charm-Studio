// Can a colour region become two closed printable solids? Take the hair region, close it with smooth membranes through the solid, validate with Manifold.
import {load,colourRegions,islands} from './e7-colour.mjs'; import {toManifold,meshVolume,Manifold,r1,r3,env} from './lib.mjs'; import fs from 'node:fs';
const HAIR={1:1,2:1,3:1,4:1,5:1,6:0}; const out={env:env(),rows:[]};
const only=process.argv[2]?[+process.argv[2]]:[1,2,3,4,5,6];
for(const n of only){ const d=load(n),t0=performance.now(); const R=colourRegions(d),t1=performance.now(); const {pos,idx}=d,nF=idx.length/3,nV=pos.length/3; let sel=new Uint8Array(nF); for(let f=0;f<nF;f++)sel[f]=R.reg[f]===HAIR[n]?1:0;
 // smooth the border: majority over a few rings
 for(let it=0;it<30;it++){const nx=sel.slice();for(let f=0;f<nF;f++){let c=0,k=0;for(let e=0;e<3;e++){const g=R.nb[3*f+e];if(g>=0){k++;c+=sel[g];}}if(c>=2)nx[f]=1;else if(c<=k-2)nx[f]=0;}sel=nx;}
 // fill islands: keep only the largest piece on each side
 for(const side of [1,0]){const {id,count}=islands(sel,R.nb);const A=new Float64Array(count),S=new Uint8Array(count);for(let f=0;f<nF;f++){A[id[f]]+=R.area[f];S[id[f]]=sel[f];}let b=-1;for(let i=0;i<count;i++)if(S[i]===side&&(b<0||A[i]>A[b]))b=i;for(let f=0;f<nF;f++)if(sel[f]===side&&id[f]!==b)sel[f]=1-side;}
 // boundary half-edges seen from the hair side
 const next=new Map();let pinched=0;for(let f=0;f<nF;f++)if(sel[f])for(let e=0;e<3;e++){const g=R.nb[3*f+e];if(g>=0&&!sel[g]){const a=idx[3*f+e],b=idx[3*f+(e+1)%3];if(next.has(a))pinched++;next.set(a,b);}}
 const loops=[];const seen=new Set();for(const s of next.keys()){if(seen.has(s))continue;const L=[];let v=s;while(v!==undefined&&!seen.has(v)){seen.add(v);L.push(v);v=next.get(v);}loops.push(L);}
 const row={figure:n,tris:nF,hairSharePct:r1(100*sel.reduce((s,x,f)=>s+x*R.area[f],0)/R.area.reduce((a,b)=>a+b,0)),loops:loops.length,loopLengthsMm:loops.map(L=>Math.round(L.reduce((s,v,i)=>{const w=L[(i+1)%L.length];return s+Math.hypot(pos[3*v]-pos[3*w],pos[3*v+1]-pos[3*w+1],pos[3*v+2]-pos[3*w+2]);},0))).sort((a,b)=>b-a).slice(0,8),pinched};
 if(pinched){row.result='border touches itself; needs clean-up before a membrane';out.rows.push(row);console.log(JSON.stringify(row));continue;}
 // membrane: rings from loop to centre, relaxed to a discrete harmonic surface
 const P=Array.from(pos),cap=[];for(const L of loops){const m=L.length,rings=Math.max(2,Math.min(40,Math.round(m/12)));const c=[0,0,0];for(const v of L)for(let k=0;k<3;k++)c[k]+=pos[3*v+k]/m;const at=[L];for(let r=1;r<rings;r++){const u=r/rings,ring=[];for(let i=0;i<m;i++){ring.push(P.length/3);for(let k=0;k<3;k++)P.push(pos[3*L[i]+k]*(1-u)+c[k]*u);}at.push(ring);}const ce=P.length/3;P.push(...c);
  for(let it=0;it<150;it++)for(let r=1;r<rings;r++){const w=1/(1-r/rings+.02)**0;for(let i=0;i<m;i++){const v=at[r][i],a=at[r-1][i],b=r+1<rings?at[r+1][i]:ce,x=at[r][(i+1)%m],y=at[r][(i+m-1)%m];for(let k=0;k<3;k++)P[3*v+k]=.25*(P[3*a+k]+P[3*b+k]+P[3*x+k]+P[3*y+k]);}}
  for(let r=0;r<rings-1;r++)for(let i=0;i<m;i++){const a=at[r][i],b=at[r][(i+1)%m],c2=at[r+1][i],e=at[r+1][(i+1)%m];cap.push(b,a,c2,b,c2,e);}for(let i=0;i<m;i++)cap.push(at[rings-1][(i+1)%m],at[rings-1][i],ce);}
 const A=[],B=[];for(let f=0;f<nF;f++)(sel[f]?A:B).push(idx[3*f],idx[3*f+1],idx[3*f+2]);for(let i=0;i<cap.length;i+=3){A.push(cap[i],cap[i+1],cap[i+2]);B.push(cap[i+1],cap[i],cap[i+2]);}
 const compact=T=>{const m=new Map(),p=[],q=new Uint32Array(T.length);T.forEach((v,i)=>{let j=m.get(v);if(j===undefined){j=p.length/3;m.set(v,j);p.push(P[3*v],P[3*v+1],P[3*v+2]);}q[i]=j;});return {pos:new Float32Array(p),idx:q};};
 const a=compact(A),b=compact(B),V=meshVolume(pos,idx);row.volumes={whole:r1(V),hair:r1(meshVolume(a.pos,a.idx)),body:r1(meshVolume(b.pos,b.idx))};row.volumeSumError=Math.abs(meshVolume(a.pos,a.idx)+meshVolume(b.pos,b.idx)-V)/V;
const sv=(m,f)=>fs.writeFileSync(f,Buffer.concat([Buffer.from(Uint32Array.of(m.pos.length,m.idx.length).buffer),Buffer.from(m.pos.buffer),Buffer.from(m.idx.buffer)]));sv(a,`out/fig${n}-a.bin`);sv(b,`out/fig${n}-b.bin`);row.capTris=cap.length/3;
 try{const W=toManifold({pos,idx}),MA=toManifold(a),MB=toManifold(b);row.status=[MA.status(),MB.status()];const ov=MA.intersect(MB).volume(),outA=MA.subtract(W).volume(),outB=MB.subtract(W).volume();row.overlapPct=r3(100*ov/V);row.outsidePct=[r3(100*outA/V),r3(100*outB/V)];row.valid=row.status.every(s=>s==='NoError')&&ov/V<1e-4&&Math.max(outA,outB)/V<1e-4;}catch(e){row.threw=String(e.code??e.message).slice(0,80);}
 row.ms={regions:Math.round(t1-t0),total:Math.round(performance.now()-t0)};fs.writeFileSync(`out/fig${n}.lab`,sel);out.rows.push(row);console.log(JSON.stringify(row)); }
fs.writeFileSync('out/e8.json',JSON.stringify(out,null,1));
