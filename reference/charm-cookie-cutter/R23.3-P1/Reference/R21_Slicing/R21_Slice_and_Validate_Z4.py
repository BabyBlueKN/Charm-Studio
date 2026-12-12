"""Run the local, existing X2D slicer only on mechanically reviewed projects.
Never sends jobs to the physical printer. Output is a candidate until send-dialog validation.
"""
from pathlib import Path
import copy, argparse, hashlib, json, re, subprocess, sys, zipfile, statistics, collections
import xml.etree.ElementTree as ET
ROOT=Path(__file__).resolve().parent


def require(ok,msg):
 if not ok:raise RuntimeError(msg)

def inspect(path,stamp,expected_objects=None,base_layer=.16,first=.16,transition=4.0):
 with zipfile.ZipFile(path) as z:
  require(z.testzip() is None,'ZIP integrity failure');files=[n for n in z.namelist() if re.fullmatch(r'Metadata/plate_\d+\.gcode',n)];require(len(files)==1,'Expected exactly one sliced plate')
  n=files[0];raw=z.read(n);require(hashlib.md5(raw).hexdigest().lower()==z.read(n+'.md5').decode().strip().lower(),'G-code checksum mismatch');text=raw.decode(errors='replace')
  def setting(k):
   m=re.search(r'^; '+re.escape(k)+r'\s*=\s*(.*?)\s*$',text,re.M);return m.group(1) if m else None
  fmap=[2,1] if stamp else [2];require(setting('filament_map')==','.join(map(str,fmap)),'G-code nozzle mapping wrong')
  require(setting('nozzle_diameter')=='0.2,0.4','G-code nozzle diameter metadata mismatch')
  require(setting('sparse_infill_density')=='100%','Infill is not 100%')
  s=json.loads(z.read('Metadata/project_settings.config'));require(s.get('enable_support')=='0','Supports enabled');require(s.get('enable_prime_tower')=='0','Prime tower enabled')
  names=s.get('filament_settings_id',[]);require(len(names)==len(fmap),'Wrong filament slot count')
  if stamp:require('PLA Basic' in names[0] and 'PLA Tough+' in names[1],'Unexpected stamp filament profiles')
  else:require('PETG' in names[0],'Unexpected hardware filament profile')
  info=ET.fromstring(z.read('Metadata/slice_info.config'));header={q.get('key'):q.get('value') for q in info.findall('header/header_item')};require(header.get('X-BBL-Client-Version')=='02.09.01.70','Not sliced with tested 2.9.1.70 version')
  plate=info.find('plate');require(plate is not None,'Missing sliced plate metadata');pm={q.get('key'):q.get('value') for q in plate.findall('metadata')};require(pm.get('nozzle_diameters')=='0.2,0.4','Plate nozzle metadata wrong');require(pm.get('filament_maps')==' '.join(map(str,fmap)),'Plate filament map wrong');require(pm.get('outside')=='false','Objects outside printable area');require(pm.get('support_used')=='false','Support toolpaths detected')
  if expected_objects is not None:require(len(plate.findall('object'))==expected_objects,'Incorrect sliced object count')
  # Analyze actual extrusion segments after slicer layer and width annotations.
  tool=0;zheight=None;width=None;feature='';zs=collections.defaultdict(set);widths=collections.defaultdict(collections.Counter);unknown=set()
  for line in text.splitlines():
   m=re.match(r'^T(\d+)\b',line)
   if m and int(m[1])<100:tool=int(m[1]);continue
   if line.startswith('; Z_HEIGHT:'):zheight=float(line.split(':',1)[1]);continue
   if line.startswith('; LINE_WIDTH:'):width=float(line.split(':',1)[1]);continue
   if line.startswith('; FEATURE:'):feature=line.split(':',1)[1].lower();continue
   if zheight is None or width is None or 'tower' in feature or not line.startswith('G1 ') or not (' X' in line or ' Y' in line):continue
   e=re.search(r'\sE([-+\d.]+)',line)
   if not e or float(e[1])<=0:continue
   if tool>=len(fmap):unknown.add(tool);continue
   zs[tool].add(round(zheight,3));widths[tool][round(width,3)]+=1
  require(not unknown,f'Unexpected active extrusion tool(s): {unknown}')
  require(set(zs)==set(range(len(fmap))),'Missing intended model extrusion toolpaths')
  results={}
  for i in range(len(fmap)):
   zz=sorted(zs[i]);ww=widths[i];avg=sum(w*c for w,c in ww.items())/sum(ww.values());step=collections.Counter(round(b-a,3) for a,b in zip(zz,zz[1:])).most_common(1)[0][0];target=0.2 if fmap[i]==1 else 0.4;expected=base_layer/2 if target==.2 else base_layer
   require(target*.75<=avg<=target*1.7,f'Tool {i+1}: extrusion width unsuitable for nozzle');require(abs(step-expected)<.011,f'Tool {i+1}: effective layer height mismatch')
   results[str(i+1)]={'nozzle':target,'mean_width':avg,'effective_layer_height':step,'first_print_z':zz[0],'last_print_z':zz[-1],'layers':len(zz)}
  require(abs(min(min(v) for v in zs.values())-first)<.021,'Actual first layer differs from requested')
  if stamp:
   require(abs(max(zs[0])-transition)<=.011,'Unexpected auxiliary termination Z');require(abs(min(zs[1])-(transition+base_layer/2))<=.011,'Unexpected fine-detail transition Z')
   require(max(zs[1])>=6.9,'Fine details do not reach the expected crown')
  else:require(max(zs[0])>=19.8,'Hardware does not reach cutter height')
  # Do not bypass a mismatch. If Studio discards these settings, use the previously proven
  # R15 preset-override approach only after inspecting the underlying toolpaths.
  require([str(v) for v in s.get('nozzle_diameter',[])]==['0.2','0.4'],'Embedded preset diameter mismatch; review before sending')
  return {'file':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'slicer':header['X-BBL-Client-Version'],'toolpaths':results,'estimated_seconds':pm.get('prediction'),'material_g':pm.get('weight'),'status':'slicer and file checks passed; verify live print-send nozzle/spool mapping and mechanical validation before printing'}

def retain_nozzle_override(path, stamp, expected_objects, base_layer, first, transition):
 # Only repair the known R15 GUI preset-loss issue after validating real toolpaths.
 before=inspect(path,stamp,expected_objects,base_layer,first,transition)
 with zipfile.ZipFile(path) as z:
  s=json.loads(z.read('Metadata/project_settings.config'))
  groups=s.get('different_settings_to_system',[]);inherits=s.get('inherits_group',[])
  require(len(groups)==len(s['filament_settings_id'])+2 and len(inherits)==len(groups),'Unexpected preset groups; do not guess a metadata fix')
  require(s.get('nozzle_diameter')==['0.2','0.4'],'Nozzle diameter mismatch; do not repair by relabeling')
  if 'nozzle_diameter' in groups[-1].split(';'):return path,before
  groups[-1]=';'.join([x for x in groups[-1].split(';') if x]+['nozzle_diameter'])
  dst=path.with_name(path.name.replace('.gcode.3mf','_PresetOverride.gcode.3mf'))
  require(not dst.exists(),'Override candidate already exists')
  with zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as out:
   for info in z.infolist():
    data=json.dumps(s,indent=4).encode() if info.filename=='Metadata/project_settings.config' else z.read(info.filename)
    out.writestr(copy.copy(info),data)
  with zipfile.ZipFile(dst) as fixed:
   require(fixed.testzip() is None,'Override archive failed integrity')
   for n in z.namelist():
    if n!='Metadata/project_settings.config':require(hashlib.sha256(z.read(n)).digest()==hashlib.sha256(fixed.read(n)).digest(),'Non-config archive content changed')
 after=inspect(dst,stamp,expected_objects,base_layer,first,transition)
 after['preset_override']='Added only nozzle_diameter to printer group; G-code and other archive entries unchanged.'
 return dst,after


def main():
 ap=argparse.ArgumentParser();ap.add_argument('--utility',default=str(ROOT/'x2d_mixed_slice.py'),help='Full path to x2d_mixed_slice.py; defaults to this folder');ap.add_argument('--cli',default=r'C:\Program Files\Bambu Studio\bambu-studio.exe',help='Full path to installed Bambu Studio 2.9.1.70 executable');ap.add_argument('--stamp',default=str(ROOT/'Precious_R21_Plate1_Stamps_Z4.3mf'),help='Reviewed 4-stamp 3MF project');ap.add_argument('--hardware',default=str(ROOT/'Precious_R21_Plate2_Hardware_Review.3mf'),help='Reviewed 18-object hardware 3MF project');ap.add_argument('--mechanical-approved',action='store_true',help='Confirm both sizes passed solid, fit, rotation sweep, roof/support and final profile review; not a substitute for those checks');a=ap.parse_args()
 if not a.mechanical_approved: print('Generating review candidates only. Mechanical fit, clip rotation, roof bridging and live printer compatibility must be reviewed before physical printing.')
 u=Path(a.utility).resolve();cli=Path(a.cli).resolve();require(u.is_file() and cli.is_file(),'Missing local slicing utility or executable');outdir=ROOT/'sliced_candidates';outdir.mkdir(exist_ok=True);reports=[]
 for stamp,src,stem,count,first in [(True,a.stamp,'Precious_R21_Plate1_Stamps_Z4',4,.16),(False,a.hardware,'Precious_R21_Plate2_Hardware',18,.20)]:
  src=Path(src).resolve();require(src.is_file(),'Missing approved project');dst=outdir/(stem+'.gcode.3mf');require(not dst.exists(),'Output already exists; move old candidate before retry')
  cmd=[sys.executable,str(u),str(src),'--filaments','0.4,0.2' if stamp else '0.4','--main','0.2','--aux','0.4','--layer-height','0.16','--first-layer',str(first),'--prime-tower','off','--cli',str(cli),'--plate','1','--out',str(dst),'--work',str(outdir/(stem+'_debug'))]
  # Save stdout even if Bambu CLI's own cli.log is empty.
  with open(outdir/(stem+'_utility.log'),'w',encoding='utf-8') as log:
   p=subprocess.Popen(cmd,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf-8',errors='replace',cwd=u.parent)
   for line in p.stdout:print(line,end='',flush=True);log.write(line);log.flush()
   rc=p.wait()
  require(rc==0 and dst.exists(),'Slicer/utility failed; inspect logs. Do not print any partial file.')
  final,report=retain_nozzle_override(dst,stamp,count,.16,first,4.0);reports.append(report);json.dump(reports,open(outdir/'slicing_validation.json','w'),indent=2);print('Validated candidate:',final)
 print('Both local candidate archives passed file checks. No job was sent to the printer. Review Bambu Studio Print Plate dialog and confirm no compatibility warning.')
if __name__=='__main__':main()
