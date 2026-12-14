exec(open('validate.py').read().split("r={'status'")[0])
from shapely.geometry import Point
out={}
for a in ['Lever_L5_B5.10','Lever_L7_B5.10','Lever_L9_B5.10']:
 for b in ['Rim_B5.05','Jaw_standard_0.05','Jaw_firm_0.05','stamp']:
  v=0;loc=None
  for ang in range(0,91,3):
   for z in zs:
    q=sec(a,z)
    if z<1.15:q=q.difference(Point(8.1,0).buffer(1.91,resolution=48))
    area=rotate(q,ang,origin=(-1.7,0)).intersection(sec(b,z)).area
    if area>v:v=area;loc=[ang,z]
  out[a+' vs '+b]={'maximum_non_dimple_overlap_mm2':round(v,6),'location_angle_z':loc}
print(out);p=D/'Validation.json';r=json.loads(p.read_text());r['rotation_excluding_dimple']=out;p.write_text(json.dumps(r,indent=2))
