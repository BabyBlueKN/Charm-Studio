import { useState } from 'react';
import { papers,stickerPresets } from '@charm-studio/defaults';
import { parseInstructions,type Task } from './instructions';
import { validTask,type Job,type Provenance } from './model';
import type { Result } from './worker';
import { capabilities,names,type Name,type Settings } from './providers';

export function Planning({job,confirm,interpret}:{job:Job;confirm:(tasks:Task[],record?:Provenance)=>void;
  interpret:(input:string,receive:(p:NonNullable<Result['proposal']>)=>void)=>void}) {
  const [input,setInput]=useState('');
  const [plan,setPlan]=useState<{tasks:Task[];unknown:string[];record?:Provenance}>();
  return <details>
    <summary>Production instructions</summary>
    <textarea aria-label="Instructions" value={input} onChange={e=>{setInput(e.target.value);setPlan(undefined);}}/>
    <button disabled={!input.trim()} onClick={()=>setPlan(parseInstructions(input))}>Parse instructions</button>
    <button disabled={!input.trim()} onClick={()=>interpret(input,p=>setPlan({...p,unknown:[]}))}>Ask provider · text only</button>
    {plan && <>
      {!!plan.unknown.length && <p>Skipped · {plan.unknown.join(' / ')}</p>}
      {plan.tasks.map((task,i)=>{
        const update=(patch:Partial<Task>)=>setPlan({...plan,tasks:plan.tasks.map(t=>t===task?{...t,...patch} as Task:t)});
        return <fieldset key={i}><legend>{task.kind}</legend>
          {Object.entries(task).filter(([k])=>k!=='kind').map(([k,v])=>{
            const values=k==='paper'?Object.keys(papers):k==='axis'?['width','height']:k==='name'?stickerPresets.map(p=>p.name):null;
            return <label key={k}>{k}{values?<select value={v} onChange={e=>update({[k]:e.target.value})}>
              {values.map(s=><option key={s}>{s}</option>)}</select>:k==='goal'?v:
              <input type={typeof v==='number'?'number':k==='color'?'color':'text'} value={v}
                onChange={e=>update({[k]:typeof v==='number'?+e.target.value:e.target.value.normalize()})}/>}</label>;
          })}
          <button onClick={()=>setPlan({...plan,tasks:plan.tasks.filter(t=>t!==task)})}>Remove task</button>
        </fieldset>;
      })}
      <p>Confirm to apply sizes, borders, presets and paper to current items. Name exceptions first. Extract and replace tasks require manual selection. Arrange packs approved items.</p>
      <button disabled={!plan.tasks.length||!plan.tasks.every(validTask)||!job.items.length&&plan.tasks.some(t=>['size','preset','border'].includes(t.kind))}
        onClick={()=>confirm(plan.tasks,plan.record)}>Confirm tasks</button>
    </>}
    {!!job.tasks?.length && <ol>{job.tasks.map((t,i)=><li key={i}>{Object.values(t).join(' · ')}</li>)}</ol>}
  </details>;
}

export function Routing({settings,set}:{settings:Settings;set:(s:Settings)=>void}) {
  return <details>
    <summary>Providers · {settings.allow?'remote allowed':'offline'}</summary>
    <p>Mock creates test patterns and reports “Melissa” for OCR. It adds no real detail.</p>
    <label>Allow remote for this job and session<input type="checkbox" checked={settings.allow}
      onChange={e=>set({...settings,allow:e.target.checked})}/></label>
    {settings.allow && <>
      <p>Selected routes may send decoration pixels, masks and prompts to each listed service, including OCR after text edits. Use trusted endpoints only.</p>
      {names.slice(1).map(name=>{
        const endpoint=settings.endpoints[name]??{url:'',token:''};
        return <details key={name}><summary>{name}</summary>
          {(['url','token'] as const).map(k=><label key={k}>{k}<input type={k==='token'?'password':'url'} autoComplete="off"
            value={endpoint[k]} onChange={e=>set({...settings,endpoints:{...settings.endpoints,[name]:{...endpoint,[k]:e.target.value}}})}/></label>)}
        </details>;
      })}
      {capabilities.map(cap=>{
        const route=settings.routes[cap]??['mock'];
        const change=(list:Name[])=>set({...settings,routes:{...settings.routes,[cap]:list}});
        const choices=names.filter(n=>n!=='comfyui'||['edit','upscale','inpaint','generate'].includes(cap));
        return <fieldset key={cap}><legend>{cap}</legend>
          <label>First<select value={route[0]} onChange={e=>change([e.target.value as Name])}>
            {choices.map(n=><option key={n}>{n}</option>)}</select></label>
          <label>Fallback<select value={route[1]??''} onChange={e=>change(e.target.value?[route[0]!,e.target.value as Name]:[route[0]!])}>
            <option value="">None</option>{choices.filter(n=>n!==route[0]).map(n=><option key={n}>{n}</option>)}</select></label>
        </fieldset>;
      })}
    </>}
  </details>;
}
