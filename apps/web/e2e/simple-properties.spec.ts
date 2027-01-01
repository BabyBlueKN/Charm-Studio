/**
 * W-16c: changing a cookie after it is made, as a first-time user (simple mode, no stored
 * settings): the properties panel, the part list, the Add panel, the artwork bar and the menus.
 */
import { openInEditor } from './openIn';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from './axe';
import { openView } from './ribbon';
import { toEdit } from './places';

test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1024, height: 768 } });
test.setTimeout(240_000);

interface Node { id: string; kind: string; name: string; color: string; settings: { backingMm: number }; artwork?: { design?: { entities: { id: string; excluded?: boolean }[] } } }
interface Hook {
  kernel: { whenIdle(): Promise<void> };
  docStore: { undoStack: unknown[]; project: { nodes: Record<string, Node> } };
  actions: { setSelection(ids: string[]): void };
  pages: { openImport(o: object): void };
  useApp: { getState(): { results: Map<string, { info?: { widthMm?: number; depthMm?: number } }> } };
}
type W = { __charmStudio: Hook };

const idle = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.kernel.whenIdle());
const kinds = (page: Page) => page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).map((n) => n.kind).sort());
const pieces = (page: Page) => page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find((n) => n.kind === 'stamp')?.artwork?.design?.entities.length ?? 0);
const select = (page: Page, kind: string | null) => page.evaluate((k) => {
  const cs = (window as unknown as W).__charmStudio;
  cs.actions.setSelection(Object.values(cs.docStore.project.nodes).filter((n) => n.kind === k).map((n) => n.id));
}, kind);

const undoSteps = (page: Page) => page.evaluate(() => (window as unknown as W).__charmStudio.docStore.undoStack.length);
const colourOf = (page: Page, kind: string) => page.evaluate((k) => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find((n) => n.kind === k)!.color, kind);

/** The left column of the word list in docs/design/FRIENDLY_UI.md. The hole for the handle is a real hole, in the owner's own words. */
const NOT_SAID = /deboss|emboss|footprint|longest side|backing|raised height|relief|\bregions?\b|entit(y|ies)|contours?\b|outlines?\b|silhouette|\brole\b|(?<!\block )\bholes?\b(?! (for the handle|at the back of the stamp))|workplane|build plate|transform|\brotat|kernel|geometry|indexeddb|autosaved|threshold|smoothing|minimum feature|thin region|3mf|\bexport/i;

/** Every word on show in this task's panels, with the tooltips and accessible names. */
async function plainWords(page: Page, where: string) {
  const said = await page.evaluate(() => {
    const out: string[] = [];
    for (const root of document.querySelectorAll<HTMLElement>('.sidebar-left, .parts-window, .props-window, .art-view, .ctx-menu')) {
      out.push(...root.innerText.split('\n'));
      for (const el of root.querySelectorAll<HTMLElement>('[title], [aria-label], [placeholder]')) {
        if (!el.checkVisibility()) continue;
        for (const a of ['title', 'aria-label', 'placeholder']) out.push(el.getAttribute(a) ?? '');
      }
    }
    return out.map((s) => s.trim()).filter(Boolean);
  });
  expect(said.length, where).toBeGreaterThan(3);
  expect(said.filter((s) => NOT_SAID.test(s.replace(/\((Deboss|Emboss)\)/g, ''))), where).toEqual([]);
}

/** Nothing in these panels is cut off sideways or too low in contrast. */
async function fitsAndReads(page: Page, where: string) {
  // The panel's resize grip sits across its edge on purpose.
  const wide = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.sidebar-left, .parts-window, .props-window, .art-bar, .art-context')].filter((el) => el.checkVisibility()).flatMap((el) => {
    const edge = el.getBoundingClientRect().right + 0.5;
    return [...el.querySelectorAll('*')].filter((c) => !c.closest('.divider') && c.checkVisibility() && c.getBoundingClientRect().right > edge).map((c) => `${el.className}: ${c.getAttribute('class') ?? c.tagName}`);
  }));
  expect(wide, where).toEqual([]);
  let axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  for (const s of ['.sidebar-left', '.parts-window', '.props-window', '.art-view']) if (await page.locator(s).first().isVisible()) axe = axe.include(s);
  expect((await axe.analyze()).violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), where).toEqual([]);
}

async function makeBunny(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => { if (!localStorage.getItem('charm-studio:workspace')) localStorage.setItem('charm-studio:workspace', JSON.stringify({ theme: t })); }, theme);
  await page.goto('/');
  await page.waitForFunction(() => !!(window as unknown as W).__charmStudio?.kernel);
  await idle(page);
  await page.evaluate(async () => {
    const svg = await (await fetch('/library/bunny.svg')).blob();
    (window as unknown as W).__charmStudio.pages.openImport({ file: new File([svg], 'Bunny.svg', { type: 'image/svg+xml' }), name: 'Bunny', longestMm: 65 });
  });
  await expect(page.getByTestId('import-add')).toBeEnabled({ timeout: 90_000 });
  await page.getByTestId('import-add').click();
  await expect.poll(() => kinds(page)).toEqual(['cutter', 'stamp']);
  await idle(page);
}

for (const theme of ['light', 'dark'] as const) {
  test(`a first-time user changes a cookie (${theme})`, async ({ page }) => {
    await makeBunny(page, theme);
    const panel = page.locator('.behind-page');

    // Nothing selected: the parts and the settings of the whole set, not grid settings.
    await select(page, null);
    await expect(panel).toContainText('Parts in this set');
    await expect(page.getByTestId('cookie-size')).toHaveValue('65');
    await plainWords(page, 'nothing selected');
    await fitsAndReads(page, 'nothing selected');

    // Pick the stamp from that list. A fresh set has no changed settings to mention.
    await page.getByTestId('tree-Bunny stamp').click();
    await expect(page.locator('.tree-row.selected .tree-label')).toHaveText('Bunny stamp');
    for (const kind of ['cutter', 'stamp']) {
      await select(page, kind);
      await expect(page.getByTestId('part-changed')).toHaveCount(0);
      await plainWords(page, kind);
      await fitsAndReads(page, kind);
    }

    // The typed size is the size the cookie gets.
    await page.getByTestId('cookie-size').fill('80');
    await page.getByTestId('cookie-size').press('Enter');
    await idle(page);
    await expect.poll(() => page.evaluate(() => {
      const cs = (window as unknown as W).__charmStudio;
      const stamp = Object.values(cs.docStore.project.nodes).find((n) => n.kind === 'stamp')!;
      const i = cs.useApp.getState().results.get(stamp.id)?.info;
      return Math.round(Math.max(i?.widthMm ?? 0, i?.depthMm ?? 0) * 10) / 10;
    })).toBe(80);
    await expect(page.getByTestId('cookie-size')).toHaveValue('80');

    // A handle on and off again; the hole in the stamp stays.
    await page.getByRole('button', { name: 'What is Parts in this set?' }).click();
    await expect(page.getByTestId('help-text')).toContainText('Make handles many at once');
    await page.keyboard.press('Escape');
    await page.getByTestId('set-with-handle').click();
    await expect.poll(() => kinds(page)).toEqual(['cutter', 'handle', 'stamp']);
    await idle(page);
    await select(page, 'handle');
    await expect(page.getByTestId('part-changed')).toHaveCount(0);
    await plainWords(page, 'handle');
    await fitsAndReads(page, 'handle');
    await select(page, 'stamp');
    await page.getByTestId('set-with-handle').click();
    await expect.poll(() => kinds(page)).toEqual(['cutter', 'stamp']);
    await expect(page.getByTestId('set-with-hole')).toBeChecked();
    await idle(page);
    await expect(page.getByTestId('part-changed')).toHaveCount(0);

    // A share of the present size, and the slider: each is one undo step.
    // The message about thin lines that a small size brings must not push the slider away.
    const size = page.getByTestId('cookie-size'), slider = page.getByTestId('cookie-size-slider');
    await slider.scrollIntoViewIfNeeded();
    // Typing scrolls to the field, so that must have happened before the slider's place is noted.
    await size.scrollIntoViewIfNeeded();
    const place = (await slider.boundingBox())!;
    await size.fill('50%');
    await size.press('Enter');
    await expect(size).toHaveValue('40');
    await expect(page.getByTestId('design-thin')).toBeVisible();
    expect((await slider.boundingBox())!.y).toBeCloseTo(place.y, 0);
    // The Check step and the status bar never say that all is well beside it.
    await expect(page.getByTestId('flow-check')).toContainText('1 thing to look at');
    await expect(page.getByTestId('problems')).toHaveText('1 thing to look at');
    await page.keyboard.press('Escape');
    await idle(page);
    const track = (await page.getByTestId('cookie-size-slider').boundingBox())!;
    const steps = await undoSteps(page);
    await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
    await page.mouse.down();
    await page.mouse.move(track.x + track.width * 0.6, track.y + track.height / 2, { steps: 5 });
    await page.mouse.up();
    await idle(page);
    expect(Number(await size.inputValue())).toBeGreaterThan(80);
    expect(await undoSteps(page)).toBe(steps + 1);
    await expect(page.getByTestId('design-thin')).toHaveCount(0);
    await expect(page.getByTestId('problems')).toHaveText('No problems found');

    // Colour: its code in three forms, a wrong one, and the picker.
    await page.getByTestId('section-simple-colour').click();
    const hex = page.getByTestId('colour-hex');
    for (const [typed, colour] of [['#E07B24', '#e07b24'], ['3157e0', '#3157e0'], ['#0a8', '#00aa88']] as const) {
      await hex.fill(typed);
      await hex.press('Enter');
      await expect.poll(() => colourOf(page, 'stamp')).toBe(colour);
      await expect(hex).toHaveValue(colour.toUpperCase());
    }
    await expect(page.getByTestId('colour-recent').getByRole('button')).toHaveCount(3);
    await hex.fill('banana');
    await hex.blur();
    await expect(page.getByTestId('colour-error')).toContainText('not a color code');
    expect(await colourOf(page, 'stamp')).toBe('#00aa88');
    await plainWords(page, 'colour');
    await fitsAndReads(page, 'colour');
    const changes = await undoSteps(page);
    await page.getByTestId('colour-picker').evaluate((el: HTMLInputElement) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      for (const c of ['#111111', '#222222', '#336699']) { set.call(el, c); el.dispatchEvent(new Event('input', { bubbles: true })); }
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect.poll(() => colourOf(page, 'stamp')).toBe('#336699');
    expect(await undoSteps(page)).toBe(changes + 1);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.getByTestId('colour-copy').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('#336699');

    // The rarer settings, further down.
    await page.getByTestId('section-simple-again').scrollIntoViewIfNeeded();
    await fitsAndReads(page, 'rarer settings');

    // Into the picture, split it, and add a heart.
    await select(page, 'cutter');
    await page.getByTestId('set-edit-artwork').click();
    await page.getByTestId('artwork-make-pieces').click();
    await expect.poll(() => pieces(page)).toBeGreaterThan(1);
    const before = await pieces(page);
    await page.getByTestId('artwork-add').click();
    await expect(page.getByTestId('art-shape-heart')).toBeVisible();
    await expect(page.getByTestId('add-box')).toHaveCount(0);
    await plainWords(page, 'add panel');
    await fitsAndReads(page, 'add panel');
    await page.getByTestId('art-shape-heart').press('Enter');
    await expect.poll(() => pieces(page)).toBe(before + 1);
    await idle(page);
    if (await page.getByTestId('add-panel').isVisible()) await page.getByTestId('add-panel-close').click();

    // The new piece is selected: move it by dragging, then delete it and undo.
    await expect(page.getByTestId('piece-panel')).toBeVisible();
    await plainWords(page, 'one piece');
    await fitsAndReads(page, 'one piece');
    const heart = () => page.locator('[data-testid="artwork-canvas"] [data-piece]').last();
    const a = (await heart().boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(a.x + a.width / 2 + 20, a.y + a.height / 2 + 24, { steps: 6 });
    await page.mouse.up();
    await idle(page);
    const b = (await heart().boundingBox())!;
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(10);

    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    await expect(page.locator('.ctx-menu')).toBeVisible();
    await plainWords(page, 'piece menu');
    await page.keyboard.press('Escape');
    await page.getByTestId('snap-menu').click();
    await plainWords(page, 'line up menu');
    await page.keyboard.press('Escape');

    await page.getByTestId('piece-delete').click();
    await expect.poll(() => pieces(page)).toBe(before);
    await page.keyboard.press('Control+z');
    await expect.poll(() => pieces(page)).toBe(before + 1);
    await idle(page);

    // Back to the cookie, and the menu of a part.
    await page.getByTestId('artwork-done').click();
    await expect(page.getByTestId('artwork-view')).toHaveCount(0);
    await page.locator('.tree-body [role=treeitem]').first().click({ button: 'right' });
    await plainWords(page, 'part menu');
  });
}

test('the section cards: one color each, in both modes, and selecting opens the panel', async ({ page }) => {
  await makeBunny(page, 'dark');
  // In the 3D Editor a closed panel opens when something is selected; the Cookie Cutter tab always shows it.
  await openInEditor(page);
  await select(page, null);
  // In this narrow window the panel buttons are in the Layouts menu.
  await openView(page);
  await page.getByTestId('layouts').click();
  await page.getByTestId('panel-rightOpen').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.props')).toHaveCount(0);
  await select(page, 'stamp');
  await expect(page.locator('.props')).toBeVisible();
  await page.getByTestId('tab-cookie').click();
  await expect(page.getByTestId('section-simple-size')).toBeVisible();
  const tint = (id: string) => page.getByTestId(id).evaluate((el) => getComputedStyle(el.closest('.section')!).backgroundColor);
  const simple = { size: await tint('section-simple-size'), parts: await tint('section-set-parts') };
  expect(simple.size).not.toBe(simple.parts);

  await page.getByTestId('set-with-handle').click();
  await expect.poll(() => kinds(page)).toEqual(['cutter', 'handle', 'stamp']);
  await idle(page);
  for (const theme of ['dark', 'light']) {
    await page.evaluate((t) => { document.documentElement.dataset['theme'] = t; }, theme);
    for (const kind of ['stamp', 'cutter', 'handle']) {
      await select(page, kind);
      await toEdit(page);
      await expect.poll(() => page.locator('.props').evaluate((el) => el.scrollTop)).toBe(0);
      while (await page.locator('.inspector .section-toggle[aria-expanded="false"]').count()) await page.locator('.inspector .section-toggle[aria-expanded="false"]').first().click();
      await fitsAndReads(page, `all tools, ${kind}, ${theme}`);
    }
  }
  await page.evaluate(() => { document.documentElement.dataset['theme'] = 'dark'; });
  await select(page, 'stamp');
  expect(await tint('section-stamp-main')).toBe(simple.size);
  expect(await tint('section-set-parts')).toBe(simple.parts);

  // Several parts of different colours say so, and one code gives them all the same.
  await page.evaluate(() => { const cs = (window as unknown as W).__charmStudio; cs.actions.setSelection(Object.keys(cs.docStore.project.nodes)); });
  await expect(page.getByTestId('colour-mixed')).toHaveText('Several colors');
  await page.getByTestId('colour-hex').fill('#123456');
  await page.getByTestId('colour-hex').press('Enter');
  for (const kind of ['stamp', 'cutter', 'handle']) expect(await colourOf(page, kind)).toBe('#123456');
  await expect(page.getByTestId('colour-mixed')).toHaveCount(0);
});

test('a setting changed in all tools is named in simple mode, and its value stays', async ({ page }) => {
  await makeBunny(page, 'light');
  await select(page, 'stamp');
  const thickness = page.getByTestId('stamp-backingMm');
  const was = Number(await thickness.inputValue());
  await thickness.fill(String(was + 1));
  await thickness.press('Enter');
  await idle(page);
  await expect(page.getByTestId('part-changed')).toContainText(`stamp thickness ${was + 1} mm`);
  await plainWords(page, 'changed setting');
  await expect(page.getByTestId('part-changed')).toContainText('Also changed below');
  await openInEditor(page);
  await expect(page.getByTestId('part-changed')).toHaveCount(0);
  expect(await page.evaluate(() => Object.values((window as unknown as W).__charmStudio.docStore.project.nodes).find((n) => n.kind === 'stamp')!.settings.backingMm)).toBe(was + 1);
});

test('the size panel never shows a size the cookie does not get', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__charmStudio' in window);
  await idle(page);
  // Every number on show, from the moment the set exists until it is built.
  const seen = await page.evaluate(async () => {
    const cs = (window as unknown as { __charmStudio: Hook & { commands: { addCookieSet(s: unknown, o: object): { stampId: string } } } }).__charmStudio;
    const box = { outer: [[-20, -25], [20, -25], [20, 25], [-20, 25]], holes: [] };
    const { stampId } = cs.commands.addCookieSet(cs.docStore, { name: 'Card', artwork: { detail: [{ outer: [[-9, -9], [9, -9], [9, 9], [-9, 9]], holes: [] }], silhouette: [box], source: null } });
    cs.actions.setSelection([stampId]);
    const shown = new Set<string>();
    let on = true;
    const look = () => {
      const size = document.querySelector<HTMLInputElement>('[data-testid="cookie-size"]');
      if (size) shown.add(size.value);
      if (document.querySelector('[data-testid="cookie-size-measuring"]')) shown.add('measuring');
      if (on) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
    await cs.kernel.whenIdle();
    await new Promise((ok) => setTimeout(ok, 300));
    on = false;
    const i = cs.useApp.getState().results.get(stampId)!.info!;
    return { shown: [...shown], built: String(Math.round(Math.max(i.widthMm!, i.depthMm!) * 100) / 100) };
  });
  expect(seen.shown).toEqual(['measuring', seen.built]);
});

test('common stamp settings fit without scrolling in both workspaces', async ({ page }) => {
  await makeBunny(page, 'light');
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const id of ['stamp-mode-emboss', 'stamp-mirror', 'set-with-handle']) await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
  for (const full of [false, true]) {
    if (full) await openInEditor(page);
    for (const [width, height] of [[1440, 900], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      const panel = page.locator('.props');
      await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBe(0);
      for (const id of [full ? 'stamp-backingMm' : 'cookie-size', 'set-keep-lock-holes']) {
        await expect(page.getByTestId(id)).toBeInViewport({ ratio: 1 });
      }
      if (height === 900) await expect.poll(() => page.getByTestId('tool-rail').evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0);
    }
  }
});

test('Cookie Cutter shows every setting of a part by scrolling, without a button to press', async ({ page }) => {
  await makeBunny(page, 'light');
  const shown: Record<string, string[]> = {
    stamp: ['stamp-draftDeg', 'stamp-backingMm', 'stamp-mode-emboss', 'stamp-filletMm', 'backing-shape', 'set-handle-type', 'set-handle-size', 'print-seam', 'pos-x', 'rot-z', 'save-my-shape'],
    cutter: ['set-handle-type', 'cutter-heightMm', 'cutter-cuttingEdgeMm', 'cutter-lipExtensionMm', 'print-brim', 'pos-x'],
  };
  for (const [kind, ids] of Object.entries(shown)) {
    await select(page, kind);
    await expect(page.getByTestId('section-simple-more')).toHaveCount(0);
    await plainWords(page, `all settings of the ${kind}`);
    for (const id of ids) {
      // Each value has one place in the panel.
      await expect(page.getByTestId(id)).toHaveCount(1);
      // The panel can still grow while the parts are made: then a person scrolls on.
      await expect(async () => {
        await page.getByTestId(id).scrollIntoViewIfNeeded();
        await expect(page.getByTestId(id)).toBeInViewport({ timeout: 1000 });
      }).toPass({ timeout: 30_000 });
    }
  }
});

test('the taper is with the other settings of the stamp lines and goes for the whole stamp', async ({ page }) => {
  await makeBunny(page, 'light');
  await select(page, 'stamp');
  await expect(page.getByTestId('section-simple-picture')).toContainText('Stamp lines');
  const taper = page.getByTestId('stamp-draftDeg');
  await expect(taper).toBeInViewport({ ratio: 1 });
  await taper.fill('8');
  await taper.press('Enter');
  await idle(page);
  const n = await page.evaluate(() => { const cs = (window as unknown as W).__charmStudio; const s = Object.values(cs.docStore.project.nodes).find((x) => x.kind === 'stamp')! as unknown as { id: string; settings: { draftDeg: number } }; return { deg: s.settings.draftDeg, error: (cs as unknown as { useApp: { getState(): { results: Map<string, { error?: string }> } } }).useApp.getState().results.get(s.id)?.error }; });
  expect(n).toEqual({ deg: 8, error: undefined });
  await page.keyboard.press('Control+z');
  await expect(taper).toHaveValue('5');
});
