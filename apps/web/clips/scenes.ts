/** What each clip shows: a few seconds of the tool at work, as somebody would use it. Places are shares of the picture. */
import type { Page } from '@playwright/test';
import type { Fault } from './figure';
import type { Film } from './film';

export interface Scene { /** What is wrong with the figure. */ fault?: Fault; /** Not filmed. */ before?: (page: Page) => Promise<void>; film: (film: Film, page: Page) => Promise<void> }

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
const start = (button: string) => async (page: Page): Promise<void> => { await page.getByTestId(button).dispatchEvent('click'); await look(page, 'front'); };

export const SCENES: Record<string, Scene> = {
  click: {
    before: tool('click'),
    film: async (film, page) => {
      await film.hold(300);
      await film.to([0.68, 0.42]);
      await film.until(() => page.evaluate(() => !!(window as unknown as { __charmStudio: { cutTool: { getState(): { hover: unknown } } } }).__charmStudio.cutTool.getState().hover));
      await film.hold(300);
      await film.click([0.68, 0.42], 60);
      await film.hold(400);
      await film.pressButton('tool-go');
      await toTheEnd(film);
    },
  },
  draw: {
    before: tool('draw'),
    film: async (film) => {
      await film.hold(300);
      for (const s of [[0.63, 0.4], [0.63, 0.5]] as const) await film.click(s, 400);
      await toTheEnd(film);
    },
  },
  straight: {
    before: tool('straight'),
    film: async (film) => {
      await film.hold(300);
      await film.slide('tool-slide', '.tool-slide', 0.5, 0.72, 900);
      await film.pressButton('tool-go');
      await toTheEnd(film);
    },
  },
  split: {
    before: (page) => look(page, 'front'),
    film: async (film, page) => {
      await film.hold(400);
      await film.pressButton('tool-split');
      await film.until(film.seen('plan-cut'));
      await film.run(300);
      await film.hold(1100);
      await film.pressButton('plan-cut');
      await film.until(async () => (await page.getByTestId('model-part').count()) > 1 && !(await page.getByTestId('model-busy').count()));
      await film.run(700);
      await film.hold(1300);
      film.still();
    },
  },
  touch: {
    fault: 'patch',
    before: start('tool-touch'),
    film: async (film, page) => {
      await film.until(async () => (await page.getByTestId('touch-colour').count()) > 1);
      await film.hold(500);
      await film.to([0.53, 0.53]);
      await film.hold(500);
      film.still();
      await film.click([0.53, 0.53], 60);
      await film.until(async () => /Click/.test(await page.getByTestId('touch-says').innerText()));
      await film.leave();
      await film.hold(1300);
    },
  },
  paint: {
    before: start('tool-paint'),
    film: async (film, page) => {
      await film.until(film.seen('paint-go'));
      await film.hold(500);
      await film.pressButton('paint-go');
      await film.until(async () => !(await page.getByTestId('paint-making').count()));
      await page.getByTestId('hand-part').dispatchEvent('click');
      await film.hold(500);
      await film.until(film.seen('hand-chip'));
      await page.getByTestId('hand-chip').last().dispatchEvent('click');
      await film.click([0.5, 0.56]);
      await film.until(async () => !/Painting/.test(await page.getByTestId('hand-says').innerText()));
      await film.leave();
      await film.hold(1300);
      film.still();
    },
  },
  sculpt: {
    fault: 'lump',
    before: start('sculpt-start'),
    film: async (film, page) => {
      await film.until(async () => /Brush over/.test(await page.getByTestId('sculpt-says').innerText()));
      await film.hold(500);
      for (let i = 0; i < 3; i++) await film.drag([[0.46, 0.24], [0.55, 0.24], [0.47, 0.27], [0.55, 0.27]], 800);
      await film.leave();
      await film.hold(1300);
      film.still();
    },
  },
  spot: {
    fault: 'lump',
    before: async (page) => { await page.getByTestId('ready-more').dispatchEvent('click'); await start('spot-start')(page); },
    film: async (film, page) => {
      await film.hold(500);
      await film.click([0.51, 0.25]);
      await film.until(async () => /1 spot/.test(await page.getByTestId('spot-count').innerText()));
      await film.hold(600);
      film.still();
      await film.pressButton('spot-go');
      await film.until(async () => !(await page.getByTestId('model-busy').count()) && !(await page.getByTestId('spot-go').count()));
      await film.hold(1400);
    },
  },
  free: {
    fault: 'stuck',
    before: start('free-start'),
    film: async (film, page) => {
      await film.hold(500);
      await film.click([0.6, 0.6]);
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
