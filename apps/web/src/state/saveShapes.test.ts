/** What is said when shapes are saved: words that would read backwards, and a design changed while the file was made. */
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { cutterBore, debossStamp, difference, mapRegions, rect, stampBacking, totalArea } from '@charm-studio/contours';
import { partNotices } from '../ui/partNotices';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { designFromOutlines, parseProject, serializeProject, commands, createProject, defaultTextSpec, type CookieDesign, type StampNode } from '@charm-studio/document';

const saved = vi.hoisted(() => ({ during: null as (() => void) | null, names: [] as string[] }));
vi.mock('@charm-studio/kernel/browser', () => ({
  KernelClient: class {
    update() {}
    exportStl() { saved.during?.(); return Promise.resolve({ bytes: new Uint8Array(1), objects: 3 }); }
    exportStep() { saved.during?.(); return Promise.resolve(new Uint8Array(1)); }
  },
}));
vi.mock('@charm-studio/io', async (real) => ({ ...(await real<object>()), downloadBytes: (_: Uint8Array, name: string) => { saved.names.push(name); } }));

const { docStore, useApp } = await import('./app');
const { exportStep, exportStl, flipRight, mirrorCutter, setSelection } = await import('./actions');
const { commitDesign, mirrorPieces } = await import('./design');
const { flowIssues } = await import('./flow');
const { useWorkspace } = await import('./workspace');
const { mismatchedCutters, stampsBackwards, WORDS_BACKWARDS } = await import('./backwards');

const square = (r: number) => ({ outer: [[-r, -r], [r, -r], [r, r], [-r, r]] as [number, number][], holes: [] });
/** A stamp with words, or with a picture only. */
const cookie = (words: boolean) => commands.addCookieSet(docStore, { name: 'Mia', artwork: { detail: [square(8)], silhouette: [square(10)], source: null, text: words ? defaultTextSpec('Mia') : null } }).stampId;
const stamp = (id: string) => docStore.project.nodes[id] as StampNode;
const flip = (id: string, mirror: boolean) => commands.setStampSettings(docStore, id, { mirror });
const last = () => useApp.getState().toasts.at(-1)!;

beforeEach(() => {
  docStore.load(createProject());
  useApp.setState({ toasts: [] });
  Object.assign(saved, { during: null, names: [] });
});

it('says it wherever a design is checked, and only of words that read backwards', () => {
  const words = cookie(true), picture = cookie(false), results = new Map([words, picture].map((id) => [id, { id, geomKey: 'g', meshKey: 'm', bounds: null, localBounds: null, volume: 1 }]));
  const said = () => flowIssues(docStore.project, results, [words, picture]).filter((i) => i.message === WORDS_BACKWARDS).map((i) => i.nodeId);
  expect(said()).toEqual([]);
  flip(words, false);
  flip(picture, false);
  expect(said()).toEqual([words]);
  // The button puts it right in one step that can be undone, and leaves the picture alone.
  flipRight([words]);
  expect([stamp(words).settings.mirror, stamp(picture).settings.mirror]).toEqual([true, false]);
  expect(said()).toEqual([]);
  docStore.undo();
  expect(said()).toEqual([words]);
});

it('knows a stamp that is mirrored itself: there the flip has to be off', () => {
  const id = cookie(true), turn = (x: boolean) => commands.setTransform(docStore, id, { ...stamp(id).transform, mirror: [x, false, false] });
  turn(true);
  expect(stampsBackwards(docStore.project)).toEqual([id]);
  flipRight([id]);
  expect(stamp(id).settings.mirror).toBe(false);
  expect(stampsBackwards(docStore.project)).toEqual([]);
  turn(false);
  expect(stampsBackwards(docStore.project)).toEqual([id]);
});

it('looks at the pieces of an edited picture, without those left out, and not at hidden stamps', () => {
  const id = cookie(false);
  flip(id, false);
  const entity = (excluded: boolean) => ({ id: 'e', treatmentId: 't', source: { origin: 'text' as const }, excluded, outer: { id: 'c', segments: square(5).outer.map((start, i) => ({ id: `s${i}`, start })) }, holes: [] });
  const design = (excluded: boolean): CookieDesign => ({ version: 1, treatments: [{ id: 't', mode: 'raised', heightMm: 3, crownMm: 1, draftDeg: 5 }], entities: [entity(excluded)] });
  const withDesign = (excluded: boolean) => ({ ...docStore.project, nodes: { ...docStore.project.nodes, [id]: { ...stamp(id), artwork: { ...stamp(id).artwork, design: design(excluded) } } } });
  expect(stampsBackwards(withDesign(false))).toEqual([id]);
  expect(stampsBackwards(withDesign(true))).toEqual([]);
  expect(stampsBackwards({ ...withDesign(false), nodes: { [id]: { ...withDesign(false).nodes[id]!, visible: false } } })).toEqual([]);
});

it.each([['STL', exportStl], ['STEP', exportStep]] as const)('never saves a %s file with words that read backwards without saying so', async (_, save) => {
  const words = cookie(true), picture = cookie(false);
  await save(false);
  expect(last().text).not.toContain('backwards');
  flip(words, false);
  await save(false);
  expect(last()).toMatchObject({ kind: 'warning', text: expect.stringContaining('backwards') });
  expect(stamp(words).settings.mirror).toBe(false);
  // Only of what is in the file.
  setSelection([picture]);
  await save(true);
  expect(last().text).not.toContain('backwards');
  useApp.getState().toasts.find((t) => t.action)!.action!.run();
  expect(stamp(words).settings.mirror).toBe(true);
});

it.each([['STL', exportStl], ['STEP', exportStep]] as const)('says that a change made while the %s file was made is not in it', async (_, save) => {
  const id = cookie(false);
  await save(false);
  expect(last()).toMatchObject({ kind: 'success', text: expect.not.stringContaining('changed') });
  saved.during = () => { saved.during = null; commands.setStampSettings(docStore, id, { backingMm: 6 }); };
  await save(false);
  expect(last()).toMatchObject({ kind: 'warning', text: expect.stringContaining('changed the design') });
  expect(saved.names).toHaveLength(2);
});

it('keeps the cutter warning after fixing the F until its cutter also turns',()=>{
  const letter = {outer:[[0,0],[3,0],[3,7],[9,7],[9,10],[3,10],[3,14],[12,14],[12,17],[0,17]] as [number,number][],holes:[]};
  const {stampId:id,cutterId}=commands.addCookieSet(docStore,{name:'F',hole:false,artwork:{detail:[letter],silhouette:[letter],text:defaultTextSpec('F'),source:null}});
  commands.setTransform(docStore,id,{mirror:[true,false,false]});
  flipRight([id]);
  const issues=()=>flowIssues(docStore.project,new Map([[id,{id,geomKey:'g',meshKey:'m',bounds:null,localBounds:null,volume:1}]]),[id]);
  const outside = () => {
    const n = stamp(id), c = docStore.project.nodes[cutterId!]!;
    if (c.kind !== 'cutter') throw Error();
    const backing = stampBacking(n.artwork.detail, n.artwork.silhouette, { ...n.settings, recess: null });
    const bore = cutterBore(backing, c.settings).inner;
    const reflected = mapRegions(backing, ([x,y]) => [-x,y], true);
    return totalArea(difference(reflected, c.transform.mirror[0] ? mapRegions(bore, ([x,y]) => [-x,y], true) : bore));
  };
  expect(outside()).toBeGreaterThan(0);
  expect(issues()[0]?.message).toMatch(/cutter/);
  mirrorCutter(cutterId!);
  expect(outside()).toBe(0);
  expect(issues()).toEqual([]);
  expect(docStore.project.nodes[cutterId!]!.transform.mirror).toEqual([true,false,false]);
  docStore.undo();
  expect(issues()).toHaveLength(1);
});

it('remembers an F mirrored in the picture editor across save and reopen',async()=>{
  const id=cookie(false);
  const design=designFromOutlines([rect(0,0,3,17),rect(15,0,18,17)],{heightMm:3,crownMm:1,draftDeg:5,origin:'text'});
  const first=design.entities[0]!;
  if (first.kind === 'stroke') throw Error();
  first.outer.segments=[[0,0],[3,0],[3,7],[9,7],[9,10],[3,10],[3,14],[12,14],[12,17],[0,17]].map(([x,y],i)=>({id:'line'+i,start:[x!,y!]}));
  first.name='First F';
  expect(commitDesign(id,design,'Letters').ok).toBe(true);
  const old = JSON.parse(serializeProject(docStore.project));
  old.schemaVersion = old.project.schemaVersion = 35;
  const migrated = parseProject(JSON.stringify(old));
  expect(migrated.nodes[id]).toEqual(stamp(id));
  mirrorPieces(design,[first.id],'horizontal');
  expect(commitDesign(id,design,'Mirror').ok).toBe(true);
  const text=serializeProject(docStore.project);
  docStore.load(parseProject(text));
  expect(stampsBackwards(docStore.project)).toEqual([id]);
  expect(flowIssues(docStore.project, new Map([[id, {id,geomKey:'g',meshKey:'m',bounds:null,localBounds:null,volume:1}]]), [id])[0]?.message).toContain('First F');
  expect(migrated.schemaVersion).toBe(36);
  expect(JSON.parse(text).schemaVersion).toBe(36);
  flipRight([id]);
  expect(stamp(id).settings.mirror).toBe(true);
  const other = commands.addCookieSet(docStore, { name: 'Second', artwork: { detail: [square(8)], silhouette: [square(10)], source: null, text: defaultTextSpec('Second') } }).stampId;
  flip(other, false);
  await exportStl(false);
  expect(last().text).toContain('First F');
  expect(last().text).toContain(stamp(other).name);
  flipRight([other]);
  design.entities[1]!.excluded=true;
  expect(commitDesign(id,design,'Hide').ok).toBe(true);
  flip(id,false);
  expect(stampsBackwards(docStore.project)).toEqual([]);
});

it('gives only the lost dot and its neighbor the same depth',async()=>{
  const id=cookie(false);
  const design=designFromOutlines([rect(-5,-5,5,5),rect(5.05,0,5.23,0.18),rect(9,0,12,2)],{heightMm:3,crownMm:1,draftDeg:5,detailHeights:[3,2,1]});
  expect(commitDesign(id,design,'Depths').ok).toBe(true);
  const n=stamp(id);
  const r=debossStamp(n.artwork.detail,n.artwork.silhouette,{...n.settings,recess:null,detailHeights:n.artwork.detailHeights});
  const notice=partNotices(r).find(i=>i.fix==='same-depth')!;
  expect(notice).toBeDefined();
  const {applyFix}=await import('../ui/CookieInspector');
  applyFix('same-depth',n,notice.pieces);
  expect(stamp(id).artwork.detailHeights).toEqual([3,3,1]);
});

it('warns below the standard edge and keeps the chosen size',async()=>{
  const id=cookie(false), cutter=Object.values(docStore.project.nodes).find(n=>n.kind==='cutter' && n.stampId===id)!;
  commands.setCutterSettings(docStore,cutter.id,{cuttingEdgeMm:0.2});
  const n=docStore.project.nodes[cutter.id]!;
  if(n.kind!=='cutter') throw Error();
  expect(n.settings.cuttingEdgeMm).toBe(0.2);
  const {CutterSection}=await import('../ui/CookieInspector');
  const render=()=>renderToStaticMarkup(createElement(CutterSection,{n:docStore.project.nodes[cutter.id] as typeof n,result:undefined,locked:false,rest:true}));
  expect(render()).toContain('thinner than the 0.50 mm standard');
  // A page drawn without a browser reads the first state.
  const first=useWorkspace.getInitialState(), {units}=first;
  first.units='in';
  expect(render()).toContain('thinner than the 0.020 in standard');
  first.units=units;
  commands.setCutterSettings(docStore,cutter.id,{cuttingEdgeMm:0.5});
  expect(render()).not.toContain('thinner than');
});

it('says once that 14 small pieces are left out, and one button raises each to its own neighbor',async()=>{
  const id=cookie(false);
  // A deep block at the left and a less deep one at the right, each with seven small pieces close beside it, and one piece alone.
  const dots=(x:number)=>Array.from({length:7},(_,k)=>rect(x,-6+2*k,x+0.18,-5.82+2*k));
  const design=designFromOutlines([rect(-20,-7,-10,7),rect(10,-7,20,7),...dots(-9.95),...dots(9.77),rect(0,0,2,2)],{heightMm:3,crownMm:1,draftDeg:5,detailHeights:[3,2,...Array<number>(14).fill(1),0.8]});
  expect(commitDesign(id,design,'Depths').ok).toBe(true);
  const n=stamp(id), made=()=>{ const s=stamp(id); return debossStamp(s.artwork.detail,s.artwork.silhouette,{...s.settings,recess:null,detailHeights:s.artwork.detailHeights}); };
  const r=made();
  expect(r.issues.filter(i=>i.code==='detail-lost')).toHaveLength(14);
  const notices=partNotices(r).filter(i=>i.fix==='same-depth');
  expect(notices).toHaveLength(1);
  const said=flowIssues(docStore.project,new Map([[id,{id,geomKey:'g',meshKey:'m',bounds:null,localBounds:null,volume:1,issues:r.issues}]]),[id]).filter(i=>/left out/.test(i.message));
  expect(said.map(i=>i.message)).toEqual([expect.stringMatching(/^14 small pieces/)]);
  const {applyFix}=await import('../ui/CookieInspector');
  applyFix('same-depth',n,notices[0]!.pieces);
  expect(stamp(id).artwork.detailHeights).toEqual([3,2,...Array<number>(7).fill(3),...Array<number>(7).fill(2),0.8]);
  expect(made().issues.filter(i=>i.code==='detail-lost')).toEqual([]);
  docStore.undo();
  expect(stamp(id)).toEqual(n);
  // One locked piece does not hold up the others.
  const locked=structuredClone(design); locked.entities[2]!.locked=true;
  commitDesign(id,locked,'Lock');
  applyFix('same-depth',stamp(id),notices[0]!.pieces);
  expect(stamp(id).artwork.detailHeights!.slice(9,16)).toEqual(Array(7).fill(2));
  expect(stamp(id).artwork.detailHeights![2]).toBe(1);
});

it('says nothing of a cutter that a mirrored heart or circle still fits',()=>{
  const ring=(f:(a:number)=>[number,number])=>[{outer:Array.from({length:120},(_,k)=>f(k*Math.PI/60)),holes:[]}];
  const shapes={
    heart:ring(a=>[30-1.6*16*Math.sin(a)**3,1.6*(13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a))]),
    circle:ring(a=>[25*Math.cos(a),25*Math.sin(a)]),
    F:[{outer:[[0,0],[3,0],[3,7],[9,7],[9,10],[3,10],[3,14],[12,14],[12,17],[0,17]].map(([x,y])=>[3*x!,3*y!] as [number,number]),holes:[]}],
  };
  const mismatch=(shape:keyof typeof shapes)=>{
    docStore.load(createProject());
    // The picture on it is no mirror image of itself: only the outline counts.
    const {stampId:id}=commands.addCookieSet(docStore,{name:shape,hole:false,artwork:{detail:shapes[shape].map(g=>({outer:g.outer.map(([x,y])=>[x/2+5,y/2+2] as [number,number]),holes:[]})),silhouette:shapes[shape],source:null}});
    expect(mismatchedCutters(docStore.project,id)).toEqual([]);
    commands.setTransform(docStore,id,{mirror:[true,false,false]});
    return mismatchedCutters(docStore.project,id).length;
  };
  expect([mismatch('heart'),mismatch('circle'),mismatch('F')]).toEqual([0,0,1]);
});
