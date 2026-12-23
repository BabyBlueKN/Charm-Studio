/**
 * How many lines Chrome draws smoothly (W-65): the file of `layers-check.ts --draw`, drawn with three.js as thin lines and as solid beads, all of it
 * and only what can be seen from outside. Prints the time of a frame, with the picture read back so that the graphics card has finished.
 *
 *   node tools/bambu/layers-draw.mjs lines.bin [--times 1,2,4] [--shot picture.png]
 *   node tools/bambu/layers-draw.mjs lines.bin --picture view.png [--share 0.6] [--by filament] [--colours f1a33c,3b6fd1] [--turn 0.5] [--away 0.8]   only a picture, up to a share of the height
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';

const file = process.argv[2], arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const page = `<!doctype html><style>body{margin:0;background:#eef1f5}</style><script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script><script type="module">
import * as THREE from 'three';
const all = new Float32Array(await (await fetch('/lines')).arrayBuffer()), N = all.length / 8;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(1400, 900); r.setClearColor('#eef1f5'); document.body.append(r.domElement);
const gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
const box = [Infinity, Infinity, -Infinity, -Infinity, 0];
for (let i = 0; i < N; i++) { box[0] = Math.min(box[0], all[8*i]); box[1] = Math.min(box[1], all[8*i+1]); box[2] = Math.max(box[2], all[8*i]); box[3] = Math.max(box[3], all[8*i+1]); box[4] = Math.max(box[4], all[8*i+4]); }
const mid = new THREE.Vector3((box[0]+box[2])/2, (box[1]+box[3])/2, box[4]/2), far = Math.hypot(box[2]-box[0], box[3]-box[1], box[4]) * 1.15;
const camera = new THREE.PerspectiveCamera(45, 1400/900, 1, far*4); camera.up.set(0,0,1);
const colours = 'vec3[15](vec3(.6),vec3(.93,.55,.2),vec3(.98,.8,.35),vec3(.2,.35,.85),vec3(.86,.3,.3),vec3(.5,.35,.7),vec3(.6,.4,.75),vec3(.75,.45,.35),vec3(.35,.55,.85),vec3(.9,.9,.9),vec3(.3,.7,.4),vec3(.15,.5,.3),vec3(.2,.6,.6),vec3(.7,.7,.6),vec3(.9,.5,.5))';
const attributes = 'in vec4 ends; in vec4 rest;', frag = 'precision mediump float; in vec3 c; out vec4 o; void main(){ o = vec4(c,1.); }';
const material = (vertexShader) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float; uniform mat4 projectionMatrix, viewMatrix; in vec3 position; ' + attributes + ' out vec3 c; const vec3 K[15] = ' + colours + '; uniform vec3 own[8]; uniform float by; vec3 of(float v) { return by > .5 ? own[int(v) / 16] : K[int(v) % 16]; }' + vertexShader, fragmentShader: frag, uniforms: { by: { value: 0 }, own: { value: Array.from({ length: 8 }, () => new THREE.Color('#888888')) } }, side: THREE.DoubleSide });
// position.x: 0 start, 1 end; y: across; z: down from the top of the line, in its height.
const bead = 'void main(){ vec2 d = ends.zw - ends.xy; d /= max(length(d), 1e-5); vec2 s = vec2(-d.y, d.x); vec3 p = vec3(mix(ends.xy, ends.zw, position.x) + s * position.y * rest.y * .5, rest.x + position.z * rest.z); vec3 n = normalize(vec3(s * position.y, position.y == 0. ? 1. : .35)); c = of(rest.w) * (.45 + .55 * max(0., dot(n, normalize(vec3(.35,-.5,.8))))); gl_Position = projectionMatrix * viewMatrix * vec4(p,1.); }';
const thin = 'void main(){ c = of(rest.w); gl_Position = projectionMatrix * viewMatrix * vec4(mix(ends.xy, ends.zw, position.x), rest.x, 1.); }';
const shapes = { lines: [[0,0,0, 1,0,0], null], beads: [[0,-1,-.5, 1,-1,-.5, 0,0,0, 1,0,0, 0,1,-.5, 1,1,-.5], [0,1,2, 2,1,3, 2,3,4, 4,3,5]] };
function make(how, data) {
  const g = new THREE.InstancedBufferGeometry(), [p, index] = shapes[how], b = new THREE.InstancedInterleavedBuffer(data, 8);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (index) g.setIndex(index);
  g.setAttribute('ends', new THREE.InterleavedBufferAttribute(b, 4, 0)); g.setAttribute('rest', new THREE.InterleavedBufferAttribute(b, 4, 4)); g.instanceCount = data.length / 8;
  const m = how === 'lines' ? new THREE.LineSegments(g, material(thin)) : new THREE.Mesh(g, material(bead)); m.frustumCulled = false; return m;
}
const seen = new Set([1, 3, 4, 5, 10, 11, 12, 13, 14]), outside = (() => { let n = 0; for (let i = 0; i < N; i++) if (seen.has(all[8*i+7] % 16)) n++; const o = new Float32Array(8*n); n = 0; for (let i = 0; i < N; i++) if (seen.has(all[8*i+7] % 16)) o.set(all.subarray(8*i, 8*i+8), 8*n++); return o; })();
const repeated = (d, times) => { const o = new Float32Array(d.length * times); for (let k = 0; k < times; k++) { o.set(d, k * d.length); for (let i = k * d.length; i < (k+1) * d.length; i += 8) { o[i] += k * .05; o[i+2] += k * .05; } } return o; };
window.run = (how, what, times) => {
  const data = repeated(what === 'all' ? all : outside, times), scene = new THREE.Scene(), m = make(how, data), px = new Uint8Array(4); scene.add(m);
  const frame = (a) => { camera.position.set(mid.x + far*Math.sin(a), mid.y - far*Math.cos(a), mid.z + far*.55); camera.lookAt(mid); r.render(scene, camera); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); };
  let t = performance.now(); frame(0); const first = performance.now() - t, ms = [];
  for (let k = 1; k <= 40; k++) { t = performance.now(); frame(k * .15); ms.push(performance.now() - t); }
  frame(.5); ms.sort((a, b) => a - b); m.geometry.dispose(); m.material.dispose();
  return { drawn: data.length / 8, first: Math.round(first), middle: +ms[20].toFixed(1), slow: +ms[36].toFixed(1), mb: Math.round(data.byteLength / 2**20), error: gl.getError() };
};
window.picture = ({ share, by, own, turn, away }) => {
  const top = box[4] * share; let n = 0; for (let i = 0; i < N; i++) if (all[8*i+4] <= top) n++;
  const d = new Float32Array(8*n); n = 0; for (let i = 0; i < N; i++) if (all[8*i+4] <= top) d.set(all.subarray(8*i, 8*i+8), 8*n++);
  const m = make('beads', d), scene = new THREE.Scene(), near = far * away; m.material.uniforms.by.value = by ? 1 : 0; own.forEach((c, k) => { m.material.uniforms.own.value[k] = new THREE.Color().setStyle('#' + c, THREE.LinearSRGBColorSpace); });
  r.setClearColor('#fafbfc'); scene.add(m); camera.position.set(mid.x + near*Math.sin(turn), mid.y - near*Math.cos(turn), mid.z + near*.5); camera.lookAt(mid); r.render(scene, camera);
};
window.card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : '?'; window.ready = true;
</script>`;
const server = createServer((q, s) => {
  if (q.url === '/lines') return s.end(readFileSync(file));
  if (/^\/three\/[\w.]+$/.test(q.url)) { s.setHeader('Content-Type', 'text/javascript'); return s.end(readFileSync(new URL(`../../node_modules/three/build/${q.url.slice(7)}`, import.meta.url))); }
  s.setHeader('Content-Type', 'text/html'); s.end(page);
}).listen(0, '127.0.0.1');
await new Promise((d) => server.on('listening', d));
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] }), tab = await browser.newPage({ viewport: { width: 1400, height: 900 } });
tab.on('pageerror', (e) => console.log('PAGE', e.message)); tab.on('console', (m) => m.type() === 'error' && console.log('PAGE', m.text().slice(0, 300)));
await tab.goto(`http://127.0.0.1:${server.address().port}/`);
await tab.waitForFunction('window.ready');
console.log(await tab.evaluate('window.card'));
if (arg('--picture')) {
  await tab.evaluate((o) => window.picture(o), { share: Number(arg('--share') ?? 1), by: arg('--by') === 'filament', own: (arg('--colours') ?? 'f1a33c,3b6fd1,d64545').split(','), turn: Number(arg('--turn') ?? 0.5), away: Number(arg('--away') ?? 0.8) });
  await tab.screenshot({ path: arg('--picture') });
} else for (const times of (arg('--times') ?? '1').split(',').map(Number)) for (const how of ['lines', 'beads']) for (const what of ['all', 'outside']) {
  const v = await tab.evaluate(([a, b, c]) => window.run(a, b, c), [how, what, times]);
  console.log(`${how}, ${what}: ${v.drawn} lines, ${v.mb} MB; frame ${v.middle} ms (slowest tenth ${v.slow}), first ${v.first} ms${v.error ? ` ERROR ${v.error}` : ''}`);
  if (arg('--shot') && times === 1) await tab.screenshot({ path: arg('--shot').replace(/\.png$/, `-${how}-${what}.png`) });
}
await browser.close();
server.close();
