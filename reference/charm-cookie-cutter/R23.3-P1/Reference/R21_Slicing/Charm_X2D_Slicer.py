"""Charm X2D Slicer — local GUI/CLI wrapper for the tested two-filament stamp workflow.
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
    check_config_overrides(z)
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
        runs=[]
        for end,h in sorted(zz.items()):
            start=round(end-h,4)
            if runs and abs(runs[-1]['layer_mm']-h)<.0001 and abs(runs[-1]['end_z']-start)<.0002:
                runs[-1]['end_z']=end; runs[-1]['layers']+=1
            else:
                runs.append({'start_z':start,'end_z':end,'layer_mm':h,'layers':1})
        report[i+1]['ranges']=runs
    check(max(rows[0]) < min(rows[1]), 'Unexpected overlapping material ranges')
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


def validate_targets(report, first=None, transition=None, fine_mm=None):
    if first is not None:
        check(abs(report[1]['first_model_z']-first)<.006,
              f'Actual first layer {report[1]["first_model_z"]} differs from requested {first}')
    if transition is not None:
        last=report[1]['last_model_z']; start=report[2]['ranges'][0]['start_z']
        check(abs(last-transition)<.006 and abs(start-transition)<.006,
              f'Material boundary {last}/{start} differs from requested Z={transition}')
    if fine_mm is not None:
        thickness=0.; end=report[2]['last_model_z']
        for run in reversed(report[2]['ranges']):
            if run['layer_mm']>.08001 or abs(run['end_z']-end)>.0002: break
            thickness+=run['end_z']-run['start_z']; end=run['start_z']
        check(thickness+1e-5>=fine_mm,
              f'Only {thickness:.3f} mm of continuous <=0.08 mm layers at the crown; requested {fine_mm} mm')


def fix_file(src, dst=None, *, first=None, transition=None, fine_mm=None, log=print):
    src=Path(src).resolve()
    check(src.is_file() and src.name.lower().endswith('.gcode.3mf'),'Select an existing sliced .gcode.3mf file')
    with zipfile.ZipFile(src) as z:
        s,report=inspect(z)
        validate_targets(report, first, transition, fine_mm)
        log(json.dumps(report,indent=2))
        groups=s['different_settings_to_system']
        if 'nozzle_diameter' in groups[-1].split(';'):
            log('Nozzle override already present. No metadata changes needed.')
            return src,report
        groups[-1]=';'.join([x for x in groups[-1].split(';') if x]+['nozzle_diameter'])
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
              transition=None, fine_mm=None, log=print):
    project=Path(project).resolve(); utility=Path(utility).resolve(); cli=Path(cli).resolve()
    check(utility.is_file() and utility.name=='x2d_mixed_slice.py','Select the existing x2d_mixed_slice.py')
    for name in ('flatten.py','fix_plate_diameters.py'):
        check((utility.parent/name).is_file(),f'Missing upstream helper: {name}')
    check(cli.is_file(),'Bambu Studio executable not found; select the installed 2.9.1.70 executable.')
    layer=number(layer,.08,.28,'Base layer height'); first=number(first,.08,.28,'First layer height')
    check(1<=int(plate)<=999,'Invalid plate number')
    preflight(project)
    output_dir=Path(output_dir).resolve(); output_dir.mkdir(parents=True,exist_ok=True)
    # Unique job folders prevent reuse of stale or partially sliced output.
    job=Path(tempfile.mkdtemp(prefix=project.stem[:55]+'_',dir=output_dir))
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
    final,report=fix_file(raw,first=first,transition=transition,fine_mm=fine_mm,log=log)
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
    root=tk.Tk(); root.title('Charm X2D Slicer | Mixed-nozzle stamps'); root.geometry('960x780'); root.minsize(800,680)
    frame=ttk.Frame(root,padding=14); frame.pack(fill='both',expand=True); frame.columnconfigure(1,weight=1)
    ttk.Label(frame,text='Charm X2D Slicer',font=('Segoe UI',19,'bold')).grid(row=0,column=0,columnspan=3,sticky='w')
    ttk.Label(frame,text='Bambu X2D • main 0.2 / aux 0.4 • PLA Tough+ / PLA Basic • Studio 2.9.1.70').grid(row=1,column=0,columnspan=3,sticky='w',pady=(2,12))
    vars={k:tk.StringVar(value=v) for k,v in {
        'project':'','utility':str(ROOT/'x2d_mixed_slice.py'),'cli':CLI_DEFAULT,'output':str(ROOT/'Charm_Sliced_Jobs'),
        'layer':'0.24','first':'0.24','plate':'1','transition':'','fine':''}.items()}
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
    options=ttk.Frame(frame);options.grid(row=8,column=0,columnspan=3,sticky='ew',pady=10)
    for i,(key,label,values) in enumerate([('layer','Base layer (mm)',('0.16','0.20','0.24','0.28')),('first','First layer (mm)',('0.12','0.16','0.20','0.24','0.28')),('plate','Plate',()),('transition','Check transition Z (optional)',()),('fine','Check final 0.08 mm depth (optional)',())]):
        ttk.Label(options,text=label).grid(row=i//3*2,column=i%3,sticky='w',padx=(0,14))
        w=ttk.Combobox(options,textvariable=vars[key],values=values,width=15) if values else ttk.Entry(options,textvariable=vars[key],width=15)
        w.grid(row=i//3*2+1,column=i%3,sticky='w',pady=(2,6))
    ttk.Label(frame,text='For R21 ProgressiveFast: 0.24 / 0.24, optional checks Z=4 and final depth=1.\nExisting height-range modifiers are preserved by the slicer; this app does not create them.').grid(row=9,column=0,columnspan=3,sticky='w')
    ttk.Label(frame,text='Fixed profile: 100% infill • no removable supports • prime tower off • one material transition.').grid(row=10,column=0,columnspan=3,sticky='w',pady=(2,8))
    ttk.Checkbutton(frame,text='Automatically open the validated file in Bambu Studio',variable=auto_open).grid(row=11,column=0,columnspan=3,sticky='w',pady=(0,8))
    buttons=ttk.Frame(frame);buttons.grid(row=12,column=0,columnspan=3,sticky='ew')
    status=tk.StringVar(value='Select a project to begin.')
    ttk.Label(frame,textvariable=status,wraplength=850).grid(row=13,column=0,columnspan=3,sticky='w',pady=6)
    logbox=tk.Text(frame,height=15,wrap='word',font=('Consolas',10)); logbox.grid(row=14,column=0,columnspan=2,sticky='nsew')
    scroll=ttk.Scrollbar(frame,orient='vertical',command=logbox.yview);scroll.grid(row=14,column=2,sticky='ns');logbox.configure(yscrollcommand=scroll.set)
    frame.rowconfigure(14,weight=1)
    messages=queue.Queue(); result={'path':None,'cli':None,'running':False}
    def emit(s):messages.put(('log',str(s)))
    def optional(s,label):return None if not s.strip() else number(s,0,1000,label)
    def start():
        try:
            d={k:v.get() for k,v in vars.items()}; m=mode.get(); launch=auto_open.get()
            check(d['project'].strip(),'Select an input file.')
            t=optional(d['transition'],'Transition Z'); f=optional(d['fine'],'Final ultra-fine depth')
            if launch: check(Path(d['cli']).is_file(),'Select your installed Bambu Studio executable before enabling automatic launch.')
            if m=='slice':
                check(all(d[k].strip() for k in ('utility','cli','output')),'Select all required paths.')
                plate=int(d['plate']); l=number(d['layer'],.08,.28,'Layer'); first=number(d['first'],.08,.28,'First layer')
        except Exception as e:messagebox.showerror('Input error',str(e));return
        result.update(path=None,cli=None,running=True); runbutton.config(state='disabled'); openbutton.config(state='disabled'); folderbutton.config(state='disabled'); logbox.delete('1.0','end');status.set('Working — see live log below.')
        def work():
            try:
                if m=='slice':out,report=slice_job(d['project'],d['utility'],d['cli'],d['output'],l,first,plate,t,f,emit)
                else:out,report=fix_file(d['project'],transition=t,fine_mm=f,log=emit)
                messages.put(('done',(out,report,d['cli'],launch)))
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
    openbutton=ttk.Button(buttons,text='Open candidate in Bambu Studio',command=open_studio,state='disabled');openbutton.pack(side='left',padx=8)
    folderbutton=ttk.Button(buttons,text='Open output folder',command=open_folder,state='disabled');folderbutton.pack(side='left')
    def poll():
        while True:
            try:kind,data=messages.get_nowait()
            except queue.Empty:break
            if kind=='log':logbox.insert('end',data+'\n');logbox.see('end')
            elif kind=='error':
                result['running']=False;runbutton.config(state='normal');status.set('STOP — no validated candidate. '+data);logbox.insert('end','\nSTOP: '+data+'\n');logbox.see('end')
            else:
                out,report,exe,launch=data; result.update(path=out,cli=exe,running=False);runbutton.config(state='normal');openbutton.config(state='normal');folderbutton.config(state='normal')
                seconds=report['estimated_seconds'];status.set(f'File checks passed • {seconds//3600}h {(seconds%3600)//60}m • {report["material_g"]} g. Verify live nozzle/spool mapping before printing.')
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
    if a.mode=='slice':out,report=slice_job(a.project,a.utility,a.cli,a.output_dir,a.layer_height,a.first_layer,a.plate,a.transition_z,a.fine_depth)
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
