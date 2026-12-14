import { expect, test } from 'vitest';
import { createProject, DocumentStore, parseProject, serializeProject, type ReliefArtwork } from '@charm-studio/document';
import { commitRelief } from './artworkTree';
import { prepareTrace } from './prepareTrace';

function trace(): ReliefArtwork {
  return {
    version:1,
    treatments:[{id:'p',mode:'raised',heightMm:4,draftDeg:5,crownMm:0.5}],
    entities:[{id:'outline',source:{origin:'trace'},treatmentId:'p',holes:[],
      outer:{id:'ring',segments:[[0,0],[50,0],[50,30],[0,30]].map(([x,y],i)=>({id:'s'+i,start:[x!,y!]}))}}],
  };
}

test('reviewed non-default size survives reload and undo without rescaling the master',()=>{
  const initial = trace();
  const next = prepareTrace(initial,81,true).artwork;
  expect(initial).toEqual(trace());
  expect(next.sizing).toEqual({basis:'stamp',longestMm:81,explicit:true});
  expect(next.treatments).toEqual(initial.treatments);
  const store = new DocumentStore(createProject());
  const base = () => ({projectId:store.project.id,revision:store.revision});
  expect(commitRelief(store,base(),initial).issues).toEqual([]);
  const capture = base();
  expect(commitRelief(store,capture,next).issues).toEqual([]);
  expect(parseProject(serializeProject(store.project)).relief).toEqual(next);
  store.undo();
  expect(store.project.relief).toEqual(initial);
  expect(commitRelief(store,capture,next).issues[0]?.code).toBe('stale');
  store.redo();
  expect(store.project.relief).toEqual(next);
});

test('sizing rejects locked or manually treated traces and invalid targets',()=>{
  const a = trace();
  const e = a.entities[0]!;
  e.locked = true;
  expect(()=>prepareTrace(a,73)).toThrow(/locked/);
  e.locked = false;
  e.outer.segments[0]!.treatmentId='p';
  expect(()=>prepareTrace(a,73)).toThrow(/manually/);
  expect(()=>prepareTrace(a,NaN)).toThrow(/size/);
});

test('a neck too narrow for the rim keeps the larger fill opening instead of refusing the proposal',()=>{
  // Two lobes (6 × 6 and 4 × 4 mm) joined by a 0.8 mm neck: a 0.5 mm rim leaves two openings.
  const lobes: [number,number][] = [[0,0],[6,0],[6,2.6],[8,2.6],[8,1],[12,1],[12,5],[8,5],[8,3.4],[6,3.4],[6,6],[0,6]];
  const a: ReliefArtwork = {
    version:1,
    treatments:[{id:'t',mode:'hollow',heightMm:2,draftDeg:5,crownMm:0.5,transfer:{floorMm:0,fillThicknessMm:2,colour:'#7a4725'}}],
    entities:[{id:'hoof',source:{origin:'trace',colour:'#7a4725'},treatmentId:'t',holes:[],
      outer:{id:'o',segments:lobes.map(([x,y],i)=>({id:'s'+i,start:[x,y]}))}}],
  };
  const {artwork,changes} = prepareTrace(a);
  const ring = artwork.entities[0]!.outer.segments.map(s=>s.start);
  const xs = ring.map(p=>p[0]);
  expect(Math.max(...xs)).toBeLessThan(7); // the smaller lobe beyond the neck is trimmed
  expect(Math.min(...xs)).toBeCloseTo(0,3);
  expect(changes).toHaveLength(1);
  expect(changes[0]!.after).toBeLessThan(changes[0]!.before);
  expect(changes[0]!.after).toBeGreaterThan(35);
});
