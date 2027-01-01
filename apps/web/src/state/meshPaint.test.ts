import { expect, test } from 'vitest';
import { readModel } from '@charm-studio/io';
import { bambuCatalog } from '@charm-studio/catalog/bambu';
import { groupPaint, matcher } from './meshPaint';
import { readShapes } from './readShapes';
import { coloursOf } from './modelColours';

const obj = (text: string, mtl = '') => readModel('shape.obj',new TextEncoder().encode(text),mtl);
const vertices = 'v 0 0 0\nv 1 0 0\nv 0 1 0\n';
const missing = () => { throw Error('Missing picture'); };

test('shared OBJ vertices keep separate MTL diffuse materials', async () => {
  const model = obj(vertices+'usemtl red\nf 1 2 3\nusemtl blue\nf 1 3 2','newmtl red\nKd 1 0 0\nnewmtl blue\nKd 0 0 1');
  expect(await coloursOf(model,missing,true)).toEqual(Uint8Array.of(255,0,0,0,0,255));
});

test('interpolates vertex colors in linear light', async () => {
  const model = obj('v 0 0 0 1 0 0\nv 1 0 0 0 1 0\nv 0 1 0 0 0 1\nf 1 2 3');
  expect(await coloursOf(model,missing,true)).toEqual(Uint8Array.of(156,156,156));
});

test('samples the middle pixel even when all corners are black', async () => {
  const model = obj(vertices+'f 1 2 3');
  model.coloured = true;
  model.uv = Float32Array.of(0,0,.9,0,.9,0);
  model.pictures = [{bytes:Uint8Array.of(1),mime:'image/png'}];
  model.materials[0]!.picture = 0;
  const image = {width:3,height:1,data:Uint8ClampedArray.of(0,0,0,255,0,255,0,255,0,0,0,255)} as ImageData;
  expect(await coloursOf(model,missing,true,async () => image)).toEqual(Uint8Array.of(0,255,0));
});

test('groups similar shades across parts and limits the file palette', () => {
  const mesh = obj(vertices+'f 1 2 3');
  const shape = (...rgb: number[]) => ({ ...mesh, name:'part', rgb:Uint8Array.from(rgb) });
  expect(groupPaint([shape(255,0,0),shape(254,1,0),shape(0,0,255)]).of).toEqual(Uint8Array.of(0,0,1));
  const many = Array.from({length:125},(_,i) => shape(i%5*63,Math.floor(i/5)%5*63,Math.floor(i/25)*63));
  const palette = groupPaint(many);
  expect(palette.colours).toHaveLength(16);
  expect(Math.max(...palette.of)).toBe(15);
});

test('prefers a close owned spool and falls back to the catalog for a distant one', () => {
  const match = matcher(bambuCatalog.filaments,[{productId:'GFA00',colour:'Red',rolls:1}]);
  expect(match('#C22E1F')).toMatchObject({productId:'GFA00',colourName:'Red'});
  expect(match('#ffffff').hex.toUpperCase()).toBe('#FFFFFF');
});

test('PLA comes first: from my filaments, then from any brand; another material only where no PLA is near', () => {
  const spool = (id: string, type: string, hex: string) => ({ ...bambuCatalog.filaments.find((f) => f.id === 'GFA00')!, id, name: id, type, colours: [{ name: 'One', code: '', hex: [hex], kind: 'single' }] }) as never;
  const own = (...ids: string[]) => ids.map((productId) => ({ productId, colour: 'One', rolls: 1 }));
  const shop = [spool('petg', 'PETG', '#3060a0'), spool('pla', 'PLA', '#3262a4'), spool('pla2', 'PLA', '#3364a6'), spool('pc', 'PC', '#808080'), spool('red', 'PLA', '#c02020')];
  expect(matcher(shop, [])('#3060a0').productId).toBe('pla');
  expect(matcher(shop, own('pla2', 'petg'))('#3060a0').productId).toBe('pla2');
  expect(matcher(shop, own('petg'))('#3060a0').productId).toBe('pla');
  expect(matcher(shop, own('red'))('#808080').productId).toBe('pc');
  // Nothing is near: still PLA.
  expect(matcher([shop[3]!, shop[4]!], [])('#00ff00').productId).toBe('red');
});

test('four million faces fit the color sampler and palette', async () => {
  const model = obj(vertices+'usemtl red\nf 1 2 3','newmtl red\nKd 1 0 0');
  const count = 4_000_000;
  model.indices = new Uint32Array(3*count);
  model.material = new Uint16Array(count).fill(1);
  for (let i = 0; i < model.indices.length; i++) model.indices[i] = i%3;
  const rgb = await coloursOf(model,missing,true);
  const result = groupPaint([{...model,name:'large',rgb:rgb!}]);
  expect(result.colours[0]!.rgb).toEqual([255,0,0]);
  expect(result.of.length).toBe(count);
});

test('OBJ picture supplied with MTL uses separate UV indices and a bottom-left origin', async () => {
  const model = readModel('a.obj', new TextEncoder().encode(vertices+'vt 0 .75\nvt 1 .75\nusemtl pic\nf 1/1 2/2 3/1'),
    'newmtl pic\nmap_Kd folder/a.png', new Map([['a.png',{mime:'image/png',bytes:Uint8Array.of(1)}]]));
  const image = {width:1,height:2,data:Uint8ClampedArray.of(255,0,0,255,0,255,0,255)} as ImageData;
  expect(await coloursOf(model,missing,true,async () => image)).toEqual(Uint8Array.of(255,0,0));
});

test('only the part using a picture remembers it', async () => {
  const bytes = new TextEncoder().encode(vertices + 'vt 0 0\nvt 1 0\nvt 0 1\no A\nusemtl pic\nf 1/1 2/2 3/3\no B\nusemtl plain\nf 1/1 3/3 2/2');
  const material = new File(['newmtl pic\nmap_Kd a.png\nnewmtl plain\nKd 1 0 0'], 'a.mtl');
  const { shapes } = await readShapes('a.obj', bytes, [material, new File([Uint8Array.of(1)], 'a.png', { type: 'image/png' })]);
  expect(shapes.map((s) => !!s.hadPicture)).toEqual([true, false]);
});

test('an unused point between colored corners leaves both faces and their picture coordinates intact', () => {
  const source = 'v 0 0 0 1 0 0\nv 1 0 0 0 1 0\nv 0 1 0 0 0 1\nvt 0 0\nvt 1 1\nusemtl pic\n';
  const read = (v: string, b: number) => readModel('a.obj', new TextEncoder().encode(v +
    `f 1/1 ${b}/2 ${b+1}/1\nf 1/2 ${b+1}/2 ${b}/1`), 'newmtl pic\nmap_Kd a.png',
    new Map([['a.png', { mime: 'image/png', bytes: Uint8Array.of(1) }]]));
  expect(read(source.replace('v 1', 'v 0 80 0 1 1 1\nv 1'), 3)).toEqual({ ...read(source, 2), trimmed: true });
});
