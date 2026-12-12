"""Post-process the known X2D mixed-nozzle stamp workflow (Studio 2.9.1.70).
Only retains existing nozzle diameters in the GUI preset override list.
Never changes G-code, printer settings, or sends a print. Standard library only.
"""
import argparse
import collections
import copy
import hashlib
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET
import zipfile

CONFIG = 'Metadata/project_settings.config'
DIAMETERS = ['0.2', '0.4']  # Main, auxiliary
MAP = '2,1'  # project filament 1 -> aux; filament 2 -> main
VERSION = '02.09.01.70'
FEATURES = {'Inner wall', 'Outer wall', 'Bottom surface', 'Top surface',
            'Internal solid infill', 'Sparse infill', 'Gap infill', 'Bridge',
            'Overhang wall', 'Floating vertical shell'}


def check(condition, reason):
    if not condition:
        raise ValueError(reason)


def inspect(z):
    check(z.testzip() is None, 'Corrupt ZIP archive')
    names = z.namelist()
    check(len(set(names)) == len(names), 'Duplicate archive entries')
    s = json.loads(z.read(CONFIG))
    check(s.get('printer_model') == 'Bambu Lab X2D', 'Not an X2D project')
    check(s.get('nozzle_diameter') == DIAMETERS, 'Existing project diameters differ; do not relabel')
    check(s.get('multi_nozzle_diameter_mode') == '0', 'Unexpected mixed-nozzle export mode; review')
    filaments = s.get('filament_settings_id', [])
    check(len(filaments) == 2 and 'PLA Basic' in filaments[0] and 'PLA Tough+' in filaments[1],
          'Not the supported two-filament PLA Basic/Tough+ setup')
    groups = s.get('different_settings_to_system', [])
    check(len(groups) == len(filaments) + 2 and all(isinstance(g, str) for g in groups)
          and len(s.get('inherits_group', [])) == len(groups), 'Unexpected preset group structure')
    root = ET.fromstring(z.read('Metadata/slice_info.config'))
    header = {v.get('key'): v.get('value') for v in root.findall('header/header_item')}
    check(header.get('X-BBL-Client-Version') == VERSION, 'Slicer version not the tested 2.9.1.70; review first')
    plates = root.findall('plate')
    gnames = [n for n in names if re.fullmatch(r'Metadata/plate_\d+\.gcode', n)]
    check(len(plates) == len(gnames) == 1, 'Only a single sliced plate is supported')
    p = plates[0]
    md = {v.get('key'): v.get('value') for v in p.findall('metadata')}
    check(md.get('nozzle_diameters') == '0.2,0.4' and md.get('filament_maps') == '2 1', 'Slice-info mapping mismatch')
    check(md.get('outside') == 'false', 'Plate contains out-of-bounds objects')
    check(md.get('support_used') == 'false', 'Unexpected supports')
    expected = {'1': .2, '2': .4}
    check({n.get('extruder_id'): float(n.get('nozzle_diameter')) for n in p.findall('nozzle')} == expected,
          'Slice-info extruder diameters mismatch')
    check({f.get('id'): float(f.get('nozzle_diameter')) for f in p.findall('filament')} == {'1': .4, '2': .2},
          'Slice-info filament diameters mismatch')
    raw = z.read(gnames[0])
    check(hashlib.md5(raw).hexdigest() == z.read(gnames[0]+'.md5').decode().strip().lower(), 'G-code MD5 mismatch')
    text = raw.decode('utf-8')
    def setting(k):
        a = re.findall(r'^; '+re.escape(k)+r'\s*=\s*(.*?)\s*$', text, re.M)
        check(len(a)==1, f'Missing or duplicate G-code setting: {k}')
        return a[0]
    check(setting('filament_map') == MAP and setting('nozzle_diameter') == '0.2,0.4', 'G-code mapping mismatch')
    check(setting('sparse_infill_density') == '100%', 'Expected 100% infill')
    check(s.get('enable_support') == '0' and s.get('enable_prime_tower') == '0', 'Unexpected support/prime tower settings')
    # This is a restricted check of Bambu's annotated model extrusion, not a full G-code simulator.
    tool=0  # first project filament in the tested export format
    relative=False
    zheight=height=width=None
    feature=''
    rows=collections.defaultdict(dict)
    widths=collections.defaultdict(collections.Counter)
    order=[]
    for line in text.splitlines():
        if line.startswith('; Z_HEIGHT:'):
            zheight=round(float(line.split(':',1)[1]), 4); height=None; continue
        if line.startswith('; LAYER_HEIGHT:'):
            height=round(float(line.split(':',1)[1]),4); continue
        if line.startswith('; LINE_WIDTH:'):
            width=float(line.split(':',1)[1]); continue
        if line.startswith('; FEATURE:'):
            feature=line.split(':',1)[1].strip(); continue
        if line.startswith('M83'): relative=True; continue
        if line.startswith('M82'): relative=False; continue
        if line.startswith('T'):
            m=re.match(r'^T(\d+)\b',line)
            if m: tool=int(m[1]); continue
        if zheight is None or feature not in FEATURES or not line.startswith(('G1 ', 'G2 ', 'G3 ')):
            continue
        if not (' X' in line or ' Y' in line): continue
        e=re.search(r'\sE([-+\d.]+)',line.split(';',1)[0])
        if not e or float(e[1])<=0: continue
        check(relative and tool in (0,1) and height is not None and width is not None,
              f'Unrecognized model extrusion annotation or tool; review manually: {relative=} {tool=} {height=} {width=} {zheight=} {line=}')
        if not order or order[-1]!=tool: order.append(tool)
        check(0 < height <= (.28 if tool==0 else .14)+1e-5, 'Layer height outside supported stamp range')
        rows[tool][zheight]=height
        widths[tool][round(width,4)]+=1
    check(order==[0,1], f'Unexpected model tool sequence: {order}')
    report={}
    for i,d in [(0,.4),(1,.2)]:
        w=widths[i]; avg=sum(k*v for k,v in w.items())/sum(w.values())
        check(d*.75<=avg<=d*1.7, f'Filament {i+1} mean line width inconsistent with nozzle')
        zz=rows[i]; steps=sorted(set(round(b-a,4) for a,b in zip(sorted(zz),sorted(zz)[1:])))
        check(steps and max(steps)<= (.28 if i==0 else .14)+1e-5, 'Model Z steps outside supported stamp range')
        report[i+1]={'nozzle_mm':d,'mean_width_mm':round(avg,4),
             'annotated_layer_heights_mm':sorted(set(zz.values())), 'successive_model_z_steps_mm':steps, 'first_model_z':min(zz), 'last_model_z':max(zz)}
    check(max(rows[0]) < min(rows[1]), 'Unexpected overlapping material ranges')
    return s, report


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('file',type=Path,help='Already sliced .gcode.3mf, not an unsliced project')
    args=ap.parse_args(); src=args.file
    check(src.name.lower().endswith('.gcode.3mf'),'Expected .gcode.3mf input')
    with zipfile.ZipFile(src) as z:
        s,report=inspect(z)
        print(json.dumps(report,indent=2))
        groups=s['different_settings_to_system']
        if 'nozzle_diameter' in groups[-1].split(';'):
            print('Override already present; no changes made. Verify live send dialog.'); return
        groups[-1]=';'.join([x for x in groups[-1].split(';') if x]+['nozzle_diameter'])
        dst=src.with_name(src.name[:-len('.gcode.3mf')]+'_PresetOverride.gcode.3mf')
        check(not dst.exists(), f'Output already exists: {dst}')
        created=False
        try:
            with zipfile.ZipFile(dst,'x',compression=zipfile.ZIP_DEFLATED) as out:
                created=True
                for info in z.infolist():
                    out.writestr(copy.copy(info), json.dumps(s,indent=4).encode() if info.filename==CONFIG else z.read(info.filename))
            with zipfile.ZipFile(dst) as out:
                _,after=inspect(out)
                check(report==after,'Toolpath summary changed')
                check(z.namelist()==out.namelist(),'Archive entries changed')
                for name in z.namelist():
                    if name!=CONFIG:
                        check(hashlib.sha256(z.read(name)).digest()==hashlib.sha256(out.read(name)).digest(),f'Unexpected change: {name}')
        except Exception:
            if created: dst.unlink(missing_ok=True)
            raise
    print('Created:',dst)
    print('G-code and all non-config entries unchanged. Check live nozzle and spool mapping; do not print if any mismatch remains.')

if __name__=='__main__':
    try: main()
    except Exception as e:
        print('STOP - no validated output:',e,file=sys.stderr); sys.exit(1)
