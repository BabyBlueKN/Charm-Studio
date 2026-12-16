// What does the engine say about broken meshes, and what does its own merge() fix?
import {Manifold,Mesh,timed,r1,r3,env,organic,soup,weld,meshVolume} from './lib.mjs';
import fs from 'node:fs';
const out={env:env(),cases:[]};
const edges=(idx)=>{const m=new Map(); let dir=0; for(let t=0;t<idx.length;t+=3)for(let k=0;k<3;k++){const a=idx[t+k],b=idx[t+(k+1)%3]; const key=a<b?a+'_'+b:b+'_'+a; const e=m.get(key)??[0,0]; e[a<b?0:1]++; m.set(key,e);} let open=0,over=0,flip=0; for(const [f,b] of m.values()){const n=f+b; if(n===1)open++; else if(n>2)over++; else if(f!==b)flip++;} return {open,over,flip};};
function attempt(name,{pos,idx},truthVol,note){ const row={name,tris:idx.length/3,...edges(idx),note};
  const build=(useMerge,tol)=>{ try{ let me=new Mesh({numProp:3,vertProperties:pos,triVerts:idx}); if(useMerge)me=me.merge(tol); const [m,t]=timed(()=>{const x=new Manifold(me); x.numTri(); return x;}); const st=m.status(); const v=m.volume(); let cut=null; if(st==='NoError'&&m.numTri()>0){const p=m.splitByPlane([0,0,1],5); cut={st:[p[0].status(),p[1].status()],volErr:Math.abs(p[0].volume()+p[1].volume()-v)/Math.abs(v||1),pieces:[p[0].decompose().length,p[1].decompose().length]};} return {status:st,ms:r1(t),vol:r1(v),volVsTruth:truthVol?r3(v/truthVol):undefined,cut}; }catch(e){return {threw:String(e.code??e.message??e).slice(0,80)};} };
  row.direct=build(false); row.afterMerge=build(true); row.afterMergeTol0p02=build(true,0.02); out.cases.push(row); console.log(JSON.stringify(row)); }
const N=60e3; const w=weld(soup(organic(N))); const V=Math.abs(meshVolume(w.pos,w.idx));
const clone=m=>({pos:m.pos.slice(),idx:m.idx.slice()});
attempt('clean welded',w,V);
attempt('raw triangle soup (STL as read)',soup(w),V,'every triangle has its own vertices');
{const s=soup(w); for(let i=0;i<s.pos.length;i++)s.pos[i]+=(Math.sin(i*12.9898)*43758.5453%1)*1e-5; attempt('soup with 1e-5 mm noise',s,V,'rounding like a text STL');}
{const s=soup(w); for(let i=0;i<s.pos.length;i++)s.pos[i]+=(Math.sin(i*12.9898)*43758.5453%1)*5e-3; attempt('soup with 5e-3 mm noise',s,V,'bad exporter rounding');}
{const c=clone(w); c.idx=c.idx.filter((_,i)=>Math.floor(i/3)!==1234); attempt('one missing triangle',c,V);}
{const c=clone(w); const drop=new Set(); for(let t=0;t<c.idx.length/3;t++){const a=c.idx[3*t]; if(c.pos[3*a+2]>58)drop.add(t);} c.idx=c.idx.filter((_,i)=>!drop.has(Math.floor(i/3))); attempt('large open hole ('+drop.size+' tris removed)',c,V);}
{const c=clone(w); for(let t=100;t<160;t++){const a=c.idx[3*t];c.idx[3*t]=c.idx[3*t+1];c.idx[3*t+1]=a;} attempt('60 flipped triangles',c,V);}
{const c=clone(w); for(let i=0;i<c.idx.length;i+=3){const a=c.idx[i];c.idx[i]=c.idx[i+1];c.idx[i+1]=a;} attempt('entire mesh inside-out',c,V);}
{const c=clone(w); const n=new Uint32Array(c.idx.length+30); n.set(c.idx); n.set(c.idx.slice(3000,3030),c.idx.length); attempt('10 duplicated triangles',{pos:c.pos,idx:n},V);}
{const n=w.pos.length/3; const pos=new Float32Array(w.pos.length*2); pos.set(w.pos); for(let i=0;i<n;i++){pos[3*(n+i)]=w.pos[3*i]+40;pos[3*(n+i)+1]=w.pos[3*i+1];pos[3*(n+i)+2]=w.pos[3*i+2];} const idx=new Uint32Array(w.idx.length*2); idx.set(w.idx); for(let i=0;i<w.idx.length;i++)idx[w.idx.length+i]=w.idx[i]+n;
 const A=new Manifold(new Mesh({numProp:3,vertProperties:w.pos,triVerts:w.idx})); const trueUnion=A.add(A.translate([40,0,0])).volume(); attempt('two overlapping closed shells in one file',{pos,idx},trueUnion,'typical AI/kitbash figurine: hair shell pushed into head shell');
 // resolve: decompose the topological shells then union them
 const M=new Manifold(new Mesh({numProp:3,vertProperties:pos,triVerts:idx})); const [u,t]=timed(()=>{const u=Manifold.union(M.decompose()); u.numTri(); return u;}); const row={name:'  -> decompose + union of the shells',ms:r1(t),volVsTruth:r3(u.volume()/trueUnion),pieces:u.decompose().length}; out.cases.push(row); console.log(JSON.stringify(row)); }
{const c=clone(w); for(let i=0;i<c.pos.length;i+=3){ if(c.pos[i]>30){c.pos[i]=60-c.pos[i]-25;} } attempt('self-intersecting single shell (folded)',c,undefined,'no ground truth; checks behaviour only');}
{const c=clone(w); c.pos[300]=NaN; attempt('one NaN coordinate',c,V);}
fs.writeFileSync('out/e3.json',JSON.stringify(out,null,1));
