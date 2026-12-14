from pathlib import Path
import trimesh as T, numpy as np, math,json
from shapely.geometry import Polygon,GeometryCollection
from shapely.affinity import rotate
from functools import lru_cache
D=Path(__file__).parent
names=['stamp','halfrod']+[p.stem for p in D.glob('*.stl') if p.stem.startswith(('Jaw_','Ring_','Rim_')) or '_B' in p.stem]
M={n:T.load(D/(n+'.stl'),force='mesh') for n in sorted(set(names))}
A={}
for n,m in M.items():
 m=m.copy();assert m.is_watertight and m.is_winding_consistent and m.body_count==1 and m.volume>0
 if n.startswith(('Lever_','Rim_')) or n=='stamp':m.apply_transform(T.transformations.rotation_matrix(-math.pi,[1,0,0]))
 elif n.startswith('Jaw_'):m.apply_transform(T.transformations.rotation_matrix(math.pi/2,[0,1,0]))
 elif n.startswith('Ring_'):m.apply_translation([-1.7,0,-5.35])
 elif n=='halfrod':
  m.apply_transform(T.transformations.rotation_matrix(-math.pi/2,[1,0,0]));n2=m.copy();n2.apply_transform(T.transformations.rotation_matrix(math.pi,[0,0,1],point=[-1.7,0,0]));A['rod_other_half']=n2
 A[n]=m
@lru_cache(None)
def sec(n,z):
 p=A[n].section(plane_normal=[0,0,1],plane_origin=[0,0,z]);q=GeometryCollection()
 if p is not None:
  for r in p.discrete:
   if len(r)>3:q=q.symmetric_difference(Polygon(r[:,:2]).buffer(0))
 return q
zs=[-5.3,-4.5,-4.15,-3.9,-3.01,-2.4,-2.01,-1.9,-1.01,-.4,-.30,-.10,.05,.3,.8,1.17,1.5,2.,2.5,3.,3.5,3.7,4.,4.8,5.9]
def overlap(a,b):return round(max(sec(a,z).intersection(sec(b,z)).area for z in zs),6)
def angular(a,b,ang):return max(rotate(sec(a,z),ang,origin=(-1.7,0)).intersection(sec(b,z)).area for z in zs)
r={'status':'prototype coupons; sampled geometry only; no live slicing or physical verification','mesh_checks':{},'sampled_overlap_mm2':{},'rotation':{}}
for n,m in M.items():
 z=m.vertices[m.faces][:,:,2].min(1); norm=m.face_normals[:,2];bad=(norm<-.7071)&(z>m.bounds[0,2]+.01);r['mesh_checks'][n]={'watertight':bool(m.is_watertight),'single_body':m.body_count==1,'volume_mm3':round(m.volume,3),'steep_downward_face_area_above_bed_mm2':round(float(m.area_faces[bad].sum()),4)}
for n in M:
 if n.startswith('Jaw_'):
  for b in ['stamp','Rim_B5.05']:r['sampled_overlap_mm2'][n+' vs '+b]=overlap(n,b)
 if n.startswith('Ring_'):
  for b in ['Rim_B5.05','halfrod','rod_other_half']:r['sampled_overlap_mm2'][n+' vs '+b]=overlap(n,b)
 if n.startswith(('Lever_','Rim_')):
  for b in ['halfrod','rod_other_half']:r['sampled_overlap_mm2'][n+' vs '+b]=overlap(n,b)
 if n.startswith('Lever_'):
  for b in ['Rim_B5.05','stamp','Jaw_standard_0.05','Jaw_firm_0.05']:
   vals=[angular(n,b,a) for a in range(0,91,3)]
   r['rotation'][n+' vs '+b]={'locked':round(vals[0],6),'parked':round(vals[-1],6),'max_sampled_sweep':round(max(vals),6),'max_at_deg':int(np.argmax(vals)*3)}
(D/'Validation.json').write_text(json.dumps(r,indent=2));print(json.dumps(r,indent=2))
