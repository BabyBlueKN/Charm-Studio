"""Charm X2D Slicer 2.3 — local GUI/CLI wrapper for the tested two-filament stamp workflow.
Requires Python 3.9+ (Tkinter for GUI), local Bambu Studio 2.9.1.70, and the
existing sebo2000/x2d-mixed-nozzle utility. Does not send jobs or edit G-code.
Independent wrapper; upstream utility remains external and unchanged.
GUI automatically opens the validated, patched file in Bambu Studio by default.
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
RETAIN_FIELDS = ('nozzle_diameter',)  # Exact R21 successful preset override; other fields are validated, not changed.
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
    check(s.get('extruder_nozzle_diameter') == DIAMETERS, 'Extruder nozzle diameters differ; do not relabel or print')
    check(s.get('filament_map') == ['2','1'] and s.get('filament_nozzle_map') == ['2','1'], 'Project filament-to-nozzle mapping mismatch')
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
    check(md.get('multi_nozzle_diameter_mode') == '0', 'Slice-info dual export mode mismatch')
    check(md.get('outside') == 'false', 'Plate contains out-of-bounds objects')
    check(md.get('support_used') == 'false', 'Unexpected supports')
    expected = {'1': .2, '2': .4}
    check({n.get('extruder_id'): float(n.get('nozzle_diameter')) for n in p.findall('nozzle')} == expected,
          'Slice-info extruder diameters mismatch')
    check({f.get('id'): float(f.get('nozzle_diameter')) for f in p.findall('filament')} == {'1': .4, '2': .2},
          'Slice-info filament diameters mismatch')
    check_config_overrides(z)
    raw = z.read(gnames[0])
    check(hashlib.md5(raw).hexdigest() == z.read(gnames[0]+'.md5').decode().strip().lower(), 'G-code MD5 mismatch')
    text = raw.decode('utf-8')
    def setting(k):
        a = re.findall(r'^; '+re.escape(k)+r'\s*=\s*(.*?)\s*$', text, re.M)
        check(len(a)==1, f'Missing or duplicate G-code setting: {k}')
        return a[0]
    check(setting('filament_map') == MAP and setting('nozzle_diameter') == '0.2,0.4', 'G-code mapping mismatch')
    check(setting('extruder_nozzle_diameter') == '0.2,0.4', 'G-code extruder diameters mismatch; do not relabel')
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
    tool_runs=[]
    ironing=collections.Counter()
    for lineno,line in enumerate(text.splitlines(),1):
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
        if feature.lower()=='ironing' and zheight is not None and line.startswith(('G1 ', 'G2 ', 'G3 ')) and (' X' in line or ' Y' in line) and re.search(r'\sE[-+\d.]+',line):
            ironing[zheight]+=1
        if zheight is None or feature not in FEATURES or not line.startswith(('G1 ', 'G2 ', 'G3 ')):
            continue
        if not (' X' in line or ' Y' in line): continue
        e=re.search(r'\sE([-+\d.]+)',line.split(';',1)[0])
        if not e or float(e[1])<=0: continue
        check(relative and tool in (0,1) and height is not None and width is not None,
              f'Unrecognized model extrusion annotation or tool; review manually: {relative=} {tool=} {height=} {width=} {zheight=} {line=}')
        if not order or order[-1]!=tool:
            order.append(tool)
            tool_runs.append({'tool':tool,'first_z':zheight,'first_feature':feature,'first_line':lineno,'last_z':zheight,'last_feature':feature,'last_line':lineno})
        else:
            tool_runs[-1].update(last_z=zheight,last_feature=feature,last_line=lineno)
        check(0 < height <= (.28 if tool==0 else .14)+1e-5, 'Layer height outside supported stamp range')
        rows[tool][zheight]=height
        widths[tool][round(width,4)]+=1
    check(order==[0,1], f'Unexpected model tool sequence: {order}. Expected auxiliary (0) then main (1), with no return. Model extrusion runs: '+json.dumps(tool_runs)+'. Inspect these Z heights/features; metadata repair cannot fix an incorrect toolpath.')
    report={}
    for i,d in [(0,.4),(1,.2)]:
        w=widths[i]; avg=sum(k*v for k,v in w.items())/sum(w.values())
        check(d*.75<=avg<=d*1.7, f'Filament {i+1} mean line width inconsistent with nozzle')
        zz=rows[i]; steps=sorted(set(round(b-a,4) for a,b in zip(sorted(zz),sorted(zz)[1:])))
        check(steps and max(steps)<= (.28 if i==0 else .14)+1e-5, 'Model Z steps outside supported stamp range')
        report[i+1]={'nozzle_mm':d,'mean_width_mm':round(avg,4),
             'annotated_layer_heights_mm':sorted(set(zz.values())), 'successive_model_z_steps_mm':steps, 'first_model_z':min(zz), 'last_model_z':max(zz)}
        runs=[]
        for end,h in sorted(zz.items()):
            start=round(end-h,4)
            if runs and abs(runs[-1]['layer_mm']-h)<.0001 and abs(runs[-1]['end_z']-start)<.0002:
                runs[-1]['end_z']=end; runs[-1]['layers']+=1
            else:
                runs.append({'start_z':start,'end_z':end,'layer_mm':h,'layers':1})
        report[i+1]['ranges']=runs
    check(max(rows[0]) < min(rows[1]), 'Unexpected overlapping material ranges')
    report['model_tool_runs']=tool_runs
    report['ironing_annotated_moves_by_z']=dict(sorted(ironing.items()))
    report['slicer_version']=header['X-BBL-Client-Version']
    report['estimated_seconds']=int(md.get('prediction') or 0)
    report['material_g']=md.get('weight')
    report['objects']=[o.get('name') for o in p.findall('object') if o.get('skipped')!='true']
    return s, report


# Windows-oriented orchestration, also usable as a headless CLI.
import os
import math
import subprocess
import tempfile
import threading
import queue

ROOT = Path(__file__).resolve().parent
CLI_DEFAULT = r'C:\Program Files\Bambu Studio\bambu-studio.exe'
UPSTREAM = 'https://github.com/sebo2000/x2d-mixed-nozzle'


def check_config_overrides(z):
    """Reject explicitly conflicting object/part/height-range settings."""
    for name in ('Metadata/model_settings.config', 'Metadata/layer_config_ranges.xml'):
        if name not in z.namelist():
            continue
        for elem in ET.fromstring(z.read(name)).iter():
            key=elem.get('key') or elem.get('opt_key')
            val=elem.get('value') if elem.get('value') is not None else elem.text
            if key=='sparse_infill_density':
                check(val is not None and all(x.strip()=='100%' for x in val.split(',')),
                      f'Non-100% infill override in {name}: {val}')
            if key in ('enable_support','enable_prime_tower'):
                check(val is not None and all(x.strip() in ('0','false') for x in val.split(',')),
                      f'Unexpected support/tower override in {name}: {val}')



# Profiles captured from the actual R21 project files, using their existing
# six-value Bambu process arrays. These apply to standard 4 mm + 3 mm stamps.
# They do not include printer, machine G-code or filament preset fields.
PROJECT_PROFILE = 'Keep project settings'
DEFAULT_PROFILE = PROJECT_PROFILE
PROFILE_VERSION = '2.3'
RANGES = 'Metadata/layer_config_ranges.xml'
MODEL_SETTINGS = 'Metadata/model_settings.config'
PROFILES = {'Fast': {'source': 'Precious_R21_Plate1_Stamps_ProductionFast_V3.3mf',
          'global': {'bridge_angle': '0',
                     'bridge_flow': '0.90',
                     'bridge_speed': ['18', '18', '18', '18', '18', '18'],
                     'default_acceleration': ['3500', '3500', '3500', '3500', '3500', '3500'],
                     'enable_prime_tower': '0',
                     'enable_support': '0',
                     'gap_infill_speed': ['60', '60', '60', '60', '60', '60'],
                     'initial_layer_infill_speed': ['35', '35', '35', '35', '35', '35'],
                     'initial_layer_line_width': '0.42',
                     'initial_layer_print_height': '0.24',
                     'initial_layer_speed': ['25', '25', '25', '25', '25', '25'],
                     'initial_layer_travel_acceleration': ['2000', '6000', '6000', '2000', '6000', '6000'],
                     'inner_wall_acceleration': ['3000', '3000', '3000', '3000', '3000', '3000'],
                     'inner_wall_line_width': '0.42',
                     'inner_wall_speed': ['160', '160', '160', '160', '160', '160'],
                     'internal_solid_infill_line_width': '0.42',
                     'internal_solid_infill_speed': ['180', '180', '180', '180', '180', '180'],
                     'layer_height': '0.28',
                     'line_width': '0.42',
                     'outer_wall_acceleration': ['1500', '1500', '1500', '1500', '1500', '1500'],
                     'outer_wall_line_width': '0.42',
                     'outer_wall_speed': ['100', '100', '100', '100', '100', '100'],
                     'precise_z_height': '0',
                     'resolution': '0.004',
                     'slice_closing_radius': '0.010',
                     'small_perimeter_speed': ['65%', '65%', '65%', '65%', '65%', '65%'],
                     'small_perimeter_threshold': ['10', '0', '0', '10', '0', '0'],
                     'sparse_infill_acceleration': ['100%', '100%', '100%', '2000', '100%', '100%'],
                     'sparse_infill_density': '100%',
                     'sparse_infill_line_width': '0.42',
                     'sparse_infill_speed': ['180', '180', '180', '180', '180', '180'],
                     'top_surface_acceleration': ['1600', '1600', '1600', '1600', '1600', '1600'],
                     'top_surface_line_width': '0.42',
                     'top_surface_speed': ['85', '85', '85', '85', '85', '85'],
                     'travel_acceleration': ['4500', '4500', '4500', '4500', '4500', '4500'],
                     'travel_short_distance_acceleration': ['1800', '1800', '1800', '1800', '1800', '1800'],
                     'travel_speed': ['300', '300', '300', '300', '300', '300'],
                     'wall_generator': 'arachne',
                     'wall_loops': '4'},
          'ranges': [('0',
                      '3.6',
                      {'extruder': '1',
                       'layer_height': '0.28',
                       'wall_loops': '3',
                       'sparse_infill_density': '100%',
                       'line_width': '0.48',
                       'outer_wall_line_width': '0.42',
                       'inner_wall_line_width': '0.48',
                       'internal_solid_infill_line_width': '0.50',
                       'sparse_infill_line_width': '0.50',
                       'top_surface_line_width': '0.42',
                       'outer_wall_speed': '150,150,150,150,150,150',
                       'inner_wall_speed': '200,200,200,200,200,200',
                       'sparse_infill_speed': '250,250,250,250,250,250',
                       'internal_solid_infill_speed': '250,250,250,250,250,250',
                       'top_surface_speed': '85,85,85,85,85,85',
                       'gap_infill_speed': '80,80,80,80,80,80',
                       'small_perimeter_speed': '80%,80%,80%,80%,80%,80%',
                       'default_acceleration': '6000,6000,6000,6000,6000,6000',
                       'outer_wall_acceleration': '3000,3000,3000,3000,3000,3000',
                       'inner_wall_acceleration': '5000,5000,5000,5000,5000,5000',
                       'sparse_infill_acceleration': '6000,6000,6000,6000,6000,6000',
                       'top_surface_acceleration': '1600,1600,1600,1600,1600,1600',
                       'travel_acceleration': '8000,8000,8000,8000,8000,8000',
                       'travel_speed': '400,400,400,400,400,400',
                       'bridge_speed': '18,18,18,18,18,18'}),
                     ('3.6',
                      '4.0',
                      {'extruder': '1',
                       'layer_height': '0.20',
                       'top_surface_speed': '55,55,55,55,55,55',
                       'outer_wall_speed': '65,65,65,65,65,65',
                       'inner_wall_speed': '100,100,100,100,100,100',
                       'internal_solid_infill_speed': '100,100,100,100,100,100',
                       'sparse_infill_speed': '100,100,100,100,100,100',
                       'sparse_infill_density': '100%',
                       'wall_loops': '3',
                       'line_width': '0.42',
                       'outer_wall_line_width': '0.42',
                       'inner_wall_line_width': '0.42',
                       'internal_solid_infill_line_width': '0.42',
                       'sparse_infill_line_width': '0.42',
                       'top_surface_line_width': '0.42',
                       'gap_infill_speed': '40,40,40,40,40,40',
                       'small_perimeter_speed': '65%,65%,65%,65%,65%,65%',
                       'default_acceleration': '3500,3500,3500,3500,3500,3500',
                       'outer_wall_acceleration': '1000,1000,1000,1000,1000,1000',
                       'inner_wall_acceleration': '1800,1800,1800,1800,1800,1800',
                       'sparse_infill_acceleration': '3000,3000,3000,3000,3000,3000',
                       'top_surface_acceleration': '1000,1000,1000,1000,1000,1000',
                       'travel_acceleration': '4500,4500,4500,4500,4500,4500',
                       'travel_speed': '300,300,300,300,300,300',
                       'bridge_speed': '18,18,18,18,18,18'}),
                     ('4',
                      '4.24',
                      {'extruder': '2',
                       'layer_height': '0.24',
                       'wall_loops': '3',
                       'sparse_infill_density': '100%',
                       'outer_wall_speed': '30,30,30,30,30,30',
                       'inner_wall_speed': '45,45,45,45,45,45',
                       'top_surface_speed': '30,30,30,30,30,30',
                       'gap_infill_speed': '25,25,25,25,25,25',
                       'internal_solid_infill_speed': '45,45,45,45,45,45',
                       'outer_wall_acceleration': '600,600,600,600,600,600',
                       'inner_wall_acceleration': '1000,1000,1000,1000,1000,1000',
                       'top_surface_acceleration': '600,600,600,600,600,600',
                       'bridge_speed': '18,18,18,18,18,18',
                       'sparse_infill_speed': '45,45,45,45,45,45',
                       'small_perimeter_speed': '65%,65%,65%,65%,65%,65%'}),
                     ('4.24',
                      '5.92',
                      {'extruder': '2',
                       'layer_height': '0.24',
                       'wall_loops': '3',
                       'sparse_infill_density': '100%',
                       'outer_wall_speed': '60,60,60,60,60,60',
                       'inner_wall_speed': '85,85,85,85,85,85',
                       'top_surface_speed': '40,40,40,40,40,40',
                       'gap_infill_speed': '35,35,35,35,35,35',
                       'internal_solid_infill_speed': '85,85,85,85,85,85',
                       'outer_wall_acceleration': '1200,1200,1200,1200,1200,1200',
                       'inner_wall_acceleration': '2000,2000,2000,2000,2000,2000',
                       'top_surface_acceleration': '1000,1000,1000,1000,1000,1000',
                       'bridge_speed': '18,18,18,18,18,18',
                       'sparse_infill_speed': '85,85,85,85,85,85',
                       'small_perimeter_speed': '85%,85%,85%,85%,85%,85%'}),
                     ('5.92',
                      '7',
                      {'extruder': '2',
                       'layer_height': '0.16',
                       'wall_loops': '3',
                       'sparse_infill_density': '100%',
                       'outer_wall_speed': '35,35,35,35,35,35',
                       'inner_wall_speed': '50,50,50,50,50,50',
                       'top_surface_speed': '25,25,25,25,25,25',
                       'gap_infill_speed': '20,20,20,20,20,20',
                       'internal_solid_infill_speed': '50,50,50,50,50,50',
                       'outer_wall_acceleration': '400,400,400,400,400,400',
                       'inner_wall_acceleration': '900,900,900,900,900,900',
                       'top_surface_acceleration': '500,500,500,500,500,500',
                       'bridge_speed': '18,18,18,18,18,18',
                       'small_perimeter_speed': '75%,75%,75%,75%,75%,75%',
                       'sparse_infill_speed': '50,50,50,50,50,50',
                       'travel_acceleration': '3000,3000,3000,3000,3000,3000',
                       'travel_short_distance_acceleration': '1000,1000,1000,1000,1000,1000',
                       'travel_speed': '250,250,250,250,250,250',
                       'default_acceleration': '2500,2500,2500,2500,2500,2500'})]},
 'Fine Detail': {'source': 'Precious_R21_Plate1_Stamps_ProgressiveFast.3mf',
                 'global': {'bridge_angle': '0',
                            'bridge_flow': '0.90',
                            'bridge_speed': ['18', '18', '18', '18', '18', '18'],
                            'default_acceleration': ['3500', '3500', '3500', '3500', '3500', '3500'],
                            'enable_prime_tower': '0',
                            'enable_support': '0',
                            'gap_infill_speed': ['60', '60', '60', '60', '60', '60'],
                            'initial_layer_infill_speed': ['35', '35', '35', '35', '35', '35'],
                            'initial_layer_line_width': '0.42',
                            'initial_layer_print_height': '0.24',
                            'initial_layer_speed': ['25', '25', '25', '25', '25', '25'],
                            'initial_layer_travel_acceleration': ['2000', '6000', '6000', '2000', '6000', '6000'],
                            'inner_wall_acceleration': ['3000', '3000', '3000', '3000', '3000', '3000'],
                            'inner_wall_line_width': '0.42',
                            'inner_wall_speed': ['160', '160', '160', '160', '160', '160'],
                            'internal_solid_infill_line_width': '0.42',
                            'internal_solid_infill_speed': ['180', '180', '180', '180', '180', '180'],
                            'layer_height': '0.24',
                            'line_width': '0.42',
                            'outer_wall_acceleration': ['1500', '1500', '1500', '1500', '1500', '1500'],
                            'outer_wall_line_width': '0.42',
                            'outer_wall_speed': ['100', '100', '100', '100', '100', '100'],
                            'precise_z_height': '0',
                            'resolution': '0.004',
                            'slice_closing_radius': '0.010',
                            'small_perimeter_speed': ['65%', '65%', '65%', '65%', '65%', '65%'],
                            'small_perimeter_threshold': ['10', '0', '0', '10', '0', '0'],
                            'sparse_infill_acceleration': ['100%', '100%', '100%', '2000', '100%', '100%'],
                            'sparse_infill_density': '100%',
                            'sparse_infill_line_width': '0.42',
                            'sparse_infill_speed': ['180', '180', '180', '180', '180', '180'],
                            'top_surface_acceleration': ['1600', '1600', '1600', '1600', '1600', '1600'],
                            'top_surface_line_width': '0.42',
                            'top_surface_speed': ['85', '85', '85', '85', '85', '85'],
                            'travel_acceleration': ['4500', '4500', '4500', '4500', '4500', '4500'],
                            'travel_short_distance_acceleration': ['1800', '1800', '1800', '1800', '1800', '1800'],
                            'travel_speed': ['300', '300', '300', '300', '300', '300'],
                            'wall_generator': 'arachne',
                            'wall_loops': '4'},
                 'ranges': [('3.84',
                             '4.0',
                             {'extruder': '1',
                              'layer_height': '0.16',
                              'top_surface_speed': '55,55,55,55,55,55',
                              'outer_wall_speed': '65,65,65,65,65,65',
                              'inner_wall_speed': '100,100,100,100,100,100',
                              'internal_solid_infill_speed': '100,100,100,100,100,100',
                              'sparse_infill_speed': '100,100,100,100,100,100',
                              'sparse_infill_density': '100%'}),
                            ('4',
                             '4.24',
                             {'extruder': '2',
                              'layer_height': '0.24',
                              'wall_loops': '3',
                              'sparse_infill_density': '100%',
                              'outer_wall_speed': '30,30,30,30,30,30',
                              'inner_wall_speed': '45,45,45,45,45,45',
                              'top_surface_speed': '30,30,30,30,30,30',
                              'gap_infill_speed': '25,25,25,25,25,25',
                              'internal_solid_infill_speed': '45,45,45,45,45,45',
                              'outer_wall_acceleration': '600,600,600,600,600,600',
                              'inner_wall_acceleration': '1000,1000,1000,1000,1000,1000',
                              'top_surface_acceleration': '600,600,600,600,600,600',
                              'bridge_speed': '18,18,18,18,18,18',
                              'sparse_infill_speed': '45,45,45,45,45,45',
                              'small_perimeter_speed': '65%,65%,65%,65%,65%,65%'}),
                            ('4.24',
                             '5.92',
                             {'extruder': '2',
                              'layer_height': '0.24',
                              'wall_loops': '3',
                              'sparse_infill_density': '100%',
                              'outer_wall_speed': '50,50,50,50,50,50',
                              'inner_wall_speed': '75,75,75,75,75,75',
                              'top_surface_speed': '40,40,40,40,40,40',
                              'gap_infill_speed': '35,35,35,35,35,35',
                              'internal_solid_infill_speed': '75,75,75,75,75,75',
                              'outer_wall_acceleration': '1200,1200,1200,1200,1200,1200',
                              'inner_wall_acceleration': '2000,2000,2000,2000,2000,2000',
                              'top_surface_acceleration': '1000,1000,1000,1000,1000,1000',
                              'bridge_speed': '18,18,18,18,18,18',
                              'sparse_infill_speed': '75,75,75,75,75,75',
                              'small_perimeter_speed': '75%,75%,75%,75%,75%,75%'}),
                            ('5.92',
                             '7',
                             {'extruder': '2',
                              'layer_height': '0.16',
                              'wall_loops': '3',
                              'sparse_infill_density': '100%',
                              'outer_wall_speed': '25,25,25,25,25,25',
                              'inner_wall_speed': '40,40,40,40,40,40',
                              'top_surface_speed': '25,25,25,25,25,25',
                              'gap_infill_speed': '20,20,20,20,20,20',
                              'internal_solid_infill_speed': '40,40,40,40,40,40',
                              'outer_wall_acceleration': '400,400,400,400,400,400',
                              'inner_wall_acceleration': '900,900,900,900,900,900',
                              'top_surface_acceleration': '500,500,500,500,500,500',
                              'bridge_speed': '18,18,18,18,18,18',
                              'small_perimeter_speed': '50%,50%,50%,50%,50%,50%',
                              'sparse_infill_speed': '40,40,40,40,40,40',
                              'travel_acceleration': '3000,3000,3000,3000,3000,3000',
                              'travel_short_distance_acceleration': '1000,1000,1000,1000,1000,1000',
                              'travel_speed': '250,250,250,250,250,250',
                              'default_acceleration': '2500,2500,2500,2500,2500,2500'})]},
 'Ultra Fine Detail': {'source': 'Precious_R21_Plate1_Stamps_Z4.3mf',
                       'global': {'bridge_angle': '0',
                                  'bridge_flow': '0.90',
                                  'bridge_speed': ['18', '18', '18', '18', '18', '18'],
                                  'default_acceleration': ['2500', '2500', '2500', '2500', '2500', '2500'],
                                  'enable_prime_tower': '0',
                                  'enable_support': '0',
                                  'gap_infill_speed': ['40', '40', '40', '40', '40', '40'],
                                  'initial_layer_infill_speed': ['35', '35', '35', '35', '35', '35'],
                                  'initial_layer_line_width': '0.42',
                                  'initial_layer_print_height': '0.16',
                                  'initial_layer_speed': ['25', '25', '25', '25', '25', '25'],
                                  'initial_layer_travel_acceleration': ['2000',
                                                                        '6000',
                                                                        '6000',
                                                                        '2000',
                                                                        '6000',
                                                                        '6000'],
                                  'inner_wall_acceleration': ['1800', '1800', '1800', '1800', '1800', '1800'],
                                  'inner_wall_line_width': '0.42',
                                  'inner_wall_speed': ['100', '100', '100', '100', '100', '100'],
                                  'internal_solid_infill_line_width': '0.42',
                                  'internal_solid_infill_speed': ['100', '100', '100', '100', '100', '100'],
                                  'layer_height': '0.16',
                                  'line_width': '0.42',
                                  'outer_wall_acceleration': ['1000', '1000', '1000', '1000', '1000', '1000'],
                                  'outer_wall_line_width': '0.42',
                                  'outer_wall_speed': ['65', '65', '65', '65', '65', '65'],
                                  'precise_z_height': '0',
                                  'resolution': '0.004',
                                  'slice_closing_radius': '0.010',
                                  'small_perimeter_speed': ['50%', '50%', '50%', '50%', '50%', '50%'],
                                  'small_perimeter_threshold': ['10', '0', '0', '10', '0', '0'],
                                  'sparse_infill_acceleration': ['100%', '100%', '100%', '2000', '100%', '100%'],
                                  'sparse_infill_density': '100%',
                                  'sparse_infill_line_width': '0.42',
                                  'sparse_infill_speed': ['100', '100', '100', '100', '100', '100'],
                                  'top_surface_acceleration': ['1000', '1000', '1000', '1000', '1000', '1000'],
                                  'top_surface_line_width': '0.42',
                                  'top_surface_speed': ['55', '55', '55', '55', '55', '55'],
                                  'travel_acceleration': ['3000', '3000', '3000', '3000', '3000', '3000'],
                                  'travel_short_distance_acceleration': ['1000',
                                                                         '1000',
                                                                         '1000',
                                                                         '1000',
                                                                         '1000',
                                                                         '1000'],
                                  'travel_speed': ['250', '250', '250', '250', '250', '250'],
                                  'wall_generator': 'arachne',
                                  'wall_loops': '4'},
                       'ranges': [('4.0',
                                   '7.0',
                                   {'extruder': '2',
                                    'layer_height': '0.16',
                                    'wall_loops': '3',
                                    'sparse_infill_density': '100%',
                                    'outer_wall_speed': '25,25,25,25,25,25',
                                    'inner_wall_speed': '40,40,40,40,40,40',
                                    'top_surface_speed': '25,25,25,25,25,25',
                                    'gap_infill_speed': '20,20,20,20,20,20',
                                    'internal_solid_infill_speed': '40,40,40,40,40,40',
                                    'outer_wall_acceleration': '400,400,400,400,400,400',
                                    'inner_wall_acceleration': '900,900,900,900,900,900',
                                    'top_surface_acceleration': '500,500,500,500,500,500',
                                    'bridge_speed': '18,18,18,18,18,18'})]}}

PROFILE_TEXT = {
    'Fast': 'V3 production trial: target 0.28 / 0.20 mm backing; 0.12 mm relief; final ~1 mm at 0.08 mm. Wider backing lines. Not yet print-tested.',
    'Fine Detail': 'R21 ProgressiveFast baseline: target 0.24 / 0.16 mm backing; 0.12 mm relief; final ~1 mm at 0.08 mm. Controlled bonding.',
    'Ultra Fine Detail': 'R21 Z4 baseline: 0.16 mm backing; 0.08 mm for all 3 mm of raised artwork. Conservative speeds.',
    PROJECT_PROFILE: 'Use the existing height ranges and process settings. Enter the CLI base/first layer heights and optional validation targets manually.'}

def profile_targets(name):
    p=PROFILES[name]['global']
    return float(p['layer_height']),float(p['initial_layer_print_height']),4.0,1.0


def validate_profile(report, name):
    if name not in PROFILES: return
    base,first,transition,fine=profile_targets(name)
    validate_targets(report,first,transition,fine)
    check(abs(report[2]['last_model_z']-7.0)<=.081,
          'Standard stamp profile expected a printed top near Z=7 mm.')
    h1=report[1]['annotated_layer_heights_mm']; h2=report[2]['annotated_layer_heights_mm']
    check(max(h1)<=base+.0001 and any(abs(x-base)<.0001 for x in h1),
          'Slicer did not honor the selected backing layer height.')
    if name=='Ultra Fine Detail':
        check(max(h2)<=.08001,'Ultra Fine requires <=0.08 mm for every relief layer.')
    else:
        check(max(h2)<=.12001 and any(abs(x-.12)<.0001 for x in h2),
              'Progressive profile expected 0.12 mm lower relief and <=0.08 mm crown.')


def apply_profile(src, dst, name, log=print):
    """Copy a standard stamp project, replacing process settings and Z ranges.

    Require existing explicit 4..7 mm detail assignments on every model.
    Never infer the backing boundary from file names or change an unknown model.
    Reject nonstandard/custom ranges instead of silently discarding them.
    """
    import shutil
    src=Path(src).resolve(); dst=Path(dst).resolve()
    check(name in PROFILES,'Unknown profile')
    settings=preflight(src)
    check(dst!=src and not dst.exists(),'Profile copy would overwrite a file')
    p=PROFILES[name]; changes=p['global']
    with zipfile.ZipFile(src) as z:
        check(RANGES in z.namelist(),'Built-in profiles need a project with existing 4–7 mm relief height ranges. Use Keep project settings otherwise.')
        old=ET.fromstring(z.read(RANGES)); model=ET.fromstring(z.read(MODEL_SETTINGS))
        objs=model.findall('object'); ids=[o.get('id') for o in objs]
        check(ids and None not in ids and len(ids)==len(set(ids)),'Unexpected project object IDs')
        range_objs=old.findall('object'); range_ids=[o.get('id') for o in range_objs]
        check(set(range_ids)==set(ids) and len(range_ids)==len(ids),'Built-in profiles need matching height ranges on every object. Use Keep project settings for other jobs.')
        check(settings.get('print_sequence')=='by layer','Built-in profiles require by-layer printing.')
        check(settings.get('nozzle_diameter')==['0.4','0.4'],'Use an unsliced X2D 0.4/0.4 source project.')
        # Verify the actual existing material assignments, contiguous detail interval,
        # and scope of range options. Unknown options may encode intentional custom work.
        known_keys=set(changes)|{'extruder','wall_loops','sparse_infill_density'}
        for ref in PROFILES.values():
            known_keys.update(k for a,b,r in ref['ranges'] for k in r)
        def equal(a,b): return abs(a-b)<1e-5
        for o in range_objs:
            check(all(x.tag=='range' for x in o),'Unknown range structure')
            parts=[]
            for r in o.findall('range'):
                check(all(x.tag=='option' for x in r),'Unknown range option structure')
                opts={x.get('opt_key'):x.text for x in r}
                check(len(opts)==len(r) and set(opts)<=known_keys,
                      f'Object {o.get("id")} has custom range options. Select Keep project settings.')
                a,b=float(r.get('min_z')),float(r.get('max_z'))
                e=opts.get('extruder')
                check(math.isfinite(a) and math.isfinite(b) and 0<=a<b<=7.00001 and e in ('1','2'),
                      'Unsupported height range or filament assignment')
                check((e=='1' and b<=4.00001) or (e=='2' and a>=3.99999),
                      'Built-in profiles require the material boundary at Z=4 mm.')
                parts.append((a,b,e))
            parts.sort()
            check(parts and all(b<=c+1e-5 for (a,b,e),(c,d,f) in zip(parts,parts[1:])), 'Overlapping height ranges')
            detail=[(a,b) for a,b,e in parts if e=='2']
            check(detail and equal(detail[0][0],4) and equal(detail[-1][1],7)
                  and all(equal(b,c) for (a,b),(c,d) in zip(detail,detail[1:])),
                  'Built-in profiles require contiguous detail ranges from Z=4 to Z=7 mm. Use Keep project settings for other dimensions.')
        # Keep object/part geometry, placement, names, wall count and infill.
        # Do not let object-level process values silently override the selected preset.
        for o in objs:
            for elem in [o]+o.findall('part'):
                for m in elem.findall('metadata'):
                    k=m.get('key'); v=m.get('value')
                    if k=='extruder': check(v=='1','Unexpected object/part filament; use Keep project settings.')
                    elif k in known_keys and k not in ('wall_loops','sparse_infill_density'):
                        raise ValueError(f'Object/part override {k} conflicts with profile; clear it or use Keep project settings.')
        groups=settings.get('different_settings_to_system',[])
        check(len(groups)==4 and all(isinstance(x,str) for x in groups) and len(settings.get('inherits_group',[]))==4,
              'Unexpected process/preset group structure.')
        for k,v in changes.items():
            check(k in settings and isinstance(settings[k],type(v)) and (not isinstance(v,list) or len(settings[k])==len(v)),
                  f'Unexpected configuration schema for {k}; use a compatible X2D source project.')
        # Record the selected process overrides in the process group (not the printer group).
        settings.update(copy.deepcopy(changes))
        groups=settings['different_settings_to_system']
        groups[0]=';'.join(dict.fromkeys([k for k in groups[0].split(';') if k]+list(changes)))
        new=ET.Element('objects')
        for oid in ids:
            obj=ET.SubElement(new,'object',id=oid)
            for a,b,opts in p['ranges']:
                r=ET.SubElement(obj,'range',min_z=a,max_z=b)
                for k,v in opts.items(): ET.SubElement(r,'option',opt_key=k).text=v
        replacements={CONFIG:json.dumps(settings,indent=4).encode(),RANGES:ET.tostring(new,encoding='utf-8',xml_declaration=True)}
        created=False
        try:
            with zipfile.ZipFile(dst,'x',compression=zipfile.ZIP_DEFLATED) as out:
                created=True
                for info in z.infolist():
                    if info.filename in replacements:
                        out.writestr(copy.copy(info),replacements[info.filename])
                    else:
                        # Stream large geometry, using fast lossless ZIP compression.
                        target=copy.copy(info)
                        if target.compress_type==zipfile.ZIP_DEFLATED:
                            if hasattr(target,'compress_level'): target.compress_level=1
                            else: target._compresslevel=1
                        with z.open(info) as fi,out.open(target,'w') as fo:
                            shutil.copyfileobj(fi,fo,1024*1024)
            with zipfile.ZipFile(dst) as out:
                check(out.testzip() is None,'Profile archive failed CRC checks')
                check(out.namelist()==z.namelist(),'Archive entries changed')
                for info in z.infolist():
                    if info.filename not in replacements:
                        got=out.getinfo(info.filename)
                        check((info.CRC,info.file_size)==(got.CRC,got.file_size),f'Unexpected geometry/archive change: {info.filename}')
                check_config_overrides(out)
        except Exception:
            if created: dst.unlink(missing_ok=True)
            raise
    log(f'Applied {name} to {len(ids)} stamps. Original project retained. Profile copy: {dst}')
    return dst


def format_time(seconds):
    return f'{seconds//3600}h {(seconds%3600)//60:02d}m {seconds%60:02d}s' if seconds>0 else 'Unavailable'


def validate_targets(report, first=None, transition=None, fine_mm=None):
    if first is not None:
        check(abs(report[1]['first_model_z']-first)<.006,
              f'Actual first layer {report[1]["first_model_z"]} differs from requested {first}')
    if transition is not None:
        last=report[1]['last_model_z']; start=report[2]['ranges'][0]['start_z']
        # Permit a small slicer Z quantization offset, not a material gap or overlap.
        check(abs(last-start)<=.00100001,
              f'Material boundary discontinuity {last}/{start}; gap or overlap exceeds 0.001 mm')
        check(max(abs(last-transition),abs(start-transition))<=.02000001,
              f'Material boundary {last}/{start} differs from requested Z={transition} by more than 0.02 mm')
    if fine_mm is not None:
        thickness=0.; end=report[2]['last_model_z']
        for run in reversed(report[2]['ranges']):
            if run['layer_mm']>.08001 or abs(run['end_z']-end)>.0002: break
            thickness+=run['end_z']-run['start_z']; end=run['start_z']
        check(thickness+1e-5>=fine_mm,
              f'Only {thickness:.3f} mm of continuous <=0.08 mm layers at the crown; requested {fine_mm} mm')


def fix_file(src, dst=None, *, first=None, transition=None, fine_mm=None, log=print, profile=None):
    src=Path(src).resolve()
    check(src.is_file() and src.name.lower().endswith('.gcode.3mf'),'Select an existing sliced .gcode.3mf file')
    with zipfile.ZipFile(src) as z:
        s,report=inspect(z)
        validate_targets(report, first, transition, fine_mm)
        validate_profile(report, profile)
        target=transition if transition is not None else (profile_targets(profile)[2] if profile in PROFILES else None)
        if target is not None:
            last=report[1]['last_model_z']; start=report[2]['ranges'][0]['start_z']
            if max(abs(last-target),abs(start-target))>.0001:
                log(f'NOTICE: Actual material boundary {last:.4f}/{start:.4f} mm; requested {target:.4f} mm. Within 0.02 mm tolerance, contiguous within 0.001 mm. Inspect backing finish and first relief layer in Studio preview. G-code is not changed.')
        log(json.dumps(report,indent=2))
        groups=s['different_settings_to_system']
        tokens=[x for x in groups[-1].split(';') if x]
        missing=[x for x in RETAIN_FIELDS if x not in tokens]
        if not missing:
            log('R21 nozzle_diameter preset override already present. File is unchanged.')
            log('If Studio still reports 0.4/0.4, cancel and upload this exact sliced file. Do not re-slice or bypass the check.')
            return src,report
        groups[-1]=';'.join(tokens+missing)
        log('Applying exact R21 metadata repair: add only nozzle_diameter to final printer override group.')
        dst=Path(dst).resolve() if dst else src.with_name(src.name[:-len('.gcode.3mf')]+'_PresetOverride.gcode.3mf')
        check(dst!=src and not dst.exists(),f'Output already exists or would overwrite input: {dst}')
        created=False
        try:
            with zipfile.ZipFile(dst,'x',compression=zipfile.ZIP_DEFLATED) as out:
                created=True
                for info in z.infolist():
                    out.writestr(copy.copy(info),json.dumps(s,indent=4).encode() if info.filename==CONFIG else z.read(info.filename))
            with zipfile.ZipFile(dst) as out:
                _,after=inspect(out)
                check(report==after,'Toolpath summary changed')
                check(z.namelist()==out.namelist(),'Archive entries changed')
                for name in z.namelist():
                    if name!=CONFIG:
                        check(hashlib.sha256(z.read(name)).digest()==hashlib.sha256(out.read(name)).digest(),f'Unexpected change: {name}')
                # Confirm the only semantic config change is the preset override token.
                orig=json.loads(z.read(CONFIG)); final=json.loads(out.read(CONFIG))
                orig['different_settings_to_system'][-1]=groups[-1]
                check(orig==final,'Unexpected project settings change')
        except Exception:
            if created: dst.unlink(missing_ok=True)
            raise
    log('Original G-code and all non-config entries verified unchanged.')
    log('Open only this verified candidate via File > Open Project, not the input or raw upstream output. Never bypass a live mismatch.')
    return dst,report


def preflight(project):
    check(project.is_file() and project.name.lower().endswith('.3mf') and not project.name.lower().endswith('.gcode.3mf'),
          'Choose an unsliced Bambu Studio project (.3mf).')
    with zipfile.ZipFile(project) as z:
        check(z.testzip() is None,'Corrupt project ZIP')
        check(len(set(z.namelist()))==len(z.namelist()),'Duplicate project ZIP entries')
        s=json.loads(z.read(CONFIG))
        check(s.get('printer_model')=='Bambu Lab X2D' and s.get('printer_variant') in (None,'0.4'),
              'Use an X2D 0.4 mm project preset; other variants can lose process settings during rebasing.')
        check('0.4 nozzle' in s.get('printer_settings_id',''),'Save the project on the X2D 0.4 nozzle preset first.')
        f=s.get('filament_settings_id',[])
        check(len(f)==2 and 'PLA Basic' in f[0] and 'PLA Tough+' in f[1],
              'Expected filament 1 PLA Basic (aux) and filament 2 PLA Tough+ (main).')
        check(s.get('sparse_infill_density')=='100%','Expected 100% project infill.')
        check(s.get('enable_support')=='0','Turn off removable supports in the input project.')
        check(s.get('precise_z_height') in (None,'0'),'Turn Precise Z height off in the input project.')
        check_config_overrides(z)
        return s


def number(v,minimum,maximum,label):
    try: n=float(v)
    except (ValueError,TypeError): raise ValueError(f'{label}: enter a number')
    check(math.isfinite(n) and minimum<=n<=maximum,f'{label} must be between {minimum} and {maximum}')
    return n


def write_report(folder,report,final):
    p=folder/'validation.json'
    p.write_text(json.dumps({'status':'file checks passed; live printer compatibility and physical print quality not verified',
                            'file':str(final),'checks':report},indent=2),encoding='utf-8')
    return p


def slice_job(project, utility, cli, output_dir, layer, first, plate=1,
              transition=None, fine_mm=None, log=print, profile=PROJECT_PROFILE):
    project=Path(project).resolve(); utility=Path(utility).resolve(); cli=Path(cli).resolve()
    check(utility.is_file() and utility.name=='x2d_mixed_slice.py','Select the existing x2d_mixed_slice.py')
    for name in ('flatten.py','fix_plate_diameters.py'):
        check((utility.parent/name).is_file(),f'Missing upstream helper: {name}')
    check(cli.is_file(),'Bambu Studio executable not found; select the installed 2.9.1.70 executable.')
    check(profile==PROJECT_PROFILE or profile in PROFILES,'Unknown profile')
    if profile in PROFILES:
        layer,first,transition,fine_mm=profile_targets(profile)
    layer=number(layer,.08,.28,'Base layer height'); first=number(first,.08,.28,'First layer height')
    check(1<=int(plate)<=999,'Invalid plate number')
    if profile not in PROFILES: preflight(project)
    output_dir=Path(output_dir).resolve(); output_dir.mkdir(parents=True,exist_ok=True)
    # Unique job folders prevent reuse of stale or partially sliced output.
    job=Path(tempfile.mkdtemp(prefix=project.stem[:55]+'_',dir=output_dir))
    if profile in PROFILES:
        project=apply_profile(project,job/(project.stem+'_'+profile.replace(' ','')+'.3mf'),profile,log)
    raw=job/(project.stem+'_X2D_Main0.2_Aux0.4.gcode.3mf')
    cmd=[sys.executable,str(utility),str(project),'--filaments','0.4,0.2','--main','0.2','--aux','0.4',
         '--layer-height',str(layer),'--first-layer',str(first),'--prime-tower','off','--plate',str(plate),
         '--cli',str(cli),'--out',str(raw),'--work',str(job/'debug')]
    log('Job folder: '+str(job)); log('Command: '+subprocess.list2cmdline(cmd))
    rejected=False
    flags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0
    with (job/'utility.log').open('w',encoding='utf-8') as f:
        f.write(subprocess.list2cmdline(cmd)+'\n')
        with subprocess.Popen(cmd,cwd=utility.parent,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,
                              text=True,encoding='utf-8',errors='replace',bufsize=1,creationflags=flags) as p:
            for line in p.stdout:
                f.write(line); f.flush(); log(line.rstrip('\r\n'))
                if 'do not print this file' in line.lower(): rejected=True
            rc=p.wait()
    check(rc==0 and not rejected and raw.is_file(),
          f'Upstream slicing or validation failed. Do not print intermediate output. See {job / "utility.log"}')
    log('Upstream slice complete. Independently inspecting toolpaths and metadata...')
    final,report=fix_file(raw,first=first,transition=transition,fine_mm=fine_mm,log=log,profile=profile)
    report['selected_profile']=profile
    write_report(job,report,final)
    log('VALIDATED CANDIDATE: '+str(final))
    log('Verify main 0.2 mm / aux 0.4 mm, A3 / external spool and live compatibility. Do not re-slice.')
    return final,report


def launch_studio(executable, candidate):
    executable=Path(executable).resolve(); candidate=Path(candidate).resolve()
    check(executable.is_file(), 'Bambu Studio executable not found. Use Browse to locate v2.9.1.70.')
    check(candidate.is_file() and candidate.name.lower().endswith('.gcode.3mf'), 'No validated sliced file to open.')
    # Only called after this run has passed file checks; no print/send command is issued.
    return subprocess.Popen([str(executable),str(candidate)],cwd=str(executable.parent))


def gui():
    import tkinter as tk
    from tkinter import ttk, filedialog, messagebox
    root=tk.Tk(); root.title('Charm X2D Slicer 2.3 | Print profiles'); root.geometry('1040x900'); root.minsize(850,760)
    frame=ttk.Frame(root,padding=14); frame.pack(fill='both',expand=True); frame.columnconfigure(1,weight=1)
    ttk.Label(frame,text='Charm X2D Slicer',font=('Segoe UI',19,'bold')).grid(row=0,column=0,columnspan=3,sticky='w')
    ttk.Label(frame,text='Bambu X2D • main 0.2 / aux 0.4 • PLA Tough+ / PLA Basic • Studio 2.9.1.70').grid(row=1,column=0,columnspan=3,sticky='w',pady=(2,12))
    vars={k:tk.StringVar(value=v) for k,v in {
        'project':'','utility':str(ROOT/'x2d_mixed_slice.py'),'cli':CLI_DEFAULT,'output':str(ROOT/'Charm_Sliced_Jobs'),
        'layer':'0.25','first':'0.25','plate':'1','transition':'4.00','fine':''}.items()}
    mode=tk.StringVar(value='slice')
    auto_open=tk.BooleanVar(value=True)
    ttk.Radiobutton(frame,text='Slice project + validate + fix',variable=mode,value='slice').grid(row=2,column=0,columnspan=2,sticky='w')
    ttk.Radiobutton(frame,text='Validate / fix existing sliced file',variable=mode,value='fix').grid(row=3,column=0,columnspan=2,sticky='w')
    def browse(key):
        if key=='output': v=filedialog.askdirectory()
        else:
            types={'project':[('Bambu 3MF','*.3mf')],'utility':[('Python script','*.py')],'cli':[('Executable','*.exe')]}
            v=filedialog.askopenfilename(filetypes=types[key]+[('All files','*')])
        if v:vars[key].set(v)
    for row,key,label in [(4,'project','Input project / sliced file'),(5,'utility','Third-party slicer'),(6,'cli','Bambu Studio executable'),(7,'output','Output folder (slice mode)')]:
        ttk.Label(frame,text=label).grid(row=row,column=0,sticky='w',pady=3)
        ttk.Entry(frame,textvariable=vars[key]).grid(row=row,column=1,sticky='ew',padx=8)
        ttk.Button(frame,text='Browse…',command=lambda k=key:browse(k)).grid(row=row,column=2,sticky='ew')
    profile=tk.StringVar(value=DEFAULT_PROFILE)
    profiles=ttk.LabelFrame(frame,text='Manufacturing profile',padding=8)
    profiles.grid(row=8,column=0,columnspan=3,sticky='ew',pady=(10,4)); profiles.columnconfigure(1,weight=1)
    ttk.Label(profiles,text='Print quality').grid(row=0,column=0,sticky='w',padx=(0,10))
    picker=ttk.Combobox(profiles,textvariable=profile,values=tuple(PROFILES)+(PROJECT_PROFILE,),state='readonly',width=24)
    picker.grid(row=0,column=1,sticky='w')
    summary=tk.StringVar(value=''); estimate_text=tk.StringVar(value='')
    ttk.Label(profiles,textvariable=summary,wraplength=850).grid(row=1,column=0,columnspan=2,sticky='w',pady=(6,2))
    ttk.Label(profiles,textvariable=estimate_text,wraplength=850).grid(row=2,column=0,columnspan=2,sticky='w',pady=(2,0))
    estimates={}
    def project_key(d):
        try:
            p=Path(d['project']).resolve(); st=p.stat()
            return (str(p),st.st_size,st.st_mtime_ns,d['plate'],d['cli'],d['utility'])
        except (OSError,ValueError):return None
    def show_estimates(*_):
        key=project_key({k:v.get() for k,v in vars.items()})
        items=[f'{n}: {format_time(estimates[(key,n)])}' for n in tuple(PROFILES)+(PROJECT_PROFILE,) if (key,n) in estimates]
        estimate_text.set('This project — '+('  |  '.join(items) if items else 'No slicer estimate yet. Choose Estimate print time to slice without opening Studio.'))
    options=ttk.Frame(frame);options.grid(row=9,column=0,columnspan=3,sticky='ew',pady=8)
    option_widgets={}

    for i,(key,label,values) in enumerate([('layer','Base layer (mm)',('0.16','0.20','0.24','0.25','0.28')),('first','First layer (mm)',('0.12','0.16','0.20','0.24','0.25','0.28')),('plate','Plate',()),('transition','Check transition Z (optional)',()),('fine','Check final 0.08 mm depth (optional)',())]):
        ttk.Label(options,text=label).grid(row=i//3*2,column=i%3,sticky='w',padx=(0,14))
        w=ttk.Combobox(options,textvariable=vars[key],values=values,width=15) if values else ttk.Entry(options,textvariable=vars[key],width=15)
        w.grid(row=i//3*2+1,column=i%3,sticky='w',pady=(2,6)); option_widgets[key]=w
    def select_profile(*_):
        name=profile.get(); built=name in PROFILES and mode.get()=='slice'
        if built:
            a,b,c,d=profile_targets(name)
            for k,v in zip(('layer','first','transition','fine'),(a,b,c,d)):vars[k].set(f'{v:.2f}')
        for k in ('layer','first','transition','fine'):
            option_widgets[k].configure(state='readonly' if built else 'normal')
        summary.set(PROFILE_TEXT.get(name,PROFILE_TEXT[PROJECT_PROFILE]) if mode.get()=='slice' else 'Existing sliced file: validate and retain nozzle metadata only. No reslicing or quality changes.')
        show_estimates()
    def switch_mode(*_):
        if mode.get()=='fix':
            profile.set(PROJECT_PROFILE); picker.configure(state='disabled')
            vars['transition'].set(''); vars['fine'].set('')
        else:
            picker.configure(state='readonly'); profile.set(DEFAULT_PROFILE)
        select_profile()
    profile.trace_add('write',select_profile); mode.trace_add('write',switch_mode)
    def load_project_settings(*_):
        if mode.get()!='slice':return
        try:
            path=Path(vars['project'].get())
            if not path.is_file() or path.name.lower().endswith('.gcode.3mf'):return
            with zipfile.ZipFile(path) as z:
                s=json.loads(z.read(CONFIG))
                profile.set(PROJECT_PROFILE)
                vars['layer'].set(s['layer_height']); vars['first'].set(s['initial_layer_print_height'])
                vars['fine'].set(''); vars['transition'].set('')
                if 'R22.8' in s.get('print_settings_id',''):
                    vars['fine'].set('0.40'); vars['transition'].set('4.00')
                elif any(v in s.get('print_settings_id','') for v in ('R22.6','R22.7','R22.9')):
                    vars['fine'].set('1.00'); vars['transition'].set('4.00')
        except (OSError,ValueError,KeyError,zipfile.BadZipFile):pass
    vars['project'].trace_add('write',load_project_settings)
    for k in ('project','plate','cli','utility'):vars[k].trace_add('write',show_estimates)
    select_profile()
    ttk.Label(frame,text='Built-in profiles apply to standard 4 mm backing + 3 mm relief projects with existing Z=4–7 mm assignments.\nFor other dimensions or custom ranges, select Keep project settings.').grid(row=10,column=0,columnspan=3,sticky='w')
    ttk.Label(frame,text='Fixed profile: 100% infill • no removable supports • prime tower off • one material transition.').grid(row=11,column=0,columnspan=3,sticky='w',pady=(2,8))
    ttk.Checkbutton(frame,text='Automatically open the validated file in Bambu Studio',variable=auto_open).grid(row=12,column=0,columnspan=3,sticky='w',pady=(0,8))
    buttons=ttk.Frame(frame);buttons.grid(row=13,column=0,columnspan=3,sticky='ew')
    status=tk.StringVar(value='Select a project to begin.')
    ttk.Label(frame,textvariable=status,wraplength=850).grid(row=14,column=0,columnspan=3,sticky='w',pady=6)
    logbox=tk.Text(frame,height=15,wrap='word',font=('Consolas',10)); logbox.grid(row=15,column=0,columnspan=2,sticky='nsew')
    scroll=ttk.Scrollbar(frame,orient='vertical',command=logbox.yview);scroll.grid(row=15,column=2,sticky='ns');logbox.configure(yscrollcommand=scroll.set)
    frame.rowconfigure(15,weight=1)
    messages=queue.Queue(); result={'path':None,'cli':None,'running':False}
    def emit(s):messages.put(('log',str(s)))
    def optional(s,label):return None if not s.strip() else number(s,0,1000,label)
    def start(estimate=False):
        try:
            d={k:v.get() for k,v in vars.items()}; m=mode.get(); launch=auto_open.get() and not estimate
            chosen=profile.get() if m=='slice' else PROJECT_PROFILE
            key=project_key(d)
            check(not estimate or m=='slice','Choose Slice project mode to estimate a profile.')
            check(d['project'].strip(),'Select an input file.')
            t=optional(d['transition'],'Transition Z'); f=optional(d['fine'],'Final ultra-fine depth')
            if launch: check(Path(d['cli']).is_file(),'Select your installed Bambu Studio executable before enabling automatic launch.')
            if m=='slice':
                check(all(d[k].strip() for k in ('utility','cli','output')),'Select all required paths.')
                plate=int(d['plate']); l=number(d['layer'],.08,.28,'Layer'); first=number(d['first'],.08,.28,'First layer')
        except Exception as e:messagebox.showerror('Input error',str(e));return
        result.update(path=None,cli=None,running=True); runbutton.config(state='disabled'); estimatebutton.config(state='disabled'); openbutton.config(state='disabled'); folderbutton.config(state='disabled'); logbox.delete('1.0','end');status.set(('Estimating via real slice' if estimate else 'Slicing / validating')+' — '+chosen+' — see live log below.')
        def work():
            try:
                if m=='slice':out,report=slice_job(d['project'],d['utility'],d['cli'],d['output'],l,first,plate,t,f,emit,profile=chosen)
                else:out,report=fix_file(d['project'],transition=t,fine_mm=f,log=emit)
                messages.put(('done',(out,report,d['cli'],launch,key,chosen,m)))
            except Exception as e:messages.put(('error',str(e)))
        threading.Thread(target=work,daemon=True).start()
    def open_studio():
        p=result['path']; exe=Path(result['cli'] or CLI_DEFAULT)
        if not p:return
        try:
            launch_studio(exe,p)
            logbox.insert('end','\nBambu Studio launch requested for: '+str(p)+'\n');logbox.see('end')
        except Exception as e:
            logbox.insert('end','\nValidated file saved; Studio launch failed: '+str(e)+'\n');logbox.see('end')
            messagebox.showerror('Open failed — validated file retained',str(e))
    def open_folder():
        if result['path']:
            try:os.startfile(str(result['path'].parent))
            except Exception as e:messagebox.showerror('Open failed',str(e))
    runbutton=ttk.Button(buttons,text='Slice, Fix & Open',command=start);runbutton.pack(side='left')
    estimatebutton=ttk.Button(buttons,text='Estimate print time',command=lambda:start(True));estimatebutton.pack(side='left',padx=8)
    openbutton=ttk.Button(buttons,text='Open candidate in Bambu Studio',command=open_studio,state='disabled');openbutton.pack(side='left',padx=8)
    folderbutton=ttk.Button(buttons,text='Open output folder',command=open_folder,state='disabled');folderbutton.pack(side='left')
    def poll():
        while True:
            try:kind,data=messages.get_nowait()
            except queue.Empty:break
            if kind=='log':logbox.insert('end',data+'\n');logbox.see('end')
            elif kind=='error':
                result['running']=False;runbutton.config(state='normal');estimatebutton.config(state='normal');status.set('STOP — no validated candidate. '+data);logbox.insert('end','\nSTOP: '+data+'\n');logbox.see('end')
            else:
                out,report,exe,launch,key,chosen,m=data; result.update(path=out,cli=exe,running=False);runbutton.config(state='normal');estimatebutton.config(state='normal');openbutton.config(state='normal');folderbutton.config(state='normal')
                seconds=report['estimated_seconds']
                if m=='slice' and key is not None and seconds>0:
                    estimates[(key,chosen)]=seconds;show_estimates()
                status.set(f'{chosen}: file checks passed • {format_time(seconds)} estimated • {report["material_g"]} g. Verify live nozzle/spool mapping before printing.')
                logbox.insert('end','\nCandidate: '+str(out)+'\nDo not re-slice. Never bypass a live nozzle mismatch.\n');logbox.see('end')
                if launch: open_studio()
        root.after(100,poll)
    def close():
        if result['running']:messagebox.showinfo('Job running','Please allow the current slice/validation to finish before closing.');return
        root.destroy()
    root.protocol('WM_DELETE_WINDOW',close);root.after(100,poll);root.mainloop()


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    sub=ap.add_subparsers(dest='mode')
    s=sub.add_parser('slice',help='Slice and validate/retain nozzle metadata')
    s.add_argument('project');s.add_argument('--utility',default=str(ROOT/'x2d_mixed_slice.py'));s.add_argument('--cli',default=CLI_DEFAULT)
    s.add_argument('--profile',choices=['fast','fine','ultra','project'],default='project',help='Built-in standard 4+3 mm stamp profile; project keeps existing settings')
    s.add_argument('--output-dir',default=str(ROOT/'Charm_Sliced_Jobs'));s.add_argument('--layer-height',type=float,default=.24);s.add_argument('--first-layer',type=float,default=.24);s.add_argument('--plate',type=int,default=1)
    f=sub.add_parser('fix',help='Validate and fix an existing sliced archive');f.add_argument('file');f.add_argument('--cli',default=CLI_DEFAULT)
    for p in (s,f):
        p.add_argument('--launch',action='store_true',help='Open validated candidate in Bambu Studio after success')
        p.add_argument('--transition-z',type=float,help='Optional exact material boundary check')
        p.add_argument('--fine-depth',type=float,help='Optional minimum consecutive final <=0.08 mm layers, in mm')
    a=ap.parse_args()
    if a.mode is None:gui();return
    for v,label in [(a.transition_z,'Transition'),(a.fine_depth,'Fine depth')]:
        if v is not None:number(v,0,1000,label)
    if a.mode=='slice':
        chosen={'fast':'Fast','fine':'Fine Detail','ultra':'Ultra Fine Detail','project':PROJECT_PROFILE}[a.profile]
        out,report=slice_job(a.project,a.utility,a.cli,a.output_dir,a.layer_height,a.first_layer,a.plate,a.transition_z,a.fine_depth,profile=chosen)
        print('Estimated print time:',format_time(report['estimated_seconds']))
    else:
        out,report=fix_file(a.file,transition=a.transition_z,fine_mm=a.fine_depth)
        print('Validated candidate:',out)
        print('Verify the live nozzle/spool mapping in Bambu Studio. No physical print was sent.')
    if a.launch:
        try: launch_studio(a.cli,out)
        except Exception as e: print('Validated file retained, but Studio launch failed:',e,file=sys.stderr);sys.exit(2)


if __name__=='__main__':
    try:main()
    except Exception as e:
        print('STOP - no validated output:',e,file=sys.stderr);sys.exit(1)
