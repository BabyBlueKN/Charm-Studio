// Run with node --test tools/sticker-check.mjs. Independent of npm and browser codecs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { png,pdf,svg } from '../apps/web/src/stickers/formats.ts';
import { size,pixels,units,readJob,stem,applyPreset } from '../apps/web/src/stickers/model.ts';
import { extract,resize } from '../apps/web/src/stickers/pixels.ts';
import { stickerSheet,stickerPresets } from '../packages/defaults/src/stickers.ts';
import { marchingSquares } from '../packages/contours/src/trace.ts';
import { findPosition,rotate } from '../apps/web/src/stickers/search.ts';

const source = { width: 4,height: 1,data: Uint8Array.of(0,0,0,0, 220,10,5,255, 220,10,5,100, 0,0,0,255) };
const click = { points: [[1,0]],mode: 'add',tolerance: 2 };
const item = { id: 1,ref: 0,name: 'Mỹ Lệ',strokes: [click],width: 25.4,height: 12.7,locked: true,
  quantity: 2,rotation: 0,dpi: 600,preset: stickerPresets[0],approved: true,revision: 2 };
const sheet = { ...stickerSheet,zones: [] };

test('nesting respects margins, reserved clearance and rotation without resizing',() => {
  const stock = { ...sheet,width: 15,height: 25,margin: 2 };
  const zone = { box: { min: [0,0],max: [15,7] },
    regions: [{ outer: [[0,0],[15,0],[15,7],[0,7]],holes: [] }] };
  const outer = [[0,0],[15,0],[15,10],[0,10]];
  assert.equal(findPosition([{ outer }],{ min: [0,0],max: [15,10] },stock,[zone]),undefined);
  const turned = outer.map(rotate(90));
  assert.deepEqual(findPosition([{ outer: turned }],{ min: [-10,0],max: [0,15] },stock,[zone]),{ x: 12,y: 7 });
  assert.equal(findPosition([{ outer: turned }],{ min: [-10,0],max: [0,15] },{ ...stock,height: 23 },[zone]),undefined);
});
test('polygon collision search packs interlocking shapes while rejecting containment and crossings',() => {
  const stock = { ...sheet,width: 14,height: 14,margin: 0 };
  const box = { min: [0,0],max: [10,10] };
  const obstacle = { box,regions: [{ outer: [[0,0],[10,0],[0,10]] }] };
  const p = findPosition([{ outer: [[10,10],[0,10],[10,0]] }],box,stock,[obstacle]);
  assert.ok(p.x+p.y > 0 && p.x < 10 && p.y < 10);
  const full = { ...stock,width: 10,height: 10 };
  assert.equal(findPosition([{ outer: [[0,5],[5,0],[10,5],[5,10]] }],box,full,[obstacle]),undefined);
  assert.equal(findPosition([{ outer: [[0,0],[10,0],[10,10],[0,10]] }],box,full,
    [{ box: { min: [2,2],max: [4,4] },regions: [{ outer: [[2,2],[4,2],[4,4],[2,4]] }] }]),undefined);
});

test('connected alpha, trim, manual erase, source byte preservation',async () => {
  const original = source.data.slice();
  const { raster,x } = await extract(source,[click]);
  assert.equal(x,1);
  assert.equal(raster.width,2);
  assert.deepEqual(raster.data,original.slice(4,12));
  const erase = { points: [[2,0],[4,0],[4,1],[2,1]],mode: 'erase',tolerance: 0 };
  assert.equal((await extract(source,[click,erase])).raster.width,1);
  assert.deepEqual(source.data,original);
  await assert.rejects(extract(source,[click,{ ...click,mode: 'erase' }]),/Empty/);
});
test('partial polygon coverage and premultiplied resampling',async () => {
  const triangle = { ...click,points: [[1,0],[2,0],[1,1]] };
  assert.equal((await extract(source,[triangle])).raster.data[3],128);
  const edge = resize({ width: 2,height: 1,data: Uint8Array.of(255,255,255,0,10,15,20,255) },3,1);
  assert.deepEqual([...edge.data],[0,0,0,0,10,15,20,128,10,15,20,255]);
});
test('six independent extractions and two closed alpha components',async () => {
  const data = new Uint8Array(12*4);
  for (let i = 0; i < 6; i++) data.set([i,0,0,255],8*i);
  for (let i = 0; i < 6; i++) {
    const { raster } = await extract({ width: 12,height: 1,data },[{ ...click,points: [[2*i,0]] }]);
    assert.deepEqual([...raster.data],[i,0,0,255]);
  }
  const rings = marchingSquares([255,0,255],3,1,127.5);
  assert.equal(rings.length,2);
  assert.ok(rings.every(r => r.length === 4));
});
test('locked longest, explicit stretch, mm/cm/in and DPI',() => {
  assert.deepEqual(size(2,4,'longest',6*units.cm,true),{ width: 30,height: 60 });
  assert.deepEqual(size(2,4,'width',6*units.mm,false),{ width: 6,height: 4 });
  assert.equal(pixels(2.5*units.in,300),750);
  assert.equal(pixels(6*units.in,600),3600);
});
test('RGBA PNG has sRGB, pHYs and lossless alpha after inflate',async () => {
  const file = Buffer.from(await png(source,600));
  const chunks = {};
  for (let p = 8; p < file.length;) {
    const length = file.readUInt32BE(p);
    chunks[file.toString('ascii',p+4,p+8)] = file.subarray(p+8,p+8+length);
    p += length+12;
  }
  assert.equal(chunks.IHDR.readUInt32BE(),4);
  assert.equal(chunks.IHDR[9],6);
  assert.equal(chunks.sRGB[0],0);
  assert.equal(chunks.pHYs.readUInt32BE(),23622);
  assert.equal(chunks.pHYs[8],1);
  assert.deepEqual([...inflateSync(chunks.IDAT)],[0,...source.data]);
  assert.equal(Buffer.from(await png(source)).includes('pHYs'),false);
});
test('PDF xref, image matrix, Letter scale, SVG path only',async () => {
  const page = { placements: [{ ...item,x: 7,y: 10,angle: 90,border: [],bleed: [],
    cut: [{ outer: [[7,10],[7,35.4],[-5.7,35.4]],holes: [] }] }] };
  const file = Buffer.from(await pdf(page,sheet,new Map([[1,source]]))).toString('latin1');
  assert.match(file,/MediaBox \[0 0 612 792\]/);
  assert.ok(file.includes('0 25.4 12.7 0 -5.7 10 cm /I1 Do'));
  assert.ok(file.includes('/SMask 4 0 R'));
  const start = Number(file.match(/startxref\n(\d+)/)[1]);
  assert.equal(file.slice(start,start+4),'xref');
  for (const [n,m] of [...file.matchAll(/(\d{10}) 00000 n /g)].entries()) {
    assert.ok(file.slice(Number(m[1])).startsWith((n+1)+' 0 obj'));
  }
  const cut = svg(page,sheet);
  assert.ok(cut.includes('width="215.9mm" height="279.4mm" viewBox="0 0 215.9 279.4"'));
  assert.ok(cut.includes('M7 10 L7 35.4'));
  assert.doesNotMatch(cut,/image/);
});
test('portable job, preset exceptions, safe names and invalid input rejection',async () => {
  const url = 'data:image/png;base64,'+Buffer.from(await png(source)).toString('base64');
  const job = { version: 1,name: 'Cake',customer: 'Customer',next: 3,references: [{ name: 'original.png',url }],
    sheet,items: [item,{ ...item,id: 2 }],moves: [{ page: 0,index: 0,id: 1,x: 7,y: 9 }] };
  const next = applyPreset(job,stickerPresets[6],[2]);
  assert.deepEqual(readJob(JSON.stringify(next)),{...next,version:2});
  assert.equal(next.items[0].preset.name,stickerPresets[0].name);
  assert.equal(next.items[1].preset.name,'Photo Paper Cake Topper');
  assert.equal(stem(item),'1-Mỹ-Lệ-25.40x12.70mm-r2');
  for (const bad of [{ version: 3 },{ items: [{ ...item,width: 0 }] },{ items: [item,item] },
    { references: [{ name: 'remote',url: 'https://example.invalid' }] }]) {
    assert.throws(() => readJob(JSON.stringify({ ...job,...bad })));
  }
});
