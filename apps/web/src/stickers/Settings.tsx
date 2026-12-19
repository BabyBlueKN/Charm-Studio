import { useState } from 'react';
import { papers, stickerPresets } from '@charm-studio/defaults';
import { pixels, size, units, type Item, type Preset, type Sheet } from './model';

export function Field({ label,value,set,min = 0,max = 5000,integer = false }: {
  label: string; value: number; set: (n: number) => void; min?: number; max?: number; integer?: boolean;
}) {
  return <label>{label}<input key={value} type="number" defaultValue={+value.toFixed(6)}
    min={min} max={max} step={integer ? 1 : 'any'} required
    onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    onBlur={e => {
      const el = e.currentTarget;
      if (el.validity.valid && el.value !== el.defaultValue) set(el.valueAsNumber);
      else el.value = el.defaultValue;
    }} /></label>;
}

export function Sizing({ item: i,edit,native }: {
  item: Item; edit: (changes: Partial<Item>) => void; native?: { width: number; height: number };
}) {
  const [unit,setUnit] = useState<keyof typeof units>('mm');
  const scale = units[unit];
  const longest = Math.max(i.width,i.height);
  return <>
    <label>Units<select value={unit} onChange={e => setUnit(e.target.value as keyof typeof units)}>
      {Object.keys(units).map(u => <option key={u}>{u}</option>)}</select></label>
    <label>Lock aspect<input type="checkbox" checked={i.locked} onChange={() => edit({ locked: !i.locked })}/></label>
    {(['width','height','longest'] as const).map(axis =>
      <Field key={axis} label={axis} value={(axis === 'longest' ? longest : i[axis])/scale}
        min={0.01/scale} max={5000/scale} set={n => edit(size(i.width,i.height,axis,n*scale,i.locked))}/>)}
    <Field label="Quantity" value={i.quantity} min={1} max={500} integer set={quantity => edit({ quantity })}/>
    <Field label="Rotation °" value={i.rotation} min={-360} max={360} set={rotation => edit({ rotation })}/>
    <label>PNG output<select value={i.dpi} onChange={e => edit({ dpi: Number(e.target.value) })}>
      <option value={0}>Native</option><option value={300}>300 DPI</option><option value={600}>600 DPI</option>
    </select></label>
    {native && <p>Source at size · {Math.round(Math.min(native.width/i.width,native.height/i.height)*25.4)} ppi</p>}
    {!!i.dpi && <p>{pixels(i.width,i.dpi)} × {pixels(i.height,i.dpi)} px. Resampling adds no detail.</p>}
  </>;
}

export function Presets({ preset: p, set, apply }: {
  preset: Preset; set: (p: Preset) => void; apply: (target: 'all' | 'checked' | 'except') => void;
}) {
  return <>
    <label>Preset<select value={p.name} onChange={e => set({ ...stickerPresets.find(v => v.name === e.target.value)! })}>
      {stickerPresets.map(v => <option key={v.name}>{v.name}</option>)}</select></label>
    <label>Border colour<input type="color" value={p.color} onChange={e => set({ ...p,color: e.target.value })}/></label>
    {(['border','offset','bleed','smoothing','spacing','minArea','minWidth','passes'] as const).map((k,n) =>
      <Field key={k} label={['Border mm','Cut adjustment mm','Colour bleed mm','Smoothing mm','Spacing mm','Min island mm²','Min feature mm','Passes'][n]!}
        min={k === 'offset' ? -100 : k === 'passes' ? 1 : 0} max={k === 'minArea' ? 5000 : 100}
        integer={k === 'passes'} value={p[k]} set={v => set({ ...p,[k]: v })}/>)}
    <label>Cut holes<input type="checkbox" checked={p.holes} onChange={() => set({ ...p,holes: !p.holes })}/></label>
    <p>Set these preferences manually in Design Space and the printer dialog.</p>
    {(['material','cut','printer','setting','pressure'] as const).map((k,n) =>
      <label key={k}>{['Stock','Cut mode','Printer profile','Cricut material','Pressure'][n]}
        <input value={p[k]} onChange={e => set({ ...p,[k]: e.target.value })}/></label>)}
    <p>Copy these settings to</p>
    <button onClick={() => apply('checked')}>Checked</button>
    <button onClick={() => apply('except')}>All except checked</button>
    <button onClick={() => apply('all')}>All</button>
  </>;
}

export function Paper({ sheet: s,set }: { sheet: Sheet; set: (s: Sheet) => void }) {
  return <>
    <label>Paper<select value={s.paper} onChange={e => {
      const paper = e.target.value;
      const [width,height] = papers[paper as keyof typeof papers] ?? [s.width,s.height];
      set({ ...s,paper,width: width!,height: height! });
    }}>{[...Object.keys(papers),'Custom'].map(p => <option key={p}>{p}</option>)}</select></label>
    {(['width','height'] as const).map(k => <Field key={k} label={k+' mm'} min={1} value={s[k]}
      set={v => set({ ...s,paper: 'Custom',[k]: v })}/>)}
    <Field label="Margin mm" value={s.margin} set={margin => set({ ...s,margin })}/>
    <label>Allow 90° turns<input type="checkbox" checked={s.rotate} onChange={() => set({ ...s,rotate: !s.rotate })}/></label>
    <h3>Exclusion zones</h3>
    <p>Enter restricted rectangles from the top left. No sensor marks are generated.</p>
    {s.zones.map((z,i) => <fieldset key={i}><legend>Zone {i+1}</legend>
      {(['x','y','width','height'] as const).map(k => <Field key={k} label={k+' mm'} value={z[k]}
        min={k.length > 1 ? 0.01 : 0} set={v => set({ ...s,zones: s.zones.map(a => a === z ? { ...z,[k]: v } : a) })}/>)}
      <button onClick={() => set({ ...s,zones: s.zones.filter(a => a !== z) })}>Remove zone</button>
    </fieldset>)}
    <button onClick={() => set({ ...s,zones: [...s.zones,{ x: 0,y: 0,width: s.width/10,height: s.height/10 }] })}>Add zone</button>
  </>;
}
