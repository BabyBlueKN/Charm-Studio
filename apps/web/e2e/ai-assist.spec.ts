/** AI assist on the plan of Split it for me, with an assistant that is made up here: nothing leaves this computer. The doll is invented and made here. */
import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { loadEngine } from '@charm-studio/mesh';
import { makeDoll } from '../../../packages/mesh/test/doll';
import AxeBuilder from './axe';
import { toSplit } from './places';
import { side } from './side';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1440, height: 900 } });
const id = (page: Page, name: string) => page.getByTestId(name);
const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ai-assist-${name}.png` }); };
interface Part { part: number; name: string; taken: boolean; color: string }
interface Facts { parts: Part[]; faultsFoundByTheProgram: unknown[]; round: number; takenBack?: string[] }
type Step = Record<string, unknown>;
const step = (s: Step): Step => ({ part: null, to: null, picture: null, x: null, y: null, mm: null, name: null, connector: null, why: 'Made up for this test.', ...s });

async function doll(): Promise<Buffer> {
  const { mesh: { positions: p, indices: x }, rgb } = makeDoll(await loadEngine(), 'round', { edgeMm: 1.4 }), v: string[] = [], f: string[] = [];
  x.forEach((c, i) => {
    v.push(`v ${p[3 * c]!.toFixed(4)} ${p[3 * c + 2]!.toFixed(4)} ${(-p[3 * c + 1]!).toFixed(4)} ${[0, 1, 2].map((k) => (rgb[3 * Math.floor(i / 3) + k]! / 255).toFixed(4)).join(' ')}`);
    if (i % 3 === 2) f.push(`f ${i - 1} ${i} ${i + 1}`);
  });
  return Buffer.from([...v, ...f].join('\n'));
}
/** The helper of this computer, made up. `agents`: who is signed in; `answer`: what comes back in a round, null: it never does. */
async function helper(page: Page, agents: string[], answer: (facts: Facts, after: boolean) => Step[] | null): Promise<{ asked: Facts[]; front: string; stopped: number }> {
  const seen = { asked: [] as Facts[], front: '', stopped: 0 }, json = (body: object) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await page.route('**/__charm_status', (r) => r.fulfill(json({ chat: true, mcp: false, redraw: false, generate: false, providers: [] })));
  await page.route('**/__charm_pair', (r) => r.fulfill(json({ code: 'made-up', token: 'made-up' })));
  await page.route('**/__charm_chat', (r) => r.fulfill(json({ agents })));
  let steps: Step[] | null = null;
  await page.route('**/__charm_assist', async (r) => {
    const data = r.request().postDataJSON() as { action: string; facts: string; pictures: string[]; after?: boolean };
    if (data.action === 'start') {
      const facts = JSON.parse(data.facts) as Facts;
      seen.asked.push(facts);
      seen.front ||= data.pictures[0]!;
      expect(data.pictures.length).toBeGreaterThanOrEqual(6);
      if (process.env.SHOTS) data.pictures.forEach((p, i) => writeFileSync(`${process.env.SHOTS}/sent-${data.after ? 'cut-' : ''}${facts.round}-${i + 1}.jpg`, Buffer.from(p, 'base64')));
      steps = answer(facts, data.after === true);
      return r.fulfill(json({ job: 'one' }));
    }
    if (data.action === 'cancel') { seen.stopped++; return r.fulfill(json({ state: 'error', reason: 'Stopped.' })); }
    return r.fulfill(json(steps ? { state: 'done', steps, left: ['The hem is ragged at the back.'], used: { read: 1200, written: 300 } } : { state: 'running' }));
  });
  return seen;
}
async function open(page: Page): Promise<void> {
  await page.goto('/');
  await toSplit(page);
  await id(page, 'model-input').setInputFiles({ name: 'doll.obj', mimeType: 'text/plain', buffer: await doll() });
  await side(page, 'ready', 'model-size');
  await expect(id(page, 'model-height')).toBeVisible({ timeout: 100_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 100_000 });
  await side(page, 'cut', 'model-auto');
}
const list = (page: Page) => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string); return useModel.getState().plan.items.map((i: { name: string; on: boolean; object: string }) => `${i.name} ${i.on} ${i.object}`) as string[]; });

test('the assistant changes the plan, a step that makes it worse is taken back, and each change has its own undo', async ({ page }) => {
  test.setTimeout(900_000);
  let first = '', worth = '';
  const seen = await helper(page, ['Claude'], ({ parts, round }) => {
    if (round > 1) return [];
    const on = parts.filter((p) => p.taken), [a, b] = on as [Part, Part];
    first = a.name; worth = b.name;
    return [step({ step: 'rename', part: a.part, name: 'Made-up name' }), step({ step: 'leave_out', part: b.part }), step({ step: 'connector', part: b.part, connector: 'none' }), step({ step: 'rename', part: 999, name: 'Nobody' })];
  });
  await open(page);
  await expect(id(page, 'assist-on')).not.toBeChecked();
  await id(page, 'assist-on').check();
  await shot(page, 'box');
  await id(page, 'tool-split').click();
  await expect(id(page, 'assist-running')).toBeVisible({ timeout: 300_000 });
  await shot(page, 'running');
  await expect(id(page, 'assist-report')).toBeVisible({ timeout: 300_000 });
  await shot(page, 'report');
  // What the app mended itself before it asked, then the two steps that held.
  const changes = id(page, 'assist-change'), renamed = changes.filter({ hasText: 'is now called “Made-up name”' });
  await expect(changes).toHaveCount(3);
  await expect(changes.first()).toContainText('The app did this itself');
  await expect(renamed).toHaveCount(1);
  const [, before, left] = /wrong: (\d+) before, (\d+) after/.exec(await id(page, 'assist-report').innerText())!;
  expect(Number(left)).toBeLessThan(Number(before));
  await expect(id(page, 'assist-left')).toContainText('The hem is ragged');
  expect(seen.asked.length).toBe(2);
  // Leaving out what was worth cutting was taken back, and the next round is told why.
  expect(seen.asked[1]!.takenBack!.join('\n')).toContain(`“${worth}” is not cut off. Taken back`);
  expect(seen.asked[1]!.takenBack!.join('\n')).toContain('There is no part 999');
  // Left the model as it is, right the plan: the skirt is orange only on the left.
  const skirt = await page.evaluate(async (data) => {
    const i = new Image(); i.src = `data:image/jpeg;base64,${data}`; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height;
    const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
    return [0.25, 0.75].map((x) => [...g.getImageData(Math.round(x * i.width), Math.round(0.8 * i.height), 1, 1).data]);
  }, seen.front);
  expect(skirt[0]![0]! - skirt[0]![2]!).toBeGreaterThan(60);
  expect(skirt[1]![0]! - skirt[1]![2]!).toBeLessThan(40);
  const after = await list(page);
  expect(after.some((i) => i.startsWith('Made-up name true'))).toBe(true);
  expect(after.some((i) => i.startsWith(`${worth} true`))).toBe(true);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const found = await new AxeBuilder({ page }).include('.model-side').analyze();
    expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join()}`)).toEqual([]);
  }
  // One change back, the other stays; then all of it.
  await renamed.getByRole('button').click();
  await expect(changes).toHaveCount(2, { timeout: 60_000 });
  expect((await list(page)).some((i) => i.startsWith(`${first} true`))).toBe(true);
  await id(page, 'assist-undo').click();
  await expect(id(page, 'assist-change')).toHaveCount(0);
  // The box is remembered, and what is kept holds no name.
  expect(await page.evaluate(() => localStorage.getItem('charm.split.assist'))).toBe('1');
  const kept = await page.evaluate(() => localStorage.getItem('charm.split.assist.cases') ?? '');
  expect(JSON.parse(kept)).toHaveLength(1);
  expect(kept).not.toContain('Made-up');
});

test('Stop keeps the plan of the program, and without a sign-in the split goes on and says why', async ({ page }) => {
  test.setTimeout(900_000);
  const seen = await helper(page, ['Codex'], () => null);
  await open(page);
  await id(page, 'assist-on').check();
  await id(page, 'tool-split').click();
  await expect(id(page, 'assist-running')).toContainText('Codex is looking', { timeout: 300_000 });
  const before = await list(page);
  await expect(id(page, 'plan-cut')).toBeDisabled();
  await id(page, 'assist-stop').click();
  await expect(id(page, 'assist-cut')).toContainText('You stopped it', { timeout: 30_000 });
  expect(await list(page)).toEqual(before);
  await expect.poll(() => seen.stopped).toBe(1);
  await expect(id(page, 'plan-cut')).toBeEnabled();
  // Nobody is signed in.
  await id(page, 'plan-cancel').click();
  await page.evaluate(async () => { const { useHelper } = await import('/src/ai/pairing.ts' as string); useHelper.setState({ agents: [], agent: '' }); });
  await expect(id(page, 'assist-why')).toContainText('Splitting works without it');
  await shot(page, 'no-sign-in');
  await page.unroute('**/__charm_chat');
  await page.route('**/__charm_chat', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"agents":[]}' }));
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 300_000 });
  await expect(id(page, 'assist-why')).toBeVisible({ timeout: 60_000 });
  await expect(id(page, 'plan-cut')).toBeEnabled();
});

test('once the plan is cut, only what the assistant changes is cut again, and all of it can be undone', async ({ page }) => {
  test.setTimeout(900_000);
  let named = '', changed = '';
  const seen = await helper(page, ['Codex'], ({ parts, round }, after) => {
    if (!after || round > 1) return [];
    const [a, b] = parts.filter((p) => p.taken) as [Part, Part];
    named = a.name; changed = b.name;
    return [step({ step: 'rename', part: a.part, name: 'Made-up name' }), step({ step: 'connector', part: b.part, connector: 'none' }), step({ step: 'add', picture: 6, x: 0.25, y: 0.5, name: 'From a picture apart' })];
  });
  await open(page);
  await id(page, 'tool-split').click();
  await expect(id(page, 'plan-list')).toBeVisible({ timeout: 300_000 });
  await expect(id(page, 'model-busy')).toHaveCount(0, { timeout: 60_000 });
  // Only the flowers come off: they do not touch each other, so that one can be cut again without the others.
  await page.evaluate(async () => {
    const { setAssist } = await import('/src/split/assist.ts' as string), { quiet, setPlanItem, useModel } = await import('/src/split/model.ts' as string);
    useModel.getState().plan.items.forEach((i: { name: string }, k: number) => { if (!i.name.startsWith('Yellow')) setPlanItem(k, { on: false }); });
    await quiet();
    setAssist(true);
  });
  const now = () => page.evaluate(async () => { const { useModel } = await import('/src/split/model.ts' as string); const s = useModel.getState(); return { keys: s.now.parts.map((p: { key: string }) => p.key) as string[], names: s.now.parts.map((p: { key: string }) => s.names[p.key]) as string[], past: s.past.length as number, plan: !!s.plan }; });
  // What it did and when, so that a run that takes too long says where.
  await page.evaluate(async () => {
    const { useAssist } = await import('/src/split/assist.ts' as string), { useModel } = await import('/src/split/model.ts' as string), t0 = Date.now(), did: string[] = (((window as unknown) as { did: string[] }).did = []);
    const note = (): void => { const r = useAssist.getState().running, m = useModel.getState(), is = `round ${r?.round ?? '-'}, ${r?.doing ?? 'not running'}, ${m.busy ?? 'free'}${m.plan ? ', plan open' : ''}${m.problem ? `, ${m.problem}` : ''}`; if (did.at(-1)?.replace(/^\d+ s: /, '') !== is) did.push(`${Math.round((Date.now() - t0) / 1000)} s: ${is}`); };
    useAssist.subscribe(note);
    useModel.subscribe(note);
  });
  await id(page, 'plan-cut').click();
  await expect(id(page, 'assist-running')).toContainText('Checking the cut parts', { timeout: 400_000 });
  const first = await now();
  expect(first.keys.length).toBeGreaterThan(2);
  const came = await id(page, 'assist-report').waitFor({ timeout: 400_000 }).then(() => true, () => false), did = await page.evaluate(() => ((window as unknown) as { did: string[] }).did.join('\n'));
  console.log(did);
  expect(came, did).toBe(true);
  await shot(page, 'cut-report');
  await expect(id(page, 'assist-change')).toHaveCount(2);
  const last = await now();
  expect(last.names).toContain('Made-up name');
  expect(last.names).not.toContain(named);
  // One step more to undo, and most parts are the ones from before.
  expect(last.past).toBe(first.past + 1);
  expect(last.keys.filter((k) => first.keys.includes(k)).length).toBeGreaterThanOrEqual(2);
  expect(last.keys).not.toEqual(first.keys);
  expect(last.plan).toBe(false);
  expect(seen.asked.length).toBe(2);
  expect(seen.asked[1]!.takenBack!.join()).toContain('The point shows nothing of the model');
  // The connector back, the name stays; then all of it.
  const changes = id(page, 'assist-change');
  await changes.filter({ hasText: changed }).getByRole('button').click();
  await expect(changes).toHaveCount(1, { timeout: 200_000 });
  expect((await now()).names).toContain('Made-up name');
  expect((await now()).keys).toEqual(first.keys);
  await id(page, 'assist-undo').click();
  // While it works the list is not there either.
  await expect(id(page, 'assist-report')).toContainText('Nothing. The parts stay', { timeout: 200_000 });
  await expect(changes).toHaveCount(0);
  expect([...(await now()).names].sort()).toEqual([...first.names].sort());
});
