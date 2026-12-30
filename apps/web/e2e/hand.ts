/** Real touches of several fingers, sent by the browser itself. */
import type { CDPSession, Page } from '@playwright/test';

export type Dot = readonly [number, number];
/** Fingers by their number. `up` with one of them lifts only that one, `up()` all of them. */
export async function hand(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel') => async (at: Record<number, Dot> = {}) => {
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: Object.entries(at).map(([n, [x, y]]) => ({ id: Number(n), x, y })) });
    await page.waitForTimeout(30);
  };
  return { down: send('touchStart'), move: send('touchMove'), up: send('touchEnd'), taken: send('touchCancel') };
}
export const add = ([x, y]: Dot, dx: number, dy: number): Dot => [x + dx, y + dy];
