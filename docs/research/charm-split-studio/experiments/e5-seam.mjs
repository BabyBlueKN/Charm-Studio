// Natural seam from two clicks, no AI: concavity-weighted geodesic distance -> fuzzy band -> min cut.
import {Manifold,timed,r1,r3,env} from './lib.mjs';
import fs from 'node:fs';
class Heap{constructor(n){this.k=new Float64Array(n*4+16);this.v=new Uint32Array(n*4+16);this.n=0;} push(k,v){let i=this.n++; while(i>0){const p=(i-1)>>1; if(this.k[p]<=k)break; this.k[i]=this.k[p];this.v[i]=this.v[p]; i=p;} this.k[i]=k;this.v[i]=v;} pop(){const rk=this.k[0],rv=this.v[0]; const k=this.k[--this.n],v=this.v[this.n]; let i=0; for(;;){let c=2*i+1; if(c>=this.n)break; if(c+1<this.n&&this.k[c+1]<this.k[c])c++; if(this.k[c]>=k)break; this.k[i]=this.k[c];this.v[i]=this.v[c]; i=c;} this.k[i]=k;this.v[i]=v; return [rk,rv];}}
function graph(pos,idx){ const nF=idx.length/3; const map=new Map(); const nb=new Int32Array(nF*3).fill(-1); const len=new Float32Array(nF*3), ang=new Float32Array(nF*3); const c=new Float32Array(nF*3),nn=new Float32Array(nF*3),area=new Float32Array(nF);
  for(let f=0;f<nF;f++){const a=idx[3*f]*3,b=idx[3*f+1]*3,d=idx[3*f+2]*3; const ux=pos[b]-pos[a],uy=pos[b+1]-pos[a+1],uz=pos[b+2]-pos[a+2],vx=pos[d]-pos[a],vy=pos[d+1]-pos[a+1],vz=pos[d+2]-pos[a+2]; let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx; const l=Math.hypot(x,y,z)||1e-30; area[f]=l/2; nn[3*f]=x/l;nn[3*f+1]=y/l;nn[3*f+2]=z/l; for(let k=0;k<3;k++)c[3*f+k]=(pos[a+k]+pos[b+k]+pos[d+k])/3;}
  const nV=pos.length/3; for(let f=0;f<nF;f++)for(let k=0;k<3;k++){const a=idx[3*f+k],b=idx[3*f+(k+1)%3]; const key=a<b?a*nV+b:b*nV+a; const o=map.get(key); const L=Math.hypot(pos[3*a]-pos[3*b],pos[3*a+1]-pos[3*b+1],pos[3*a+2]-pos[3*b+2]); len[3*f+k]=L; if(o===undefined)map.set(key,3*f+k); else {const g=(o/3)|0; nb[3*f+k]=g; nb[o]=f; const dot=Math.max(-1,Math.min(1,nn[3*f]*nn[3*g]+nn[3*f+1]*nn[3*g+1]+nn[3*f+2]*nn[3*g+2])); const s=(c[3*g]-c[3*f])*nn[3*f]+(c[3*g+1]-c[3*f+1])*nn[3*f+1]+(c[3*g+2]-c[3*f+2])*nn[3*f+2]; const A=Math.acos(dot)*(s>0?1:-1); ang[3*f+k]=A; ang[o]=A; }}
  return {nF,nb,len,ang,c,nn,area}; }
function dijkstra(g,seeds,w){ const d=new Float64Array(g.nF).fill(Infinity); const h=new Heap(g.nF); for(const s of seeds){d[s]=0;h.push(0,s);} while(h.n){const [k,f]=h.pop(); if(k>d[f])continue; for(let e=0;e<3;e++){const q=g.nb[3*f+e]; if(q<0)continue; const nd=k+w[3*f+e]; if(nd<d[q]){d[q]=nd;h.push(nd,q);}}} return d; }
// Dinic on the fuzzy band only
function mincut(g,band,A,B,cap){ const id=new Int32Array(g.nF).fill(-1); let n=2; for(const f of band)id[f]=n++; const head=new Int32Array(n).fill(-1),to=[],nx=[],cp=[]; const add=(u,v,c,r)=>{to.push(v);cp.push(c);nx.push(head[u]);head[u]=to.length-1; to.push(u);cp.push(r);nx.push(head[v]);head[v]=to.length-1;};
  for(const f of band)for(let e=0;e<3;e++){const q=g.nb[3*f+e]; if(q<0)continue; const c=cap[3*f+e]; if(id[q]>=0){if(q>f)add(id[f],id[q],c,c);} else if(A[q])add(0,id[f],c,0); else if(B[q])add(id[f],1,c,0);}
  const lvl=new Int32Array(n),it=new Int32Array(n); let flow=0,phases=0; const Q=new Int32Array(n); const eps=1e-9;
  for(;;){ lvl.fill(-1); lvl[0]=0; let qh=0,qt=0; Q[qt++]=0; while(qh<qt){const u=Q[qh++]; for(let e=head[u];e>=0;e=nx[e])if(cp[e]>eps&&lvl[to[e]]<0){lvl[to[e]]=lvl[u]+1;Q[qt++]=to[e];}} if(lvl[1]<0)break; phases++; it.set(head);
    for(;;){ const st=[]; let u=0; let found=false; for(;;){ if(u===1){found=true;break;} let e=it[u]; while(e>=0&&!(cp[e]>eps&&lvl[to[e]]===lvl[u]+1))e=nx[e]; it[u]=e; if(e>=0){st.push(e);u=to[e];} else {lvl[u]=-1; if(!st.length)break; const pe=st.pop(); u=to[pe^1];}} if(!found)break; let m=Infinity; for(const e of st)m=Math.min(m,cp[e]); for(const e of st){cp[e]-=m;cp[e^1]+=m;} flow+=m; } }
  const side=new Uint8Array(g.nF); for(let f=0;f<g.nF;f++)if(A[f])side[f]=1; for(const f of band)if(lvl[id[f]]>=0)side[f]=1; return {side,flow,phases}; }
export function seam(pos,idx,pickA,pickB){ const t0=performance.now(); const g=graph(pos,idx); const t1=performance.now();
  const meanLen=g.len.reduce((a,b)=>a+b,0)/g.len.length; const w=new Float64Array(g.nF*3),cap=new Float64Array(g.nF*3);
  for(let f=0;f<g.nF;f++)for(let e=0;e<3;e++){const q=g.nb[3*f+e]; if(q<0)continue; const a=g.ang[3*f+e]; const conc=a>0?a:-0.15*a; const dist=Math.hypot(g.c[3*f]-g.c[3*q],g.c[3*f+1]-g.c[3*q+1],g.c[3*f+2]-g.c[3*q+2]); const curv=conc/Math.max(dist,1e-6); w[3*f+e]=dist*(1+20*Math.max(0,a)/ (Math.max(dist,1e-6)) *1); cap[3*f+e]=g.len[3*f+e]/(1+30*Math.max(0,a)/Math.max(dist,1e-6)*meanLen+ (a>0.2?50*a:0)); }
  const near=p=>{let b=-1,bd=Infinity;for(let f=0;f<g.nF;f++){const d=(g.c[3*f]-p[0])**2+(g.c[3*f+1]-p[1])**2+(g.c[3*f+2]-p[2])**2;if(d<bd){bd=d;b=f;}}return b;};
  const dA=dijkstra(g,[near(pickA)],w),dB=dijkstra(g,[near(pickB)],w); const t2=performance.now();
  const A=new Uint8Array(g.nF),B=new Uint8Array(g.nF),band=[]; for(let f=0;f<g.nF;f++){const r=(dB[f]-dA[f])/(dA[f]+dB[f]+1e-12); if(r>0.45)A[f]=1; else if(r<-0.45)B[f]=1; else band.push(f);} const mc=mincut(g,band,A,B,cap); const t3=performance.now();
  const loopPts=[]; let loopLen=0; for(let f=0;f<g.nF;f++)for(let e=0;e<3;e++){const q=g.nb[3*f+e]; if(q>f&&mc.side[f]!==mc.side[q]){const a=idx[3*f+e],b=idx[3*f+(e+1)%3]; loopPts.push([(pos[3*a]+pos[3*b])/2,(pos[3*a+1]+pos[3*b+1])/2,(pos[3*a+2]+pos[3*b+2])/2]); loopLen+=g.len[3*f+e];}}
  return {g,side:mc.side,ms:{adjacency:r1(t1-t0),distances:r1(t2-t1),minCut:r1(t3-t2),total:r1(t3-t0)},band:band.length,phases:mc.phases,loopPts,loopLen}; }
if(process.argv[1].endsWith('e5-seam.mjs')){
  const out={env:env(),rows:[]};
  const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*k/4;};
  const cap=(p,a,b,r)=>{const pa=[p[0]-a[0],p[1]-a[1],p[2]-a[2]],ba=[b[0]-a[0],b[1]-a[1],b[2]-a[2]]; const h=Math.max(0,Math.min(1,(pa[0]*ba[0]+pa[1]*ba[1]+pa[2]*ba[2])/(ba[0]**2+ba[1]**2+ba[2]**2))); return Math.hypot(pa[0]-ba[0]*h,pa[1]-ba[1]*h,pa[2]-ba[2]*h)-r;};
  for(const [blend,edge] of [[0.5,1.6],[4,1.6],[4,1.0],[8,1.6],[4,0.7]]){
    // head r16 at z62, neck capsule r6, torso capsule r17 z0..30, arms r6
    const sdf=p=>{const head=Math.hypot(p[0],p[1],p[2]-66)-16; const neck=cap(p,[0,0,38],[0,0,60],6); const torso=cap(p,[0,0,0],[0,0,28],17); const L=cap(p,[14,0,30],[44,0,4],6),R=cap(p,[-14,0,30],[-44,0,4],6); let d=smin(head,neck,blend); d=smin(d,torso,blend); d=smin(d,L,blend); d=smin(d,R,blend); return -d;};
    const [m,tb]=timed(()=>{const m=Manifold.levelSet(sdf,{min:[-55,-25,-22],max:[55,25,86]},edge); m.numTri(); return m;}); const me=m.getMesh(); const pos=me.vertProperties,idx=me.triVerts;
    // ground truth: narrowest horizontal section between head and torso
    let best=[1e9,0]; for(let z=44;z<56;z+=0.25){const a=m.slice(z).area(); if(a<best[0])best=[a,z];} let zs=[]; for(let z=44;z<56;z+=0.25){if(m.slice(z).area()<best[0]*1.02)zs.push(z);}
    for(const [label,A,B,kind] of [['head|body',[0,16,66],[0,17,14],'neck'],['arm|body',[44,6,4],[0,17,14],'shoulder']]){ const s=seam(pos,idx,A,B); const z=s.loopPts.map(p=>p[2]); const mean=z.reduce((a,b)=>a+b,0)/z.length; let mn=Math.min(...z),mx=Math.max(...z); const row={model:`blend ${blend} mm`,tris:idx.length/3,pick:label,ms:s.ms,bandFaces:s.band,loopLenMm:r1(s.loopLen),seamZ:[r1(mn),r1(mean),r1(mx)],neckNarrowestZ:kind==='neck'?[zs[0],zs.at(-1)]:undefined,minCircumferenceMm:kind==='neck'?r1(2*Math.sqrt(Math.PI*best[0])):undefined,selectedFaces:s.side.reduce((a,b)=>a+b,0)};
      if(kind==='shoulder'){const x=s.loopPts.map(p=>p[0]); row.seamX=[r1(Math.min(...x)),r1(Math.max(...x))];}
      out.rows.push(row); console.log(JSON.stringify(row)); } }
  fs.writeFileSync('out/e5.json',JSON.stringify(out,null,1));
}
