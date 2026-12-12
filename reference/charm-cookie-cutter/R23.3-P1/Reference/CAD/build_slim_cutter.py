"""Build the 15 mm slim cutter from the archived R22.9 bore, retaining original lock mount locations. Requires shapely>=2.1, trimesh, numpy; OpenSCAD for mounting features."""
from pathlib import Path
import numpy as np, trimesh, shapely, subprocess, json
from shapely.geometry import Polygon
from shapely.geometry.polygon import orient
from shapely import constrained_delaunay_triangles, set_precision
ROOT=Path(__file__).resolve().parent
base=trimesh.load(ROOT/'cutter_base.stl',force='mesh')
sec=base.section(plane_origin=[0,0,-10],plane_normal=[0,0,1]);
bore=orient(min([Polygon(x[:,:2]) for x in sec.discrete],key=lambda p:p.area).simplify(.0001,preserve_topology=True),sign=1)
bore=set_precision(bore, .00001)
# rear face z=0; CAD assembly is negative z toward blade.
# Outward lip extension 4 mm beyond 2 mm body wall. Outer edge thick 2.5 mm, root 4 mm.
edge=.75
profiles=[(0,6),(2.5,6),(4,2),(15,edge)]
polys=[orient(set_precision(bore.buffer(w,quad_segs=24),.00001),sign=1) for _,w in profiles]
faces=[]
def ring_coords(p):return list(p.exterior.coords)[:-1]
def vertical(p,z1,z2):
 c=ring_coords(p)
 for i in range(len(c)):
  a,b=c[i],c[(i+1)%len(c)];faces.extend([[(a[0],a[1],z1),(b[0],b[1],z1),(b[0],b[1],z2)],[(a[0],a[1],z1),(b[0],b[1],z2),(a[0],a[1],z2)]])
def strip(outer,inner,zo,zi):
 a=set(ring_coords(outer));b=set(ring_coords(inner)); region=outer.difference(inner)
 assert region.is_valid and region.geom_type=='Polygon'
 for t in constrained_delaunay_triangles(region).geoms:
  pts=list(t.exterior.coords)[:3]; coords=[]
  for p in pts:
   if p in a: z=zo
   elif p in b:z=zi
   else:raise ValueError(('unexpected triangulation vertex',p))
   coords.append((p[0],p[1],z))
  faces.append(coords)
vertical(bore,0,15)
strip(polys[0],bore,0,0)
for (z1,w1),(z2,w2),p,q in zip(profiles,profiles[1:],polys,polys[1:]):
 if w1==w2:vertical(p,z1,z2)
 else:strip(p,q,z1,z2)
strip(polys[-1],bore,15,15)
arr=np.asarray(faces).reshape(-1,3);m=trimesh.Trimesh(vertices=arr,faces=np.arange(len(arr)).reshape(-1,3),process=True);m.fix_normals()
assert m.is_watertight and m.is_winding_consistent and len(m.split())==1
m.apply_transform(trimesh.transformations.reflection_matrix([0,0,0],[0,0,1]));m.fix_normals();m.export(ROOT/'slim_cutter_base.stl')
# Inherited cutouts include parking pocket and keeper access trim. Extend pivot hole down through altered lip; retain exact original mount pads and keeper relief.
s=(ROOT/'Cutter_design.scad').read_text().replace('cutter_base.stl','slim_cutter_base.stl').replace('translate([0,0,-20])linear_extrude(height=17.25)','translate([0,0,-15])linear_extrude(height=12.25)').replace('translate([-2.7,0,-2.85])cylinder(h=3.0','translate([-2.7,0,-4.10])cylinder(h=4.25')
(ROOT/'Slim_Cutter_15mm.scad').write_text(s)
subprocess.run(['openscad','-o',str(ROOT/'slim_cutter_assembly.stl'),str(ROOT/'Slim_Cutter_15mm.scad')],check=True,timeout=120)
final=trimesh.load(ROOT/'slim_cutter_assembly.stl',force='mesh'); final.fix_normals(); print('base',m.volume,m.is_watertight,'final',final.volume,final.is_watertight,len(final.split()),final.bounds)
assert final.is_watertight and final.is_winding_consistent and len(final.split())==1
# Rear-rim-down printing; reflection preserves XY orientation and avoids unintended mirroring of plan view.
final.apply_transform(trimesh.transformations.reflection_matrix([0,0,0],[0,0,1]));final.fix_normals();final.apply_translation([-final.bounds[0,0],-final.bounds[0,1],-final.bounds[0,2]])
final.export(ROOT.parent/'STL'/'Slim_Cutter_15mm_A1.stl')
report={'status':'geometry candidate, not fit or slice approved','bore_source':'R22.9 cutter_base.stl at Z=-10','profile_mm':profiles,'edge_mm':edge,'watertight':bool(final.is_watertight),'single_body':len(final.split())==1,'winding_consistent':bool(final.is_winding_consistent),'bounds_mm':final.bounds.tolist(),'volume_mm3':float(final.volume),'legacy_volume_mm3':19732.2264,'volume_reduction_pct':(1-final.volume/19732.2264)*100,'notes':['Original mount pad geometry retained; pivot hole extended through new lip; full keeper clearance and axial capture not validated.','No Bambu A1 slice or physical test performed.','Bore simplified at 0.0001 mm; offsets computed from bore; tapered outer annuli triangulated.']}
(ROOT.parent/'Slim_Cutter_Validation.json').write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
