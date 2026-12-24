/** What every screen of the phone page has to pass: big enough for a finger, inside the page, and no fault for axe. */
import { expect, type Page } from '@playwright/test';
import AxeBuilder from './axe';

export async function scan(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  expect(violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
}

/** What a finger or an eye cannot use: too small, or outside the page. */
export const unusable = (page: Page) => page.getByTestId('phone').evaluate((phone) => [
  ...(phone.scrollWidth > phone.clientWidth ? ['the page is too wide'] : []),
  ...[...phone.querySelectorAll<HTMLElement>('button, input, select, textarea, summary')].filter((e) => e.checkVisibility()).flatMap((e) => {
    // A switch works on its whole line, and a number on the whole box around it.
    const b = (e.closest('.check, .field-input') ?? e).getBoundingClientRect(), text = parseFloat(getComputedStyle(e).fontSize);
    // An iPhone zooms in on anything smaller than 16 px that is typed in.
    return b.height < 44 || b.width < 44 || text < (e.matches('input, select, textarea') ? 16 : 14) || b.left < 0 || b.right > phone.clientWidth ? [`${e.textContent || e.getAttribute('aria-label')}: ${Math.round(b.width)}x${Math.round(b.height)}, ${text}px`] : [];
  }),
]);
