import { useState,type PointerEvent } from 'react';
import type { Vec2 } from '@charm-studio/contours';
import type { Item,Job } from './model';
import type { Operation,Paint } from './editing';
import type { Result } from './worker';
import { Usage } from './Planning';
import { Field } from './Settings';

const modes={A:'A · Exact extraction',B:'B · Partial reconstruction',C:'C · High-resolution recreation',
  D:'D · Targeted editing',E:'E · Original design',text:'Replace text or numbers',upscale:'Provider upscale',
  segment:'Refine segmentation',matte:'Refine alpha matte'};
const fonts=['dejavu-sans/DejaVuSans.ttf','nunito/Nunito-wght.ttf','pacifico/Pacifico-Regular.ttf'];
type Detection=NonNullable<Result['detection']>;
export function Editor({item,job,view,run,background,review}:{
  item:Item;job:Job;view:Result;background:string;review:boolean;
  run:(op:Operation,receive:(d:Detection)=>void)=>void;
}) {
  const {width:w,height:h,url}=view.preview!;
  const compare=view.comparison!;
  const [split,setSplit]=useState(0);
  const [overlay,setOverlay]=useState(false);
  const [brush,setBrush]=useState(Math.max(2,Math.ceil(w/20)));
  const [detection,setDetection]=useState<Detection>();
  const [op,set]=useState<Operation>({mode:review?'D':'B',strokes:[],prompt:'',authorisation:'',scale:2,font:fonts[0]!,
    style:{x:w/2,y:h/2,size:Math.max(1,Math.min(w/10,h/5)),angle:0,arc:0,spacing:0,ink:'#171717',paper:'#ffffff',text:'',corners:'0,0 1,0 1,1 0,1'}});
  const {style,mode,strokes}=op;
  const update=(patch:Partial<Operation>)=>set({...op,...patch});
  const format=(patch:Partial<Operation['style']>)=>update({style:{...style,...patch}});
  const point=(e:PointerEvent<SVGSVGElement>):Vec2=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(e.currentTarget.getScreenCTM()!.inverse());
    return [Math.max(0,Math.min(w,p.x)),Math.max(0,Math.min(h,p.y))];
  };
  const paint=['B','D','text'].includes(mode);
  function receive(d:Detection) {
    setDetection(d);
    update({font:d.font,box:d.box,detection:d.record,strokes:[],style:{...style,...d.style}});
  }
  const line=(stroke:Paint,i:number)=><polyline key={i} points={[stroke.points[0],...stroke.points].join(' ')}
    fill="none" stroke="#00bfcf" strokeWidth={2*stroke.radius} strokeLinecap="round" strokeLinejoin="round"/>;
  return <div className="st-editor">
    <div className="st-strip">
      {[[job.references[item.ref]!.url,'Reference'],[compare.source,'Extracted'],[compare.raw,'Raw result'],[compare.final,'Final PNG']].map(([src,label])=>
        <figure key={label}>{src?<img src={src} alt={label}/>:<span>—</span>}<figcaption>{label}</figcaption></figure>)}
    </div>
    <svg className={'st-compare st-'+background} viewBox={`0 0 ${w} ${h}`} aria-label="Paint region"
      style={{cursor:paint?'crosshair':'default'}}
      onPointerDown={e=>{
        if(!paint||!e.isPrimary)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        update({strokes:[...strokes,{radius:brush,points:[point(e)]}]});
      }}
      onPointerMove={e=>{
        if(!strokes.length||!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const last=strokes[strokes.length-1]!;
        update({strokes:[...strokes.slice(0,-1),{...last,points:[...last.points,point(e)]}]});
      }}>
      <defs><clipPath id="before"><rect width={w*split/100} height={h}/></clipPath>
        <clipPath id="after"><rect x={w*split/100} width={w*(100-split)/100} height={h}/></clipPath></defs>
      <image href={compare.source} width={w} height={h} clipPath="url(#before)"/>
      <image href={url} width={w} height={h} clipPath="url(#after)"/>
      {overlay&&compare.overlay&&<image href={compare.overlay} width={w} height={h}/>}
      {paint&&<g opacity=".45">{strokes.map(line)}
        {mode==='text'&&!strokes.length&&op.box&&<rect {...op.box} fill="#00bfcf"/>}</g>}
      {split>0&&split<100&&<path d={`M${w*split/100} 0v${h}`} stroke="#dc7e24" vectorEffect="non-scaling-stroke"/>}
    </svg>
    <div className="st-tools">
      <label>Before / after<input type="range" value={split} onChange={e=>setSplit(+e.target.value)}/></label>
      {compare.overlay&&<label>Inferred in pink<input type="checkbox" checked={overlay} onChange={()=>setOverlay(!overlay)}/></label>}
      <label>Operation<select value={mode} onChange={e=>update({mode:e.target.value as Operation['mode']})}>
        {Object.entries(modes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      {paint&&<>
        <Field label="Brush radius px" min={1} value={brush} set={setBrush}/>
        <button onClick={()=>update({strokes:[],box:undefined})}>Clear mask</button>
      </>}
    </div>
    {paint&&<small>Paint in cyan over the result. Only painted pixels change. Use Text for lettering.</small>}
    <div className="st-tools">
      {['B','C','D','E'].includes(mode)&&<label>Prompt<input placeholder="Restore edge, remove stick…" value={op.prompt} onChange={e=>update({prompt:e.target.value})}/></label>}
      {mode==='E'&&<p>New design uses a blank canvas of the extracted size.</p>}
      {mode==='C'&&<p>Whole object. Confirm rights below. Low confidence creates three versions.</p>}
      {(mode==='upscale'||mode==='C')&&<label>Scale<select value={op.scale} onChange={e=>update({scale:+e.target.value as 2|4})}><option value="2">2×</option><option value="4">4×</option></select></label>}
      {mode==='text'&&<>
        <button onClick={()=>run({...op,mode:'ocr'},receive)}>Detect text</button>
        <Usage usage={detection?.record.usage}/>
        {detection&&<small>{detection.record.provider} read “{detection.text}” · suggested {detection.font}</small>}
        {job.tasks?.map((t,i)=>t.kind==='replace'&&<button key={i} onClick={()=>format({text:t.to})}>{t.from} → {t.to}</button>)}
        <label>Replacement<input value={style.text} onChange={e=>format({text:e.target.value})}/></label>
        <label>Font<select value={op.font} onChange={e=>update({font:e.target.value})}>
          {fonts.map(f=><option key={f} value={f}>{f.split('/')[0]}</option>)}
          {op.file&&<option value="upload">{op.file.name}</option>}</select></label>
        <label>Upload font<input type="file" accept=".ttf,.otf" onChange={e=>{const file=e.target.files?.[0];if(file)update({file,font:'upload'});}}/></label>
        {(['ink','paper'] as const).map(k=><label key={k}>{k}<input type="color" value={style[k]} onChange={e=>format({[k]:e.target.value})}/></label>)}
        {(['x','y','size','spacing','arc'] as const).map(k=><Field key={k} label={k+(k==='arc'?' °':' px')} min={k==='size'?1:k==='arc'?-300:-32768}
          max={k==='arc'?300:32768} value={style[k]} set={v=>format({[k]:v})}/>)}
      </>}
      {(mode==='A'||mode==='text')&&<>
        <Field label="Angle °" min={-360} max={360} value={style.angle} set={angle=>format({angle})}/>
        <label>TL TR BR BL (0–1)<input value={style.corners} onChange={e=>format({corners:e.target.value})}/></label>
      </>}
      <label>Authorisation note<input value={op.authorisation} onChange={e=>update({authorisation:e.target.value})}/></label>
      <button className="st-primary" onClick={()=>run(op,receive)}>{mode==='D'?'Regenerate selection':mode==='text'?'Render lettering':'Create version'}</button>
    </div>
  </div>;
}
