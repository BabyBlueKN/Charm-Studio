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
