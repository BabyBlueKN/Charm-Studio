import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { difference, intersection, rect, regionArea, union, type Region } from '@charm-studio/contours';
import { commands, createProject, defaultCutterSettings, DocumentStore, type CutterNode, type StampNode } from '@charm-studio/document';
import { buildStampNode, buildCutterNode, cookiePreviewRegions } from '../src/occt/stampNodes';

const f = union([rect(0,0,3,17)], [rect(2,14,12,17),rect(2,7,9,10)]);
const settings = defaultCutterSettings();
function set(detail: Region[], silhouette = detail, hole = false) {
  const store = new DocumentStore(createProject());
  const ids = commands.addCookieSet(store, { name: 'Test', hole, artwork: { detail, silhouette, source: null } });
  const { nodes } = store.project;
  const stamp = nodes[ids.stampId] as StampNode;
  const cutter = Object.values(nodes).find((n): n is CutterNode => n.kind === 'cutter')!;
  return { stamp, build: () => buildCutterNode(cutter, nodes) };
}

it('transfers the finished F once even with Flip picture off', () => {
  const {stamp} = set(f);
  const preview = cookiePreviewRegions({...stamp,settings:{...stamp.settings,mirror:false}},settings);
  expect(intersection(preview.top,[rect(-3,0,0,17)]).map(regionArea)).toEqual([]);
});

it('keeps all face points of six good sets', () => {
  const cases = [f,[rect(-20,-20,20,20)], [rect(-15,-8,15,8)],difference([rect(-20,-20,20,20)],[rect(-10,-10,10,10)]),[rect(-9,-5,-1,5),rect(1,-5,9,5)],union([rect(-5,-15,5,15)],[rect(-15,-5,15,5)])];
  const stamps = cases.map(rs=>set(rs));
  const hashes = stamps.map(({stamp,build})=>{
    const faces = [buildStampNode(stamp,true).faces,build().faces];
    for(const part of faces) expect(part?.length).toBeGreaterThan(0);
    return createHash('sha256').update(JSON.stringify(faces)).digest('hex');
  });
  // Full ordered stamp and cutter faces at 4e051e280.
  expect(hashes).toEqual([
  "08f9f2cb7f0c4b273959a82afeaf3106e654134d8f27c39e9ffc1093f2914fe6",
  "a4d2b0f455a255c6c014dbb54fd9754d0ffe83bb1404f0ddc2f5d9d9eab85856",
  "a7a2113768d823eb239ff7ba0d51ba05b319b8f36da269157a72876aa101a269",
  "4c442a00615cbd456e196f9d5e482d9fde1a7acde8b7cbb13f472d5475b2914a",
  "2bf1031f222288af81c7e9503f7747dff5268e11be3020a65a79fbc5274ecbf3",
  "bfd8a787cfdc36622f9da7a01656bc78576b5ab0c729c13849ea53ab8f37b8ba"
]);
});

function stepped() {
  const bar = union([rect(-10,-5,-5,5),rect(5,-5,10,5)], [rect(-6,-0.06,6,0.06)]);
  const {stamp}=set([...bar,rect(-4,0.07,4,5),rect(-4,-5,4,-0.07)]);
  return {...stamp,artwork:{...stamp.artwork,detailHeights:[2,3,3]}};
}

it('leaves the missing bridge out of the preview',()=>{
  const patch = [rect(-2,-0.04,2,0.04)];
  expect(intersection(cookiePreviewRegions(stepped(),settings).top,patch).map(regionArea)).toEqual([0.32]);
});

// Two chambers open to the top.
function chambers(width: number) {
  const bay = (x:number,size:number,w:number)=>[rect(x-size/2,5-size,x+size/2,5),rect(x-w/2,4,x+w/2,35)];
  const outline=difference([rect(-40,-25,40,30)],union(bay(-20,10,6.6),bay(20,24,width)));
  return set(outline);
}
it('keeps a large backing warning beside a small cutter note',()=>{
  const {build,stamp}=chambers(5);
  const issues=build().issues.filter(i=>i.code==='cutter-space-closed');
  expect(issues.map(i=>i.severity)).toEqual(['warning','info']);
  expect(issues[0]!.at![0]![0] * issues[1]!.at![0]![0]).toBeLessThan(0);
  expect(cookiePreviewRegions(stamp,settings,true).lost!.length).toBeGreaterThanOrEqual(2);
});
it('reports pressed dough beside a small closure',()=>{
  const issues=chambers(7.5).build().issues;
  expect(issues.some(i=>i.code==='cutter-space-closed')).toBe(true);
  const places = issues.filter(i=>i.code.startsWith('cutter-space-')).flatMap(i=>i.at ?? []);
  expect(places.some(([x])=>x<0) && places.some(([x])=>x>0)).toBe(true);
  expect(issues.some(i=>i.code==='cutter-space-pressed' && i.severity==='warning')).toBe(true);
});
it('counts the pocket sealed by the handle support',()=>{
  const outline=difference([rect(-30,-30,30,30)],[rect(-10,-20,10,31)]);
  const {stamp,build}=set([rect(-24,4,-16,12),rect(16,4,24,12)],outline,true);
  expect(build().issues.some(i=>i.code==='cutter-space-closed' && i.severity==='warning')).toBe(true);
  expect(intersection(cookiePreviewRegions(stamp,settings).lost!,[rect(-6,-16,6,-2)]).map(regionArea)[0]).toBeCloseTo(168,2);
});
it('warns when a thin bridge breaks',()=>{
  expect(buildStampNode(stepped(),true).issues.map(i=>i.code)).toContain('detail-split');
});

it('warns when trimming opens a ring',()=>{
  const ring=difference([rect(-6,-6,6,6)],[rect(-4,-4,4,5.96)]);
  const {stamp}=set([...ring,rect(-3,6.01,3,9)]);
  const node={...stamp,artwork:{...stamp.artwork,detailHeights:[2,3]}};
  expect(buildStampNode(node,true).issues.map(i=>i.code)).toContain('detail-opening');
});
