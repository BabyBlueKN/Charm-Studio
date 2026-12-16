// Plane cut + peg + socket on the six full-size real figures.
import {load} from './e7-colour.mjs'; import {toManifold,Manifold,timed,r1,r3,env} from './lib.mjs'; import fs from 'node:fs'; const out={env:env(),rows:[]};
for(let n=1;n<=6;n++){const d=load(n);const [m,ti]=timed(()=>{const m=toManifold(d);m.numTri();return m;});
 let z=0,best=1e9;for(let h=60;h<110;h+=1){const a=m.slice(h).area();if(a<best){best=a;z=h;}} const [p,tc]=timed(()=>{const p=m.splitByPlane([0,0,1],z);p[0].numTri();p[1].numTri();return p;});const V=m.volume();
 const pieces=p.map(q=>q.decompose().map(x=>x.volume()).sort((a,b)=>b-a).map(v=>r1(v/1000)));
 out.rows.push({figure:n,tris:d.idx.length/3,importMs:Math.round(ti),narrowestHorizontalZ:z,areaMm2:r1(best),cutMs:Math.round(tc),volumeError:Math.abs(p[0].volume()+p[1].volume()-V)/V,piecesAboveCm3:pieces[0].slice(0,5),piecesAbove:pieces[0].length,piecesBelow:pieces[1].length,status:p.map(q=>q.status())});console.log(JSON.stringify(out.rows.at(-1)));}
fs.writeFileSync('out/e10.json',JSON.stringify(out,null,1));
