// Hollow cut, region-limited cut, curved cut, pegs with clearance, colour/UV/source-id survival
import {Manifold,Mesh,CrossSection,timed,r1,r3,env,organic,soup,weld,toManifold,meshVolume} from './lib.mjs';
import fs from 'node:fs';
const out={env:env()}; const log=(k,v)=>{out[k]=v; console.log(k,JSON.stringify(v));};
const N=300e3; const body=toManifold(weld(soup(organic(N))));
// A. hollow shell (helmet-like): the cut must leave a ring, never a filled disc
{ const inner=toManifold(weld(soup(organic(N,57)))); const [shell,t]=timed(()=>{const s=body.subtract(inner); s.numTri(); return s;});
  const [p,tc]=timed(()=>{const p=shell.splitByPlane([0,0,1],5); p[0].numTri(); p[1].numTri(); return p;});
  const ring=shell.slice(5); const solidDisc=body.slice(5);
  log('hollow',{shellTris:shell.numTri(),makeShellMs:r1(t),cutMs:r1(tc),ringAreaMm2:r1(ring.area()),filledDiscAreaMm2:r1(solidDisc.area()),ringContours:ring.numContour(),
   areaAddedByCut:r1(p[0].surfaceArea()+p[1].surfaceArea()-shell.surfaceArea()),expectedAreaAdded:r1(2*ring.area()),volErrRel:Math.abs(p[0].volume()+p[1].volume()-shell.volume())/shell.volume(),status:[p[0].status(),p[1].status()]}); }
// B. region-limited cut: torso with two arms; a plane through one arm must not touch the rest
{ const arm=s=>Manifold.cylinder(90,9,9,96).rotate([0,0,0]).translate([s*70,0,-45]); const bridge=s=>Manifold.cube([40,16,16],true).translate([s*52,0,38]);
  const fig=Manifold.union([body,arm(1),arm(-1),bridge(1),bridge(-1)]); fig.numTri();
  const z=-30; const full=fig.splitByPlane([0,0,1],z); const below=full[1].decompose();
  // limited: cap loops at plane -> pick the loop containing the click point -> thin bounded blade
  const sec=fig.slice(z).decompose(); const pick=sec.filter(c=>{const b=c.bounds(); return b.min[0]>55;});
  const [lim,tl]=timed(()=>{ // component-select method: split, decompose the far side, glue back everything not picked
    const [a,b]=fig.splitByPlane([0,0,1],z); const parts=b.decompose(); const chosen=parts.filter(q=>q.boundingBox().min[0]>55); const rest=parts.filter(q=>!chosen.includes(q)); const keep=Manifold.union([a,...rest]); keep.numTri(); return {keep,chosen,n:parts.length};});
  log('regionLimited',{figTris:fig.numTri(),loopsAtPlane:sec.length,loopsPicked:pick.length,piecesFromInfinitePlane:full[0].decompose().length+below.length,componentMethodMs:r1(tl),
    keepPieces:lim.keep.decompose().length,chosenPieces:lim.chosen.length,volErrRel:Math.abs(lim.keep.volume()+lim.chosen[0].volume()-fig.volume())/fig.volume(),
    keepStatus:lim.keep.status(),weldScarTris:lim.keep.numTri()+lim.chosen[0].numTri()-fig.numTri()});
  // bounded-blade method: cut with a prism around only the picked loop; never disturbs the other side
  const [bl,tb]=timed(()=>{ const blade=pick[0].offset(1,'Round').extrude(400).translate([0,0,z-400]); const [inn,outp]=fig.split(blade); inn.numTri(); outp.numTri(); return {inn,outp,n:inn.decompose().length};});
  log('regionLimitedBlade',{ms:r1(tb),innPieces:bl.n,outPieces:bl.outp.decompose().length,volErrRel:Math.abs(bl.inn.volume()+bl.outp.volume()-fig.volume())/fig.volume(),caution:'prism also cuts anything else inside its column'}); }
// C. curved cut: height-field blade z=f(x,y) as a solid half-space with a wavy lid
{ const L=90,n=96; const f=(x,y)=>6*Math.sin(x/14)+4*Math.cos(y/11); const v=[],t=[]; const id=(i,j)=>j*(n+1)+i;
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){const x=-L+2*L*i/n,y=-L+2*L*j/n; v.push(x,y,f(x,y));} const base=v.length/3; for(let j=0;j<=n;j++)for(let i=0;i<=n;i++)v.push(-L+2*L*i/n,-L+2*L*j/n,-L);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const a=id(i,j),b=id(i+1,j),c=id(i,j+1),d=id(i+1,j+1); t.push(a,b,d,a,d,c); t.push(base+a,base+d,base+b,base+a,base+c,base+d);}
  for(let i=0;i<n;i++){ let a=id(i,0),b=id(i+1,0); t.push(a,base+a,base+b,a,base+b,b); a=id(i,n);b=id(i+1,n); t.push(a,b,base+b,a,base+b,base+a); a=id(0,i);b=id(0,i+1); t.push(a,b,base+b,a,base+b,base+a); a=id(n,i);b=id(n,i+1); t.push(a,base+a,base+b,a,base+b,b); }
  const blade=toManifold({pos:new Float32Array(v),idx:new Uint32Array(t)}); const [p,tc]=timed(()=>{const p=body.split(blade); p[0].numTri();p[1].numTri(); return p;});
  log('curved',{bladeStatus:blade.status(),bladeTris:blade.numTri(),cutMs:r1(tc),pieces:[p[0].decompose().length,p[1].decompose().length],volErrRel:Math.abs(p[0].volume()+p[1].volume()-body.volume())/body.volume(),matedVolumeOverlapMm3:p[0].intersect(p[1]).volume()}); }
// D. peg and socket with 0.20 mm clearance per side
{ const [a,b]=body.splitByPlane([0,0,1],5); const c=0.20; const peg=Manifold.cylinder(16,4,4,64,true).translate([0,0,5]); const sock=Manifold.cylinder(16+2*c,4+c,4+c,64,true).translate([0,0,5]);
  const [r,t]=timed(()=>{const top=a.subtract(sock), bot=b.add(peg); top.numTri(); bot.numTri(); return {top,bot};});
  const lifted=r.top.translate([0,0,0.01]); const [g,tg]=timed(()=>lifted.minGap(r.bot.translate([0,0,0]),1)); const inter=r.top.intersect(r.bot);
  log('peg',{bothBooleansMs:r1(t),status:[r.top.status(),r.bot.status()],overlapMm3:inter.volume(),minGapMs:r1(tg),minGapAfter0p01Lift:r3(g),minWallBeyondSocket:'not measured here'}); }
// E. attributes: UV + colour per corner, plus which source triangle each result triangle came from
{ const w=weld(soup(organic(N))); const nv=w.pos.length/3; const vp=new Float32Array(nv*8); for(let i=0;i<nv;i++){const x=w.pos[3*i],y=w.pos[3*i+1],z=w.pos[3*i+2]; vp.set([x,y,z,x/200+.5,y/200+.5,(z+70)/140,x>0?1:0,.25],i*8);}
  const nT=w.idx.length/3; const faceID=new Uint32Array(nT); for(let i=0;i<nT;i++)faceID[i]=i; const oid=Manifold.reserveIDs(1);
  const m=new Manifold(new Mesh({numProp:8,vertProperties:vp,triVerts:w.idx,faceID,runIndex:new Uint32Array([0,w.idx.length]),runOriginalID:new Uint32Array([oid])}));
  const [p,t]=timed(()=>{const p=m.splitByPlane([.3,.2,1],4); p[0].numTri(); p[1].numTri(); return p;}); const g=p[0].getMesh(); let fromSrc=0,cap=0,uvErr=0;
  for(let r=0;r<g.runOriginalID.length;r++){const s=g.runIndex[r],e=g.runIndex[r+1]; const isSrc=g.runOriginalID[r]===oid; if(isSrc)fromSrc+=(e-s)/3; else cap+=(e-s)/3; if(isSrc)for(let k=s;k<e;k++){const o=g.triVerts[k]*g.numProp; uvErr=Math.max(uvErr,Math.abs(g.vertProperties[o+3]-(g.vertProperties[o]/200+.5)),Math.abs(g.vertProperties[o+4]-(g.vertProperties[o+1]/200+.5)));}}
  let srcOk=0,srcN=0; for(let r=0;r<g.runOriginalID.length;r++) if(g.runOriginalID[r]===oid) for(let k=g.runIndex[r]/3;k<g.runIndex[r+1]/3;k++){srcN++; if(g.faceID[k]<nT)srcOk++;}
  log('attributes',{cutMs:r1(t),numProp:g.numProp,trisFromSource:fromSrc,capTris:cap,maxUvError:uvErr,validSourceFaceIds:srcOk+'/'+srcN}); }
fs.writeFileSync('out/e2.json',JSON.stringify(out,null,1));
