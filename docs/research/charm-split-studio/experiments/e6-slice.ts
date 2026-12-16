import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { projectConfig, writeBambu3mf, BAMBU_STUDIO_VERSION, type Config } from '@charm-studio/bambu3mf';
const studio='C:/Program Files/Bambu Studio', exe=join(studio,'bambu-studio.exe'), bbl=join(studio,'resources/profiles/BBL');
const [,, models, outDir] = process.argv; const M=JSON.parse(readFileSync(models!,'utf8'));
type Raw=Record<string,any>;
const presets=(kind:string)=>{const raw=new Map<string,Raw>(); for(const f of readdirSync(join(bbl,kind)))if(f.endsWith('.json')){const d=JSON.parse(readFileSync(join(bbl,kind,f),'utf8'));raw.set(String(d.name??f.slice(0,-5)),d);} const go=(n:string):Raw=>{const own=raw.get(n); if(!own)throw new Error('no '+kind+' '+n); const m:Raw={}; for(const p of [...(own.inherits?[own.inherits]:[]),...(own.include??[])])Object.assign(m,go(p)); return Object.assign(m,own);}; return go;};
const mac=presets('machine'),pro=presets('process'),fil=presets('filament');
const clean=(d:Raw)=>Object.fromEntries(Object.entries(d).filter(([k])=>k!=='inherits'&&k!=='include').map(([k,v])=>[k,Array.isArray(v)?v.map(String):String(v)])) as Config;
const P:Record<string,[string,string,string,number[]]>={A1:['Bambu Lab A1 0.4 nozzle','0.20mm Standard @BBL A1','Bambu PLA Basic @BBL A1',[1,1]],X2D:['Bambu Lab X2D 0.4 nozzle','0.20mm Standard @BBL X2D','Bambu PLA Basic @BBL X2D 0.4 nozzle',[1,2]]};
const C=128; const cases:Record<string,{objs:[string,number,number,number][],two?:boolean,support:boolean}>={
 shape_whole:{objs:[['whole',C,C,1]],support:true}, shape_split:{objs:[['torso',C-25,C,1],['head',C+20,C,1],['armR',C+50,C,1],['armL',C+50,C+25,1]],support:true},
 colour_together:{objs:[['torso',C,C,1],['pack',C,C,2]],two:true,support:false}, colour_apart_1:{objs:[['torso',C,C,1]],support:false}, colour_apart_2:{objs:[['pack',C,C,1]],support:false}};
const rows:any[]=[]; mkdirSync(outDir!,{recursive:true});
for(const pr of ['A1','X2D']) for(const [name,c] of Object.entries(cases)){ const [m,p,f,ex]=P[pr]!; const row:any={printer:pr,name};
 try{ const ov:Config={enable_support:c.support?'1':'0',support_type:'tree(auto)',enable_prime_tower:c.two?'1':'0'};
  const fp=fil(f); const cfg=projectConfig({machine:clean(mac(m)),machineName:m,process:clean(pro(p)),processName:p,processOverrides:ov,filaments:(c.two?[0,1]:[0]).map(i=>({preset:clean(fp),presetName:f,filamentId:String(fp.filament_id??''),colour:i?'#E04060':'#FFFFFF',extruder:ex[i]!,overrides:{}})),bedType:'Textured PEI Plate',bambuVersion:BAMBU_STUDIO_VERSION}); Object.assign(cfg,ov,{wipe_tower_x:['180'],wipe_tower_y:['180']});
  const objects=c.objs.map(([k,x,y,fi])=>({name:k,mesh:{positions:M[k].positions,indices:M[k].indices},position:[x,y,0] as [number,number,number],filament:fi,settings:{},ranges:[]}));
  const d=join(outDir!,pr+'_'+name); rmSync(d,{recursive:true,force:true}); mkdirSync(d,{recursive:true}); const file=join(d,'in.3mf');
  writeFileSync(file,writeBambu3mf({objects,plates:[{name,objects:objects.map((_,i)=>i),...(c.two?{filamentMapMode:'Manual',filamentMaps:ex}:{})}],projectSettings:cfg,bambuVersion:BAMBU_STUDIO_VERSION}));
  const r=spawnSync(exe,['--slice','0','--outputdir',d,file],{cwd:d,encoding:'utf8',timeout:600000}); const rj=join(d,'result.json'); const res=existsSync(rj)?JSON.parse(readFileSync(rj,'utf8')):null;
  if(!res||res.return_code!==0){row.error=res?.error_string??(r.stdout+r.stderr).slice(-300);} else { const pl=res.sliced_plates[0]; row.min=+(pl.main_predication/60).toFixed(1); row.totalMin=+((pl.total_predication??0)/60).toFixed(1); row.grams=pl.filaments.map((x:any)=>+Number(x.total_used_g).toFixed(2)); row.mainGrams=pl.filaments.map((x:any)=>+Number(x.main_used_g).toFixed(2));
   const g=readdirSync(d).find(x=>x.endsWith('.gcode')); if(g){const t=readFileSync(join(d,g),'utf8'); let feat='';const e:Record<string,number>={}; let tc=0; for(const l of t.split('\n')){ if(l.startsWith('; FEATURE: '))feat=l.slice(11).trim(); else if(/^T[0-9]\b/.test(l)||/^M620 S\d/.test(l))tc++; else if(/^G[123] /.test(l)){const q=/ E(-?[\d.]+)/.exec(l); if(q&&/[XY]/.test(l)&&+q[1]!>0)e[feat]=(e[feat]??0)+ +q[1]!;}} const k=Math.PI*0.875**2*1.26/1000; row.featureG=Object.fromEntries(Object.entries(e).map(([a,b])=>[a,+(b*k).toFixed(2)])); row.toolLines=tc; row.header=t.split('\n').slice(0,60).filter(l=>/filament (change|weight|density)|total.*(time|weight)/i.test(l)).map(l=>l.trim()); } }
 }catch(e:any){row.error=String(e.message).slice(0,300);} rows.push(row); console.log(JSON.stringify(row)); writeFileSync(join(outDir!,'e6.json'),JSON.stringify(rows,null,1)); }
