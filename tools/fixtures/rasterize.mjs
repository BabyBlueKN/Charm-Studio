// Renders fixture SVGs to transparent PNGs with a real browser (Edge), for raster-import tests.
// Usage: node tools/fixtures/rasterize.mjs <in.svg> <out.png> <scale>
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

const [input, output, scaleArg] = process.argv.slice(2);
const scale = Number(scaleArg ?? 4);
const svg = await readFile(input, 'utf8');
const w = Number(/width="(\d+(?:\.\d+)?)"/.exec(svg)[1]);
const h = Number(/height="(\d+(?:\.\d+)?)"/.exec(svg)[1]);
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
await page.setContent(`<html><body style="margin:0;background:transparent"><img id="a" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}" width="${w}" height="${h}" style="display:block"></body></html>`);
await page.waitForFunction(() => document.getElementById('a').complete);
await page.locator('#a').screenshot({ path: output, omitBackground: true });
await browser.close();
console.log(`wrote ${output} (${w * scale} x ${h * scale})`);
