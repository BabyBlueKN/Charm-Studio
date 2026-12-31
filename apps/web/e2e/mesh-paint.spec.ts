import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { unzipSync, strFromU8 } from 'fflate';
import { openCard } from './open';

// A 30 mm tetrahedron with two material primitives sharing an edge.
function tetrahedron() {
  const points = [[0,0,0],[.03,0,0],[0,.03,0],[0,0,.03]];
  const data = Buffer.from(new Float32Array([0,2,1,0,1,3,0,3,2,1,2,3].flatMap(i => points[i]!)).buffer);
  const json = JSON.stringify({
    asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
    buffers:[{byteLength:data.length}], bufferViews:[{buffer:0,byteLength:data.length}],
    accessors:[0,72].map(byteOffset => ({bufferView:0,byteOffset,componentType:5126,count:6,type:'VEC3'})),
    materials:[[1,1,1,1],[0,0,0,1]].map(baseColorFactor => ({pbrMetallicRoughness:{baseColorFactor}})),
    meshes:[{primitives:[0,1].map(material => ({attributes:{POSITION:material},material}))}],
  });
  const header = Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
  const words = (...n: number[]) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([words(0x46546c67,2,28+header.length+data.length,header.length,0x4e4f534a),header,words(data.length,0x004e4942),data]);
}

test('change one imported GLB color and save painted triangles', async ({page},info) => {
  await page.addInitScript(() => localStorage.setItem('charm-studio:my-filaments',JSON.stringify(
    ['Black','Jade White','Red'].map(colour => ({productId:'GFA00',colour,rolls:1})))));
  await page.goto('/');
  await page.getByTestId('open-input').setInputFiles({name:'two.glb',mimeType:'model/gltf-binary',buffer:tetrahedron()});
  await page.getByTestId('open-shapes').click();
  await openCard(page, 'Colours in this file');
  const colours = page.getByTestId('mesh-colour');
  await expect(colours).toHaveCount(2);
  await expect(colours.filter({hasText:'Black'})).toBeVisible();
  await colours.filter({hasText:'Jade White'}).click();
  await page.getByRole('button',{name:'Bambu PLA Basic Red',exact:true}).click();
  await expect(colours.filter({hasText:'Red'})).toBeVisible();
  await page.getByTestId('export-menu').click();
  await page.getByTestId('export-bambu').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-3mf').click()]);
  const path = info.outputPath('two.3mf');
  await file.saveAs(path);
  const files = unzipSync(readFileSync(path));
  const xml = Object.entries(files).filter(([k]) => k.endsWith('.model')).map(([,v]) => strFromU8(v)).join('');
  const marks = Array.from(xml.matchAll(/paint_color="([^"]+)"/g),m => m[1]);
  expect(marks.sort()).toEqual(['4','4','8','8']);
  const settings = JSON.parse(strFromU8(files['Metadata/project_settings.config']!));
  expect(settings.filament_colour).toHaveLength(2);
  expect(settings.filament_colour).toContain('#C12E1F');
  await page.keyboard.press('Escape');
  await page.getByTestId('open-input').setInputFiles(path);
  await page.getByTestId('open-shapes').click();
  await openCard(page, 'Colours in this file');
  await expect(colours).toHaveCount(2);
  await expect(colours.filter({hasText:'Red'})).toBeVisible();
  await expect(colours.filter({hasText:'Black'})).toBeVisible();
});

// Isolate import through delivery of the project. Repeated faces are a load fixture,
// not a printable solid. End the worker before its independent Manifold check.
test('four million GLB triangles leave the page responsive during color import', async ({page}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const count = 4_000_000;
    const points = Float32Array.of(0,0,0,1,0,0,0,1,0);
    const indices = new Uint8Array(count*3);
    for (let i = 0; i < indices.length; i++) indices[i] = i%3;
    const bytes = points.byteLength + indices.byteLength;
    const json = JSON.stringify({
      asset:{version:'2.0'}, scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
      buffers:[{byteLength:bytes}], bufferViews:[{buffer:0,byteLength:bytes}],
      accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},
        {bufferView:0,componentType:5121,byteOffset:points.byteLength,count:indices.length,type:'SCALAR'}],
      materials:[{pbrMetallicRoughness:{baseColorFactor:[1,0,0,1]}}],
      meshes:[{primitives:[{attributes:{POSITION:0},indices:1,material:0}]}],
    });
    const header = json.padEnd(Math.ceil(json.length/4)*4);
    const file = new File([Uint32Array.of(0x46546c67,2,28+header.length+bytes,header.length,0x4e4f534a),
      header,Uint32Array.of(bytes,0x004e4942),points,indices],'large.glb');
    const worker = new Worker('/src/state/shape.worker.ts',{type:'module'});
    let ticks = 0;
    const timer = setInterval(() => ticks++,50);
    try {
      return await new Promise<{ticks:number;digits:number}>((resolve,reject) => {
        worker.onerror = e => reject(Error(e.message));
        worker.onmessage = ({data}) => {
          if (data.error) reject(Error(data.error));
          if (data.preview) worker.postMessage({unit:data.preview.unit,fix:false});
          if (data.project) resolve({ticks,digits:data.project.nodes[data.project.rootIds[0]].paint.of.length});
        };
        worker.postMessage({file,companions:[],list:[]});
      });
    } finally { clearInterval(timer); worker.terminate(); }
  });
  expect(result.digits).toBe(4_000_000);
  expect(result.ticks).toBeGreaterThan(5);
});
