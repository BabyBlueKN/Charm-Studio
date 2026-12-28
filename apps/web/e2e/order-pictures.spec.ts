/**
 * Reading pictures of a purchase (W-71), measured on made-up ones (orderPictures.ts): which filaments are right, wrong or missed, whether every
 * wrong one is marked, and how long it takes. Nothing may be fetched from another site, and nothing of a picture may be kept.
 * PICTURES=<folder> saves the pictures and the tables; PICTURE=<number> takes one of them.
 */
import AxeBuilder, { settle } from './axe';
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { drawPicture, ORDER_PICTURES, type Bought, type OrderPicture } from './orderPictures';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 900 } });
const OUT = process.env.PICTURES, id = (page: Page, name: string) => page.getByTestId(name), file = (p: OrderPicture) => `${p.name.replace(/[ ,]+/g, '-')}.${p.jpeg ? 'jpg' : 'png'}`;
interface Read { name: string; colour: string; rolls: number; grams: number; price: string; bought: string; shop: string; /** The filament is in doubt, and off. */ marked: boolean; /** Its price is not known, and that is said. */ asked: boolean; /** Is it for one roll or for all: the price of one after each answer. Until then there is none. */ answers: string[] }
async function rowsOf(page: Page): Promise<Read[]> {
  const out: Read[] = [];
  for (const r of await id(page, 'check-row').all()) {
    await r.getByTestId('check-open').click();
    const of = (n: string) => r.getByTestId(n).first().inputValue();
    out.push({ name: `${await of('stock-brand')} ${await of('stock-product')}`, colour: await of('stock-colour'), rolls: Number(await of('stock-rolls')), grams: Number(await of('stock-grams')), price: await of('stock-price'), bought: await of('stock-bought'), shop: await of('stock-shop'), marked: !(await r.getByTestId('check-on').isChecked()), asked: (await r.getByTestId('check-ask').or(r.getByTestId('check-price')).count()) > 0, answers: [] });
    if (await r.getByTestId('check-price').count()) for (const a of ['price-one', 'price-all']) { await r.getByTestId(a).click(); out.at(-1)!.answers.push(await of('stock-price')); }
    await r.getByTestId('check-open').click();
  }
  return out;
}
/** The catalogue says Gray and PLA-Meta, the shop Grey and PLA Meta: the same thing. */
const plain = (s: string) => s.toLowerCase().replace(/grey/g, 'gray').replace(/-/g, ' ').trim();
const is = (r: Read, w: Bought) => plain(r.name) === plain(`${w.brand} ${w.product}`) && plain(r.colour) === plain(w.colour);
/** "21,99 €" as 21.99. */
const money = (s: string) => Number(s.replace(/[^\d.,]/g, '').replace(',', '.'));
/** Beyond the filament itself: what is not as the picture says. */
const faults = (r: Read, w: Bought, p: OrderPicture): string[] => [
  r.rolls !== w.rolls && `rolls ${r.rolls} for ${w.rolls}`, r.grams !== (w.grams ?? 1000) && `grams ${r.grams} for ${w.grams ?? 1000}`,
  !p.noPrices && (w.price ? (r.answers.length ? r.price !== '' || !r.answers.some((a) => money(a) === Number(w.price)) : money(r.price) !== Number(w.price)) : r.price !== '') && `price ${r.price} for ${w.price ?? 'none'}`,
  r.bought !== (p.date ?? '') && `day ${r.bought} for ${p.date ?? 'none'}`, r.shop !== (p.shop ?? '') && `shop ${r.shop} for ${p.shop ?? 'none'}`,
].filter((x) => x !== false);
/** A wrong value counts as said when the row is off, or for its price when that is asked about. The day and the shop are never asked about, and change no amount: counted for themselves. */
const hides = (r: Read, wrong: readonly string[]): boolean => !r.marked && wrong.some((w) => /^(rolls|grams)/.test(w) || (/^price/.test(w) && !r.asked));

test('made-up orders, receipts and labels', async ({ page, browser }) => {
  test.setTimeout(600_000);
  const elsewhere: string[] = [], said: string[] = [];
  page.on('console', (m) => said.push(m.text()));
  await page.route((u) => u.protocol.startsWith('http') && u.hostname !== 'localhost', (r) => { elsewhere.push(r.request().url()); return r.abort(); });
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  if (OUT) mkdirSync(OUT, { recursive: true });
  const lines: string[] = [], sum = { all: 0, right: 0, part: 0, missed: 0, more: 0, hidden: 0, dayOrShop: 0, falseDayOrShop: 0, amounts: 0, /** Right, once the question about the price is answered. */ open: 0, ticked: 0, tickedRight: 0 };
  for (const [i, p] of ORDER_PICTURES.entries()) {
    if (process.env.PICTURE && !process.env.PICTURE.split(',').includes(String(i + 1))) continue;
    const bytes = await drawPicture(browser, p);
    if (OUT) writeFileSync(`${OUT}/${file(p)}`, bytes);
    if (!(await id(page, 'stock-picture').isVisible())) { await id(page, 'stock-add').click(); await id(page, 'add-picture').click(); }
    const t = Date.now();
    await id(page, 'picture-file').setInputFiles({ name: file(p), mimeType: p.jpeg ? 'image/jpeg' : 'image/png', buffer: bytes });
    await expect(id(page, 'stock-check').or(id(page, 'picture-said').filter({ hasText: /\w/ }))).toBeVisible({ timeout: 60_000 });
    const seconds = (Date.now() - t) / 1000, rows = await rowsOf(page);
    if (OUT) await page.screenshot({ path: `${OUT}/table-${p.name.slice(0, 2)}.png`, fullPage: true });
    const left = [...rows], wrong: string[] = [];
    let right = 0;
    for (const w of p.what) {
      sum.all++;
      const k = left.findIndex((r) => is(r, w));
      if (k < 0) { sum.missed++; wrong.push(`missed ${w.product} ${w.colour}`); continue; }
      const [r] = left.splice(k, 1);
      const not = faults(r!, w, p);
      if (!r!.marked) { sum.ticked++; if (!not.length) sum.tickedRight++; }
      if (!not.length) { right++; sum.right++; if (r!.answers.length) sum.open++; continue; }
      sum.part++;
      if (not.some((x) => /^(day|shop)/.test(x))) sum.dayOrShop++;
      if (not.some((x) => /^(day|shop) \S/.test(x))) sum.falseDayOrShop++;
      if (not.some((x) => !/^(day|shop)/.test(x))) sum.amounts++;
      if (hides(r!, not)) sum.hidden++;
      wrong.push(`${w.product} ${w.colour}: ${not.join(', ')}${hides(r!, not) ? ', NOT SAID' : ''}`);
    }
    for (const r of left) { sum.more++; if (!r.marked) sum.hidden++; wrong.push(`read as ${r.name} ${r.colour}${r.marked ? ', marked' : ', NOT MARKED'}`); }
    lines.push(`${p.name}: ${right} of ${p.what.length} right, ${rows.filter((r) => r.marked).length} marked, ${seconds.toFixed(1)} s${wrong.length ? `; ${wrong.join('; ')}` : ''}`);
    if (await id(page, 'check-back').isVisible()) await id(page, 'check-back').click();
  }
  console.log([...lines, JSON.stringify(sum)].join('\n'));
  expect(elsewhere, 'asked of another site').toEqual([]);
  expect(said.filter((s) => /plum|jade|sample street/i.test(s)), 'said in the console').toEqual([]);
  const kept = await page.evaluate(async () => ({ stores: (await indexedDB.databases()).map((d) => d.name), local: JSON.stringify({ ...localStorage }) }));
  expect(kept.stores).not.toContain('keyval-store');
  expect(kept.local).not.toMatch(/Testville|EX-204817|EX-5521/);
  if (process.env.PICTURE) return;
  expect(sum.hidden, 'wrong and not marked').toBe(0);
  expect(sum.falseDayOrShop, 'a day or a shop that the picture does not say').toBe(0);
  expect((sum.right + sum.part - sum.amounts) / sum.all, 'filament, rolls, weight and price').toBeGreaterThan(0.9);
});

for (const [theme, width] of [['light', 1280], ['dark', 768], ['dark', 390]] as const) test(`the page and its table are readable (${theme}, ${width} px)`, async ({ page, browser }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width, height: 844 });
  await page.emulateMedia({ colorScheme: theme });
  const look = async (what: string) => {
    await settle(page);
    if (OUT) await page.screenshot({ path: `${OUT}/${what}-${theme}-${width}.png` });
    const r = await new AxeBuilder({ page }).include('.inventory').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`), what).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${what} is wider than the window`).toBeLessThanOrEqual(0);
  };
  await page.goto('/');
  if (width < 768) { await id(page, 'phone-menu').click(); await page.getByRole('menuitem', { name: /Inventory/ }).click(); } else await id(page, 'tab-inventory').click();
  await id(page, 'stock-add').click();
  await id(page, 'add-picture').click();
  await look('page');
  const p = ORDER_PICTURES[2]!;
  await id(page, 'picture-file').setInputFiles({ name: file(p), mimeType: 'image/png', buffer: await drawPicture(browser, p) });
  await expect(id(page, 'check-row')).toHaveCount(p.what.length, { timeout: 60_000 });
  await look('check');
});

test('a reader that never answers is stopped, and nothing of it goes on', async ({ page, browser }) => {
  // Also the workers of a worker, which the page itself does not list.
  const all = await browser.newBrowserCDPSession(), running = async () => (await all.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'worker' && /picture\.worker|worker\.min/.test(t.url)).map((t) => t.url);
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  // The letters never come: the reader asks for them with this mark.
  await page.context().route(/[?]of=/, () => new Promise(() => undefined));
  await id(page, 'stock-add').click();
  await id(page, 'add-picture').click();
  const p = ORDER_PICTURES[2]!, asked = page.context().waitForEvent('request', (r) => r.url().includes('?of='));
  await id(page, 'picture-file').setInputFiles({ name: file(p), mimeType: 'image/png', buffer: await drawPicture(browser, p) });
  await asked;
  const seen = await running();
  console.log('running while it starts:', seen);
  expect(seen.length).toBeGreaterThan(0);
  await id(page, 'picture-stop').click();
  await expect.poll(running).toEqual([]);
  await expect(id(page, 'picture-choose')).toBeVisible();
});

test('whose price it is, is asked beside a row that stays ticked', async ({ page, browser }) => {
  await page.goto('/');
  await id(page, 'tab-inventory').click();
  await id(page, 'stock-add').click();
  await id(page, 'add-picture').click();
  const p = ORDER_PICTURES[2]!;
  await id(page, 'picture-file').setInputFiles({ name: file(p), mimeType: 'image/png', buffer: await drawPicture(browser, p) });
  const row = id(page, 'check-row').filter({ has: page.getByTestId('check-price') }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await expect(row.getByTestId('check-on')).toBeChecked();
  await row.getByTestId('check-open').click();
  await expect(row.getByTestId('stock-price')).toHaveValue('');
  await row.getByTestId('price-all').click();
  await expect(row.getByTestId('price-all')).toHaveAttribute('aria-pressed', 'true');
  await expect(row.getByTestId('stock-price')).toHaveValue('$12.00');
  if (OUT) await page.screenshot({ path: `${OUT}/price-answered.png` });
  // The sum of the line stays what it is when the number of rolls is put right.
  // The row's own button; the fields below have one more for narrow windows, which is not shown here.
  await row.getByTestId('rolls-more').first().click();
  await expect(row.getByTestId('stock-price')).toHaveValue('$8.00');
  await row.getByTestId('price-one').click();
  await expect(row.getByTestId('stock-price')).toHaveValue('$23.99');
});
