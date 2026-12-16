import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url';
const { organic } = await import(pathToFileURL(process.argv[2]+'/lib.mjs').href);
const req=createRequire(import.meta.url); const p=req.resolve('replicad-opencascadejs/wasm'); const js=req.resolve('replicad-opencascadejs');
const init=(await import(pathToFileURL(js).href)).default; const oc=await init({wasmBinary:readFileSync(p)}); const n=+process.argv[3]; const {pos,idx}=organic(n); const t0=performance.now(); const row={tris:idx.length/3};
try{ const sew=new oc.BRepBuilderAPI_Sewing(1e-3,true,true,true,false); const P=i=>new oc.gp_Pnt(pos[3*i],pos[3*i+1],pos[3*i+2]);
 for(let t=0;t<idx.length;t+=3){const E=(a,b)=>new oc.BRepBuilderAPI_MakeEdge(P(a),P(b)).Edge(); const poly=new oc.BRepBuilderAPI_MakeWire(E(idx[t],idx[t+1]),E(idx[t+1],idx[t+2]),E(idx[t+2],idx[t])); const f=new oc.BRepBuilderAPI_MakeFace(poly.Wire(),true); sew.Add(f.Face()); poly.delete();f.delete();}
 row.facesMs=Math.round(performance.now()-t0); sew.Perform(new oc.Message_ProgressRange()); const sh=sew.SewedShape(); row.sewnMs=Math.round(performance.now()-t0); row.type=String(sh.ShapeType()?.value??sh.ShapeType());
 const solid=new oc.BRepBuilderAPI_MakeSolid(oc.TopoDS.Shell(sh)).Solid(); const box=new oc.BRepPrimAPI_MakeBox(new oc.gp_Pnt(-100,-100,3.7),new oc.gp_Pnt(100,100,100)).Shape(); const t=performance.now(); const c=new oc.BRepAlgoAPI_Common(solid,box,new oc.Message_ProgressRange()); row.cutMs=Math.round(performance.now()-t); row.done=c.IsDone();
}catch(e){row.error=String(e?.message??e).slice(0,160);} row.rssMB=Math.round(process.memoryUsage().rss/2**20); console.log(JSON.stringify(row));
