/** What each clip shows: a few seconds of the tool at work, as somebody would use it. Places are shares of the picture. */
import type { Page } from '@playwright/test';
import type { Fault } from './figure';
import type { Film } from './film';

export interface Scene { /** What is wrong with the figure. */ fault?: Fault; /** The share of the view that is filmed, for a larger figure. */ near?: number; /** The middle of what is filmed, as shares of the view. */ middle?: readonly [number, number]; /** Not filmed. */ before?: (page: Page) => Promise<void>; film: (film: Film, page: Page) => Promise<void> }

const look = async (page: Page, from: string): Promise<void> => { await page.getByTestId(`view-${from}`).dispatchEvent('click'); await page.waitForTimeout(700); };
const tool = (name: string, from = 'front') => async (page: Page): Promise<void> => { await page.getByTestId(`tool-${name}`).dispatchEvent('click'); await look(page, from); };
/** The cut is worked out and shown. */
const checked = (film: Film) => film.until(async () => (await film.page.getByTestId('tool-join').isVisible()) && !(await film.page.getByTestId('tool-working').count()) && (await film.page.getByTestId('tool-go').isEnabled()));
/** Check the cut, cut it off, and see it apart. */
async function toTheEnd(film: Film): Promise<void> {
  await checked(film);
  await film.run(500);
  await film.hold(700);
  await film.pressButton('tool-go');
  await film.until(film.seen('tool-name'));
  await film.run(700);
  await film.hold(1100);
  film.still();
}

/** Opens a tool that has no window of its own. */
const toPrepare = (page: Page): Promise<void> => page.getByTestId('tile-prepare').dispatchEvent('click');
/** A tool of Prepare, or a step itself. The clip starts in Split. */
const start = (button: string) => async (page: Page): Promise<void> => { if (!button.startsWith('tile-')) await toPrepare(page); await page.getByTestId(button).dispatchEvent('click'); await look(page, 'front'); };

/** Of the view, for the whole figure, and for a close look. */
const NEAR = 0.86, CLOSE = 0.42;
/** ...and with a tool open, which has the whole window. */
const OPEN = 0.857;
/** Where a place on the front of the figure (mm to the right and up, as in figure.ts) is in that view, as shares of it. */
const inView = (x: number, z: number): [number, number] => [0.5 + 0.002867 * x, 0.5057 - 0.004587 * (z - 6)];
/** A close look at a place, and where another one is in it. */
const close = (x: number, z: number) => { const middle = inView(x, z); return { near: CLOSE, middle, at: (x: number, z: number): [number, number] => { const p = inView(x, z); return [(p[0] - middle[0]) / CLOSE + 0.5, (p[1] - middle[1]) / CLOSE + 0.5]; } }; };
const HEAD = close(0, 46), SHIRT = close(4, 8), HAND = close(27, 3);
const off = (page: Page, testId: string) => page.getByTestId(testId).evaluate((e: HTMLInputElement) => { if (e.checked) e.click(); });
const write = async (page: Page, testId: string, value: string): Promise<void> => { await page.getByTestId(testId).fill(value); await page.getByTestId(testId).press('Enter'); };

export const SCENES: Record<string, Scene> = {
  click: {
    near: OPEN,
    before: tool('click'),
    film: async (film, page) => {
      await film.hold(300);
      await film.to([0.68, 0.446]);
      await film.until(() => page.evaluate(() => !!(window as unknown as { __charmStudio: { cutTool: { getState(): { hover: unknown } } } }).__charmStudio.cutTool.getState().hover));
      await film.hold(300);
      await film.click([0.68, 0.446], 60);
      await film.hold(400);
      await film.pressButton('tool-go');
      await toTheEnd(film);
    },
  },
  draw: {
    near: OPEN,
    before: tool('draw'),
    film: async (film, page) => {
      await film.hold(300);
      for (const y of [0.453, 0.501]) await film.click([0.618, y], 450);
      await film.leave();
      // Round the back the line goes on.
      await page.getByTestId('view-back').dispatchEvent('click');
      await film.run(700);
      for (const y of [0.496, 0.458]) await film.click([0.382, y], 450);
      await film.until(async () => /4 dots/.test(await page.getByTestId('tool-dots').innerText()));
      await film.pressButton('tool-go');
      await toTheEnd(film);
    },
  },
  straight: {
    near: OPEN,
    before: tool('straight'),
    film: async (film) => {
      await film.hold(300);
      await film.slide('tool-slide', '.tool-slide', 0.5, 0.66, 900);
      await film.pressButton('tool-go');
      await toTheEnd(film);
    },
  },
  split: {
    near: NEAR,
    before: (page) => look(page, 'front'),
    film: async (film, page) => {
      await film.hold(400);
      await film.pressButton('tool-split');
      // In the column of the tools, which is not shown in a clip.
      await film.until(async () => (await page.getByTestId('plan-cut').count()) > 0);
      // Few enough to be seen in a small picture: the arms, the head and the shoes. The others are left on the body.
      console.log('Planned:', await page.getByTestId('plan-item').evaluateAll((all) => all.map((li) => {
        const name = li.querySelector<HTMLInputElement>('input.plan-name')?.value ?? li.querySelector('.plan-name')?.textContent ?? '', tick = li.querySelector<HTMLInputElement>('input[type="checkbox"]');
        if (tick && tick.checked !== /arm|head|shoe|foot|feet/i.test(name)) tick.click();
        return name;
      }).join(', ')));
      await film.until(() => page.getByTestId('plan-cut').isEnabled(), 20_000);
      await film.run(300);
      await film.hold(1100);
      await film.pressButton('plan-cut');
      await film.until(async () => (await page.evaluate(() => (window as unknown as { __charmStudio: { splitter: { held(): { parts: number } | null } } }).__charmStudio.splitter.held()?.parts ?? 0)) > 1 && !(await page.getByTestId('model-busy').count()) && !(await page.getByTestId('plan-cut').count()), 150_000);
      await film.run(700);
      await film.hold(1300);
      film.still();
    },
  },
  touch: {
    near: SHIRT.near, middle: SHIRT.middle,
    fault: 'patch',
    before: start('touch-start'),
    film: async (film, page) => {
      await film.until(async () => (await page.getByTestId('touch-colour').count()) > 1);
      await film.hold(500);
      await film.to(SHIRT.at(7, 6));
      await film.hold(500);
      film.still();
      await film.click(SHIRT.at(7, 6), 60);
      await film.until(async () => /Click/.test(await page.getByTestId('touch-says').innerText()));
      await film.leave();
      await film.hold(1300);
    },
  },
  paint: {
    near: NEAR,
    before: start('tile-paint'),
    film: async (film, page) => {
      await film.until(film.seen('paint-go'));
      await film.hold(500);
      await film.pressButton('paint-go');
      await film.until(async () => !(await page.getByTestId('paint-making').count()));
      await page.getByTestId('hand-area').dispatchEvent('click');
      await film.hold(500);
      await film.until(async () => (await page.getByTestId('hand-chip').count()) > 2);
      // The red of the shoes for the shirt.
      await film.pressButton(page.getByTestId('hand-chip').nth(2));
      await film.click([0.5, 0.57], 600, async () => !/Painting/.test(await page.getByTestId('hand-says').innerText()));
      await film.leave();
      await film.hold(1300);
      film.still();
    },
  },
  sculpt: {
    near: HEAD.near, middle: HEAD.middle,
    fault: 'lump',
    before: start('sculpt-start'),
    film: async (film, page) => {
      await film.until(async () => /Brush over/.test(await page.getByTestId('sculpt-says').innerText()));
      await page.getByTestId('sculpt-flatten').dispatchEvent('click');
      // The edge round the lump is a fold to the brush, which it would stop at.
      await off(page, 'sculpt-stops');
      await write(page, 'sculpt-size', '20');
      await write(page, 'sculpt-strength', '100');
      await film.hold(500);
      await film.drag([[-5, 61], [5, 61], [-5, 58], [5, 58], [-5, 55], [5, 55]].map(([x, z]) => HEAD.at(x!, z!)), 2400);
      await film.leave();
      await film.hold(1300);
      film.still();
    },
  },
  spot: {
    near: HEAD.near, middle: HEAD.middle,
    fault: 'lump',
    before: async (page) => { await toPrepare(page); await page.getByTestId('ready-more').dispatchEvent('click'); await start('spot-start')(page); await off(page, 'spot-stops'); await write(page, 'spot-size', '8'); },
    film: async (film, page) => {
      await film.hold(500);
      await film.click(HEAD.at(0, 62));
      await film.until(async () => /1 spot/.test(await page.getByTestId('spot-count').innerText()));
      await film.hold(600);
      film.still();
      await film.pressButton('spot-go');
      await film.until(async () => !(await page.getByTestId('model-busy').count()) && !(await page.getByTestId('spot-go').count()));
      await film.hold(1400);
    },
  },
  pose: {
    near: 0.92,
    before: async (page) => {
      await page.getByTestId('tile-edit').dispatchEvent('click');
      await page.locator('[data-testid="tool-pose"]:not([aria-disabled="true"])').waitFor();
      await page.waitForTimeout(3000);
      // Room above for the arm that goes up.
      await page.evaluate(() => {
        const a = (window as unknown as { __charmStudio: { viewport: { fit(b: unknown, d: number[]): void }; useApp: { getState(): { results: Map<string, { bounds: { min: number[]; max: number[] } }> } } } }).__charmStudio, b = [...a.useApp.getState().results.values()][0]!.bounds;
        a.viewport.fit({ min: b.min, max: [b.max[0], b.max[1], b.max[2]! + 4] }, [0, -1, 0]);
      });
      await page.waitForTimeout(700);
      await page.getByTestId('tool-pose').dispatchEvent('click');
    },
    film: async (film, page) => {
      /** Where a place of the bear (mm, as in figure.ts) is in the picture. */
      const at = async (x: number, z: number): Promise<readonly [number, number]> => film.share(await page.evaluate(([x, z]) => {
        const a = (window as unknown as { __charmStudio: { viewport: { screenPoint(p: number[]): [number, number]; renderer: { domElement: HTMLElement } }; useApp: { getState(): { results: Map<string, { bounds: { min: number[]; max: number[] } }> } } } }).__charmStudio;
        const b = [...a.useApp.getState().results.values()][0]!.bounds, r = a.viewport.renderer.domElement.getBoundingClientRect(), [u, v] = a.viewport.screenPoint([(b.min[0]! + b.max[0]!) / 2 + x, b.min[1]!, b.max[2]! - 68 + z]);
        return [r.left + u, r.top + v] as [number, number];
      }, [x, z] as const));
      const on = async (testId: string): Promise<readonly [number, number]> => { const b = (await page.getByTestId(testId).boundingBox())!; return film.share([b.x + b.width / 2, b.y + b.height / 2]); };
      const made = async (): Promise<boolean> => (await page.getByTestId('pose-panel').getAttribute('aria-busy')) === 'false';
      // The places before anything is lifted: afterwards the figure is taller.
      const [start, hand, out, high, down, waving] = [await at(31, 7), await at(58, 13), await at(66, 32), await at(56, 52), await at(68, 14), await at(60, 46)];
      await film.hold(400);
      await film.click(start);
      await film.until(film.seen('pose-start'));
      await film.hold(300);
      await film.click(hand);
      await film.until(film.seen('pose-end'));
      await film.hold(500);
      await film.drag([await on('pose-end'), out, high], 1500);
      await film.until(made);
      await film.hold(300);
      await film.drag([await on('pose-end'), out, down, waving], 2200);
      await film.until(made);
      film.still();
      await film.leave();
      await film.hold(1200);
    },
  },
  free: {
    near: HAND.near, middle: HAND.middle,
    fault: 'stuck',
    before: async (page) => { await start('free-start')(page); await write(page, 'free-gap', '0.8'); },
    film: async (film, page) => {
      await film.hold(500);
      await film.click(HAND.at(48, 5));
      await film.until(async () => (await page.getByTestId('free-item').count()) > 0);
      await film.hold(500);
      if (await page.getByTestId('free-yes').count()) await film.pressButton('free-yes');
      await film.until(() => page.getByTestId('free-go').isEnabled());
      await film.pressButton('free-go');
      await film.until(film.seen('free-keep'));
      await film.hold(1500);
      film.still();
    },
  },
};
