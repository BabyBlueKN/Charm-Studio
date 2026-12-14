from pathlib import Path
import zipfile,json,copy,uuid,io,hashlib
import numpy as np,trimesh as T
from lxml import etree as E
from PIL import Image,ImageDraw,ImageFont
D=Path(__file__).parent; ROOT=D.parent
CORE='http://schemas.microsoft.com/3dmanufacturing/core/2015/02'; PROD='http://schemas.microsoft.com/3dmanufacturing/production/2015/06'; REL='http://schemas.openxmlformats.org/package/2006/relationships';Q=lambda x:'{'+CORE+'}'+x;P=lambda x:'{'+PROD+'}'+x; uid=lambda:str(uuid.uuid4());xml=lambda x:E.tostring(x,encoding='utf-8',xml_declaration=True)
M={n:T.load(D/(n+'.stl'),force='mesh') for n in json.loads((D/'Validation.json').read_text())['mesh_checks']}

def make(name,parts,template=None):
 if template:
  tz=zipfile.ZipFile(template);root=E.fromstring(tz.read('3D/3dmodel.model'));cfg=E.fromstring(tz.read('Metadata/model_settings.config'));plate=copy.deepcopy(cfg.find('plate'));s=json.loads(tz.read('Metadata/project_settings.config'));s['print_settings_id']=name
  for item in list(plate):
   if item.tag=='model_instance':plate.remove(item)
   elif item.get('key')=='plater_name':item.set('value',name)
  for md in root.findall(Q('metadata')):
   if md.get('name')=='Title':md.text=name
  rs=root.find(Q('resources'));rs.clear();bu=root.find(Q('build'));bu.clear();bu.set(P('UUID'),uid());config=E.Element('config');ass=E.Element('assemble');rel=E.Element('{'+REL+'}Relationships',nsmap={None:REL});files={}
 else:
  root=E.Element(Q('model'),nsmap={None:CORE},unit='millimeter');rs=E.SubElement(root,Q('resources'));bu=E.SubElement(root,Q('build'));files={}
 boxes=[];meshes=[];x=y=30.;row=0
 def meta(n,k,v):E.SubElement(n,'metadata',key=k,value=str(v))
 for i,(key,label) in enumerate(parts,2):
  m=M[key].copy();m.apply_translation(-m.bounds[0]);w,h,_=m.extents
  if x+w>200:x=30.;y+=row+8;row=0
  tr=f'1 0 0 0 1 0 0 0 1 {x:.6f} {y:.6f} 0';pos=np.array([x,y,0]);x+=w+8;row=max(row,h)
  assert y+h<250
  ob=E.SubElement(rs,Q('object'),id=str(i),name=label,type='model');pid=i+100
  if template:
   ob.set(P('UUID'),uid());pth=f'3D/Objects/object_{pid}.model';co=E.SubElement(E.SubElement(ob,Q('components')),Q('component'),objectid=str(pid),transform='1 0 0 0 1 0 0 0 1 0 0 0');co.set(P('path'),'/'+pth);co.set(P('UUID'),uid());mr=E.Element(Q('model'),nsmap={None:CORE,'p':PROD},unit='millimeter');oo=E.SubElement(E.SubElement(mr,Q('resources')),Q('object'),id=str(pid),type='model');oo.set(P('UUID'),uid());
  else:oo=ob
  mesh=E.SubElement(oo,Q('mesh'));vs=E.SubElement(mesh,Q('vertices'));ts=E.SubElement(mesh,Q('triangles'))
  for v in m.vertices:E.SubElement(vs,Q('vertex'),**{k:f'{a:.8f}' for k,a in zip('xyz',v)})
  for f in m.faces:E.SubElement(ts,Q('triangle'),**{k:str(a) for k,a in zip(('v1','v2','v3'),f)})
  it=E.SubElement(bu,Q('item'),objectid=str(i),transform=tr)
  if template:
   it.set(P('UUID'),uid());it.set('printable','1');files[pth]=xml(mr);E.SubElement(rel,'{'+REL+'}Relationship',Target='/'+pth,Id='rel-'+str(i),Type='http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel')
   c=E.SubElement(config,'object',id=str(i));meta(c,'name',label);meta(c,'extruder','1');E.SubElement(c,'metadata',face_count=str(len(m.faces)));pt=E.SubElement(c,'part',id=str(pid),subtype='normal_part',uuid=uid());meta(pt,'name',label);meta(pt,'matrix','1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1');meta(pt,'source_file',key+'.stl');meta(pt,'source_object_id',i-2);meta(pt,'source_volume_id','0');
   for axis in 'xyz':meta(pt,'source_offset_'+axis,0)
   E.SubElement(pt,'mesh_stat',face_count=str(len(m.faces)),edges_fixed='0',degenerate_facets='0',facets_removed='0',facets_reversed='0',backwards_edges='0');mi=E.SubElement(plate,'model_instance');meta(mi,'object_id',i);meta(mi,'instance_id',0);meta(mi,'identify_id',pid);E.SubElement(ass,'assemble_item',object_id=str(i),instance_id='0',transform=tr,offset='0 0 0')
  world=m.vertices+pos;lo=world.min(0);hi=world.max(0);boxes.append({'id':pid,'name':label,'bbox':[float(lo[0]),float(lo[1]),float(hi[0]),float(hi[1])],'area':float(w*h),'layer_height':float(s['layer_height']) if template else .16});meshes.append((world,m.faces,label))
  # Verify serialized mesh before archive, correct 3MF indices and coordinates.
  parsed=T.Trimesh(np.array([[float(v.get(k)) for k in 'xyz'] for v in vs]),np.array([[int(f.get(k)) for k in ('v1','v2','v3')] for f in ts]),process=False);assert parsed.is_watertight and parsed.is_winding_consistent and parsed.body_count==1 and np.allclose(parsed.vertices,m.vertices,atol=1e-7) and np.array_equal(parsed.faces,m.faces)
 files['3D/3dmodel.model']=xml(root)
 if template:
  config.append(plate);config.append(ass);files['Metadata/model_settings.config']=xml(config);files['3D/_rels/3dmodel.model.rels']=xml(rel);files['Metadata/project_settings.config']=json.dumps(s,indent=2).encode();
  for f in ['[Content_Types].xml','_rels/.rels','Metadata/slice_info.config']:files[f]=tz.read(f)
  im=Image.new('RGBA',(512,512),(0,0,0,0));draw=ImageDraw.Draw(im)
  for v,f,l in meshes:
   for face in f:draw.polygon([(float(a*2),float(512-b*2)) for a,b,c in v[face]],fill=(180,160,110,255))
  for fn in ['plate_1.png','plate_no_light_1.png','top_1.png','pick_1.png','plate_1_small.png']:
   buf=io.BytesIO();(im.resize((128,128)) if fn.endswith('small.png') else im).save(buf,format='PNG');files['Metadata/'+fn]=buf.getvalue()
  j=json.loads(tz.read('Metadata/plate_1.json'));j.update(bbox_all=[min(b['bbox'][0] for b in boxes),min(b['bbox'][1] for b in boxes),max(b['bbox'][2] for b in boxes),max(b['bbox'][3] for b in boxes)],bbox_objects=boxes);files['Metadata/plate_1.json']=json.dumps(j).encode()
 else:
  files['[Content_Types].xml']=b'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'
  files['_rels/.rels']=b'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'
 out=D/(name+'.3mf');
 with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED) as z:
  for k,v in files.items():z.writestr(k,v)
 with zipfile.ZipFile(out) as z:
  assert z.testzip() is None
  # Independently reconstruct all archived meshes.
  model=E.fromstring(z.read('3D/3dmodel.model'))
  for o in model.find(Q('resources')):
   mm=E.fromstring(z.read(o.find('.//'+Q('component')).get(P('path')).lstrip('/'))).find('.//'+Q('mesh')) if template else o.find(Q('mesh'))
   re=T.Trimesh([[float(v.get(k)) for k in 'xyz'] for v in mm.find(Q('vertices'))],[[int(t.get(k)) for k in ('v1','v2','v3')] for t in mm.find(Q('triangles'))],process=False);assert re.is_watertight and re.body_count==1 and re.is_winding_consistent
  if template:assert json.loads(z.read('Metadata/project_settings.config'))==s
 # annotated layout image for identification
 im=Image.new('RGB',(1100,750),'white');dr=ImageDraw.Draw(im);font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16);dr.text((20,15),name,fill='black',font=font)
 for v,f,l in meshes:
  scale=5;off=np.array([20-30*scale,65-30*scale]);v2=v[:,:2]*scale+off
  for face in f:dr.polygon([tuple(a) for a in v2[face]],fill='#708b9f')
  dr.text(tuple(v2.min(0)-[0,20]),l,fill='black',font=font)
 im.save(D/(name+'_layout.png'))
 return {'file':out.name,'objects':len(parts),'archive_integrity':True,'reimported_meshes_watertight':True,'preset_template':str(template.name) if template else None,'live_slicing_verified':False,'sha256':hashlib.sha256(out.read_bytes()).hexdigest()}
locks=[(k,k.replace('Lever_','L ').replace('_B',' bore ')) for k in ['Lever_L5_B5.05','Lever_L5_B5.10','Lever_L5_B5.15','Lever_L7_B5.10','Lever_L9_B5.10']]+[(k,k.replace('Jaw_','').replace('_',' ')) for k in sorted(M) if k.startswith('Jaw_')]+[(k,k.replace('Ring_','').replace('_',' / ')) for k in sorted(M) if k.startswith('Ring_')]+[('halfrod',f'Pin half {i}') for i in range(1,5)]
reports=[make('R23_3_Locks_PLA_ToughPlus_X2D',locks,ROOT/'R23_2_X2D_PLA_ToughPlus_Ultra_Precision.3mf'),make('R23_3_Stamp_Groove_PLA_Basic_X2D',[('stamp','Stamp groove 1'),('stamp','Stamp groove 2')],ROOT/'R23_2_Precision/R23_2_X2D_PLA_Groove_Production_Fit.3mf'),make('R23_3_Rim_Coupons_A1_geometry',[('Rim_B5.00','Ear bore 5.00'),('Rim_B5.05','Ear bore 5.05'),('Rim_B5.10','Ear bore 5.10')])]
(D/'Export_Validation.json').write_text(json.dumps(reports,indent=2));print(reports)
