/** axe, asked only once nothing fades or moves any more: a colour halfway between two is not one of ours. Every test takes it from here. */
import type { Page } from '@playwright/test';
import Axe from '@axe-core/playwright';

/** The window is as wide as asked, and what moves has come to rest. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 4; i++) await frame();
    await Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]);
    await frame();
  });
}

export default class AxeBuilder extends Axe {
  private readonly on: Page;
  constructor(o: ConstructorParameters<typeof Axe>[0]) {
    super(o);
    this.on = o.page;
  }
  override async analyze(): ReturnType<Axe['analyze']> {
    await settle(this.on);
    return super.analyze();
  }
}
