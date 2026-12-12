import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';

const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 750 } });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message.slice(0, 250)); });
  page.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0, 250)); });
  page.on('request', req => { if (req.url().startsWith('http')) errors.push('Network access'); });
  page.setDefaultTimeout(6000);
  await page.goto(pathToFileURL(process.argv[2]).href);
  await page.waitForSelector('canvas');
  assert.equal(await page.locator('label').count(), 7);
  await page.screenshot({ path: 'tools/validate/out/joint-preview.png' });
  await page.getByText('Park 90°').click();
  assert.equal(await page.locator('output').innerText(), '90.00°');
  await page.getByLabel('Pin half B').uncheck();
  await page.getByLabel('Part separation').press('End');
  assert.match(await page.locator('article').innerText(), /Exploded/);
  await page.getByText('Reset view').click();
  assert.ok(await page.getByLabel('Pin half B').isChecked());
  assert.equal(await page.locator('output').innerText(), '0.00°');
  await page.getByText('Sweep', {exact:true}).click();
  await page.waitForFunction(() => document.querySelector('output').innerText === '90.00°', null, {timeout:12000});
  await page.getByText('Lock 0°', {exact:true}).click();
  assert.equal(await page.locator('output').innerText(), '0.00°');
  assert.deepEqual(errors, []);
  console.log('Offline joint viewer passed');
} finally {
  await browser.close();
}
