import { test, expect, type Page } from '@playwright/test';
import { zipSync, strToU8 } from 'fflate';
import type { Project } from '@charm-studio/document';

const points = [[0,0,0],[1,0,0],[0,1,0],[0,0,1]];
const faces = [[0,2,1],[0,1,3],[0,3,2],[1,2,3]];
function stl(size: number, broken = false) {
  return ['solid test', ...(broken ? [...faces,faces[0]!] : faces).map(face => ['facet normal 0 0 0','outer loop',
    ...face.map(i => 'vertex ' + points[i]!.map(v => v*size).join(' ')), 'endloop','endfacet'].join('\n')), 'endsolid test'].join('\n');
}
const obj = [...points.map(p => 'v ' + p.join(' ')), 'o Tip', ...faces.map(f => 'f ' + f.map(i => i+1).join(' '))].join('\n');
const mesh = '<mesh><vertices>' + points.map(([x,y,z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('') + '</vertices><triangles>' +
  faces.map(([a,b,c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('') + '</triangles></mesh>';
const archive = zipSync({
  '3D/3dmodel.model': strToU8('<model unit="centimeter" xmlns:p="urn:test"><resources><object id="1"><components><component p:path="/3D/Objects/tip.model" objectid="2" transform="1 0 0 0 1 0 0 0 1 1 0 0"/></components></object></resources><build><item objectid="1"/><item objectid="1" transform="1 0 0 0 1 0 0 0 1 3 0 0"/></build></model>'),
  '3D/Objects/tip.model': strToU8('<model unit="centimeter"><resources><object id="2">'+mesh+'</object></resources></model>'),
  'Metadata/project_settings.config': strToU8('{}'),
});
async function bounds(page: Page) {
  return page.evaluate(() => {
    const state = (window as unknown as { __charmStudio: { useApp: { getState(): { project: Project; results: Map<string,{bounds: { min: number[]; max: number[] }}> } } } }).__charmStudio.useApp.getState();
    return state.project.rootIds.map(id => {
      const b = state.results.get(id)?.bounds;
      return b && [state.project.nodes[id]?.kind,...b.min,...b.max].map(v => typeof v === 'number' ? +v.toFixed(3) : v);
    });
  });
}
for (const theme of ['light','dark']) test('open shapes in '+theme, async ({page},info) => {
  await page.addInitScript(t => localStorage.setItem('charm-studio:workspace', JSON.stringify({theme:t})), theme);
  await page.goto('/');
  const input = page.getByTestId('open-input');
  const open = page.getByTestId('open-shapes');
  const pick = (name: string, buffer: Buffer) => input.setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
  await input.waitFor({state:'attached'});
  await page.getByTestId('open').click();
  await page.getByTestId('designs-open-input').setInputFiles({ name:'mm.stl', mimeType:'model/stl', buffer:Buffer.from(stl(30)) });
  await expect(page.getByTestId('shape-height')).toHaveValue('30');
  await open.click();
  await expect.poll(() => bounds(page)).toEqual([['mesh',-15,-15,0,15,15,30]]);
  await pick('inch.stl',Buffer.from(stl(2)));
  // 2 of something: the usual height, as in the 3D Splitter, until the person says what it is.
  await expect(page.getByTestId('shape-height')).toHaveValue('150');
  await expect(page.getByTestId('shape-in-file')).toHaveText('In the file: 2, no unit');
  await page.getByRole('button',{name:'in',exact:true}).click();
  await expect(page.getByTestId('shape-height')).toHaveValue('50.8');
  await open.click();
  await expect.poll(() => bounds(page)).toEqual([['mesh',-25.4,-25.4,0,25.4,25.4,50.8]]);
  await page.evaluate(text => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File([text],'tip.obj'));
    window.dispatchEvent(new DragEvent('drop',{dataTransfer}));
  }, obj);
  await page.getByRole('button',{name:'cm',exact:true}).click();
  await open.click();
  await expect.poll(() => bounds(page)).toEqual([['mesh',-5,-5,0,5,5,10]]);
  await pick('two.3mf',Buffer.from(archive));
  await expect(page.getByText(/colours and print settings/)).toBeVisible();
  await open.click();
  await expect.poll(() => bounds(page)).toEqual([['mesh',-20,-5,0,-10,5,10],['mesh',10,-5,0,20,5,10]]);
  // Opened shapes go into saved files with their own triangles, where they were placed.
  const exported = await page.evaluate(async () => {
    type K = { exportMeshes(p: Project, ids?: string[]): Promise<{ positions: Float32Array; indices: Uint32Array }[]> };
    const c = (window as unknown as { __charmStudio: { kernel: K; useApp: { getState(): { project: Project } } } }).__charmStudio;
    const meshes = await c.kernel.exportMeshes(c.useApp.getState().project);
    return meshes.map((m) => ({ triangles: m.indices.length / 3, minX: +Math.min(...Array.from(m.positions).filter((_, i) => i % 3 === 0)).toFixed(3) }));
  });
  expect(exported).toEqual([{ triangles: 4, minX: -20 }, { triangles: 4, minX: 10 }]);
  await page.screenshot({path: info.outputPath(theme+'.png')});
  await pick('broken.stl',Buffer.from(stl(20,true)));
  await expect(open).toHaveText('Open repaired');
  await open.click();
  await expect.poll(() => bounds(page)).toEqual([['mesh',-10,-10,0,10,10,20]]);
  await pick('open.obj', Buffer.from('v 0 0 0\nv 12 0 0\nv 0 12 0\nf 1 2 3'));
  await expect(page.getByText(/may not print well/)).toBeVisible();
  await open.click();
  // An OBJ has its height along y, as in the 3D Splitter, so this one stands up.
  await expect.poll(() => bounds(page)).toEqual([['mesh',-6,0,0,6,0,12]]);
});
