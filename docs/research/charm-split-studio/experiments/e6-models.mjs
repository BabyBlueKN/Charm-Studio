import {Manifold} from './lib.mjs'; import fs from 'node:fs';
const q=64; const torso=Manifold.cylinder(70,17,17,q), head=Manifold.sphere(16,q).translate([0,0,82]);
const arm=s=>Manifold.cylinder(50,6,6,q).rotate([0,s*90,0]).translate([s*12,0,58]);
const fig=Manifold.union([torso,head,arm(1),arm(-1)]); const pack=Manifold.cube([24,14,60]).translate([-12,16,0]).subtract(torso);
const [h,b1]=fig.splitByPlane([0,0,1],70); const [ar,b2]=b1.splitByPlane([1,0,0],17); const [al,b3]=b2.splitByPlane([-1,0,0],17);
const drop=m=>{const b=m.boundingBox(); return m.translate([-(b.min[0]+b.max[0])/2,-(b.min[1]+b.max[1])/2,-b.min[2]]);};
const J=m=>{const g=m.getMesh(),b=m.boundingBox(); return {positions:[...g.vertProperties],indices:[...g.triVerts],w:b.max[0]-b.min[0],d:b.max[1]-b.min[1],h:b.max[2],vol:m.volume()};};
const o={whole:J(drop(fig)),torso:J(drop(b3)),head:J(drop(h)),armR:J(drop(ar.rotate([0,-90,0]))),armL:J(drop(al.rotate([0,90,0]))),body:J(fig),pack:J(pack)};
o.body.abs=o.pack.abs=true; for(const k in o)console.log(k,o[k].vol.toFixed(0),o[k].h.toFixed(1)); fs.writeFileSync('out/e6-models.json',JSON.stringify(o));
