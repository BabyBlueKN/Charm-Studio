import { papers, stickerPresets } from '@charm-studio/defaults';
import { size, type Job } from './model';

export type Task =
  | { kind:'extract'; count:number }
  | { kind:'replace'; from:string; to:string }
  | { kind:'size'; target:string; axis:'width'|'height'; mm:number }
  | { kind:'border'; mm:number; color:string }
  | { kind:'preset'; name:string }
  | { kind:'arrange'; paper:string; goal:'fewest' };

export interface Interpreter { propose(instruction:string): Promise<Task[]> }

const counts = ['zero','one','two','three','four','five','six','seven','eight','nine','ten'];
const measure = /(?:^|\s)(\d+(?:\.\d+)?)\s*(inches|inch|in\b|"|mm\b|cm\b)(?:\s+(tall|high|wide))?/i;

export function parseInstructions(input:string) {
  const tasks:Task[] = [], unknown:string[] = [];
  for (const part of input.normalize().split(/(?:[.!;](?!\d)|,(?!\s*which\b)|\band\b|\bthen\b)\s*/i)) {
    const s = part.trim();
    if (!s) continue;
    const extract = /^extract (?:all )?(\w+) (?:cake )?(?:items|decorations)$/i.exec(s);
    const replacement = /^(?:change|replace) (?:the (?:name|number) )?(?:from )?(.+?) (?:to|with) (.+)$/i.exec(s);
    const m = measure.exec(s);
    const preset = stickerPresets.find(p => s.toLowerCase().includes(p.name.toLowerCase()));
    const paper = Object.keys(papers).find(p => s.toLowerCase().includes(p.toLowerCase()));
    if (extract) {
      const count = Number(extract[1]) || counts.indexOf(extract[1]!.toLowerCase());
      if (Number.isSafeInteger(count) && count>0) tasks.push({kind:'extract',count});
      else unknown.push(s);
    } else if (replacement && !/\bborder\b/i.test(s)) {
      tasks.push({kind:'replace',from:replacement[1]!,to:replacement[2]!});
    } else if (m && +m[1]!>0 && /^(make|set|except|add|apply)\b/i.test(s)) {
      const unit = m[2]!.toLowerCase();
      const mm = Number((+m[1]!*(unit==='mm'?1:unit==='cm'?10:25.4)).toFixed(6));
      if (/\bborder\b/i.test(s)) {
        const color = /(?:white|black|#[a-f\d]{6})\s+border/i.exec(s)?.[0].split(/\s/)[0]?.toLowerCase();
        if (color && mm>0 && mm<=100) tasks.push({kind:'border',mm,color:color==='white'?'#ffffff':color==='black'?'#000000':color});
        else unknown.push(s);
      } else {
        const name = s.slice(0,m.index).replace(/^(make|set|except)\s+/i,'').replace(/^the /i,'')
          .replace(/,?\s*(which should be|should be|to)$/i,'').trim().toLowerCase();
        const target = /^all\b/.test(name)?'all':/^remaining\b/.test(name)?'remaining':name;
        if (target && mm>0 && mm<=5000) tasks.push({kind:'size',target,mm,axis:m[3]?.toLowerCase()==='wide'?'width':'height'});
        else unknown.push(s);
      }
    } else if (preset && /apply|use/i.test(s)) tasks.push({kind:'preset',name:preset.name});
    else if (paper && /arrange|few|pack/i.test(s)) tasks.push({kind:'arrange',paper,goal:'fewest'});
    else unknown.push(s);
  }
  return {tasks,unknown};
}

export function applyTasks(job:Job,tasks:Task[]):Job {
  tasks=tasks.map(t=>t.kind==='size'?{...t,target:t.target.trim().toLowerCase()}:t);
  let sheet = job.sheet;
  const names = new Set(tasks.flatMap(t=>t.kind==='size' && !['all','remaining'].includes(t.target)?[t.target.toLowerCase()]:[]));
  for (const name of names) {
    if (job.items.filter(i=>i.name.toLowerCase()===name).length!==1) throw Error('Name exactly one decoration “'+name+'” first.');
  }
  for (const task of tasks) {
    if (task.kind==='arrange') {
      const [width,height] = papers[task.paper as keyof typeof papers]!;
      sheet = {...sheet,paper:task.paper,width:width!,height:height!};
    }
  }
  const items = job.items.map(item=>{
    let i = item;
    for (const task of tasks) {
      if (task.kind==='size' && (task.target==='all' || task.target.toLowerCase()===i.name.toLowerCase()
        || task.target==='remaining' && !names.has(i.name.toLowerCase()))) {
        i = {...i,...size(i.width,i.height,task.axis,task.mm,i.locked)};
      }
      if (task.kind==='preset') i = {...i,preset:{...stickerPresets.find(p=>p.name===task.name)!}};
      if (task.kind==='border') i = {...i,preset:{...i.preset,border:task.mm,color:task.color}};
    }
    return i===item?i:{...i,approved:false,revision:i.revision+1};
  });
  return {...job,tasks,sheet,items,moves:[]};
}
