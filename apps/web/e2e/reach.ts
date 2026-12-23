/**
 * Finds what cannot be reached or read on the screen as it is now (W-12): a control that something else lies on, a control that
 * is outside the window, words that are cut off without a way to read them, and what scrolls sideways.
 */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

export interface Fault { kind: 'covered' | 'outside' | 'empty' | 'cut' | 'spills' | 'sideways' | 'axe'; what: string; why: string }
export interface Look { name: string; width: number; height: number; text?: number }

/** Rows that are meant to be moved sideways when there is no room; the control in use is scrolled into view by the browser. */
const SIDEWAYS_OK = ['.flowbar ol', '.doc-tabs *', '.doc-tabs', '.welcome-shapes'];
/** Shown for a moment over the page, drawn in the picture, or on the far side of the cube (which can be turned). */
const PASSING = '.toasts *, .art-canvas *, .view-cube *';
/** Panels that lie over the view on purpose and close with one button: what is under them is there again after that. */
const OVER_THE_VIEW = '.app:not(.add-docked) .sidebar-left, .flow-check, .tb-dropdown, .ctx-menu, #design-assistant, .lesson-card, .parts-window.peek, .toasts';

/** All letters larger, as with the larger text of Windows and of the browser. 1 puts them back. */
export async function textSize(page: Page, scale: number): Promise<void> {
  await page.evaluate((k) => {
    const w = window as unknown as { __px?: Map<CSSStyleDeclaration, Map<string, string>> };
    const kept = (w.__px ??= new Map());
    const walk = (rules: CSSRuleList) => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule) {
          for (const name of ['font-size', 'line-height', '--fs-xs', '--fs-sm', '--fs-md', '--fs-lg', '--fs-xl']) {
            const now = r.style.getPropertyValue(name);
            const first = kept.get(r.style)?.get(name) ?? now;
            if (!/^\s*[\d.]+px\s*$/.test(first)) continue;
            if (!kept.has(r.style)) kept.set(r.style, new Map());
            kept.get(r.style)!.set(name, first);
            r.style.setProperty(name, `${parseFloat(first) * k}px`, r.style.getPropertyPriority(name));
          }
        }
        if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules);
      }
    };
    for (const s of document.styleSheets) walk(s.cssRules);
    window.dispatchEvent(new Event('resize'));
  }, scale);
}

/** The window is as wide as asked, and what moves has come to rest. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    for (let i = 0; i < 4; i++) await frame();
    await Promise.race([Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))), new Promise((r) => setTimeout(r, 1500))]);
    await frame();
  });
}

export async function reach(page: Page): Promise<Fault[]> {
  return page.evaluate(({ sideways, passing, over }) => {
    const out: { kind: Fault['kind']; what: string; why: string }[] = [];
    type Fault = { kind: 'covered' | 'outside' | 'empty' | 'cut' | 'spills' | 'sideways' | 'axe' };
    const name = (e: Element): string => {
      const own = (e as HTMLElement).dataset?.['testid'];
      const text = (e.getAttribute('aria-label') ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const cls = typeof e.className === 'string' && e.className ? `.${e.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
      const near = own ? '' : (e.parentElement?.closest<HTMLElement>('[data-testid]')?.dataset['testid'] ?? '');
      return `${own ? `#${own}` : `${near ? `#${near} ` : ''}${e.tagName.toLowerCase()}${cls}`} "${text}"`;
    };
    const visible = (e: Element) => e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('[inert]');
    const only = (e: Element) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width <= 2 || r.height <= 2 || s.clipPath === 'inset(50%)'; };
    const readers = (e: Element) => { for (let x: Element | null = e; x; x = x.parentElement) if (only(x) && getComputedStyle(x).overflow !== 'visible') return true; return false; };

    // Where everything was, to put it back; and boxes a person cannot scroll stay as they are.
    const all = [...document.querySelectorAll<HTMLElement>('body, body *')];
    const at = new Map<Element, [number, number]>();
    for (const e of all) if (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight) at.set(e, [e.scrollLeft, e.scrollTop]);
    const back = (which: (e: Element) => boolean) => { for (const [e, [x, y]] of at) if ((e.scrollLeft !== x || e.scrollTop !== y) && which(e)) { e.scrollLeft = x; e.scrollTop = y; } };
    const fixed = (e: Element) => { const s = getComputedStyle(e); return s.overflowX === 'hidden' && s.overflowY === 'hidden'; };

    // (a) every control is hit in its middle.
    const controls = 'button, input:not([type="hidden"]), select, textarea, a[href], summary, [role="button"], [role="tab"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"], [role="slider"], [role="separator"][tabindex]';
    for (const e of document.querySelectorAll<HTMLElement>(controls)) {
      if (e.matches(passing) || e.matches(':disabled') || !visible(e)) continue;
      const label = (e as HTMLInputElement).labels?.[0] ?? e.closest('label');
      let target: Element = e;
      if (only(e) || getComputedStyle(e).opacity === '0' || getComputedStyle(e).pointerEvents === 'none') { if (!label) continue; target = label; }
      if (!target.getClientRects().length) continue;
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      back(fixed);
      const hit = () => {
        const r = target.getClientRects()[0]!, x = r.left + r.width / 2, y = r.top + r.height / 2;
        return { x, y, r, found: x < 0 || y < 0 || x >= innerWidth || y >= innerHeight ? null : document.elementFromPoint(x, y) };
      };
      let h = hit();
      const ok = () => !!h.found && (target.contains(h.found) || (!!label && label.contains(h.found)));
      if (!ok()) { target.scrollIntoView({ block: 'center', inline: 'center' }); back(fixed); h = hit(); }
      if (!h.found) out.push({ kind: 'outside', what: name(e), why: `middle at ${Math.round(h.x)}, ${Math.round(h.y)} of ${innerWidth} x ${innerHeight}` });
      else if (!ok() && !(h.found.closest(over) && !target.closest(over))) out.push({ kind: 'covered', what: name(e), why: `under ${name(h.found)} at ${Math.round(h.x)}, ${Math.round(h.y)}` });
    }
    back(() => true);

    // A button shows a word, a picture or a colour.
    for (const e of document.querySelectorAll<HTMLElement>('button')) {
      if (e.matches(passing) || !visible(e) || only(e)) continue;
      const shows = [e, ...e.querySelectorAll('*')].some((x) => {
        const r = x.getBoundingClientRect(), s = getComputedStyle(x);
        if (r.width < 4 || r.height < 4 || !visible(x) || readers(x)) return false;
        return x.matches('svg, img, canvas') || [...x.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && !!n.textContent!.trim()) || s.backgroundImage !== 'none' || !/^(transparent|rgba\(.*, 0\))$/.test(s.backgroundColor);
      });
      if (!shows) out.push({ kind: 'empty', what: name(e), why: 'nothing to see in it' });
    }

    // A number that does not fit its field reads as another number.
    for (const e of document.querySelectorAll<HTMLInputElement>('input[inputmode="decimal"], input[inputmode="numeric"], input[type="number"]')) {
      if (!visible(e) || !e.clientWidth || e.scrollWidth <= e.clientWidth + 1) continue;
      out.push({ kind: 'cut', what: name(e), why: `the value "${e.value}" needs ${e.scrollWidth} px and has ${e.clientWidth}` });
    }

    /** In a bar that stays in view while the page scrolls under it. */
    const stuck = (e: Element) => { for (let x: Element | null = e; x; x = x.parentElement) if (getComputedStyle(x).position === 'sticky') return true; return false; };

    // (b) no words cut off, unless the whole text is in a tooltip.
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement!, text = n.textContent!.trim();
      if (!text || p.matches(passing) || p.closest('script, style, option, svg, textarea') || !visible(p) || readers(p)) continue;
      const told = [p, ...(function* () { for (let x = p.parentElement, i = 0; x && i < 5; x = x.parentElement, i++) yield x; })()].some((x) => (x.getAttribute('title') ?? '').includes(text));
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect(), button = p.closest('button, [role="tab"], .chip');
      if (!r.width) continue;
      // Words under a control, as a value under a button that floats over the view.
      const x0 = r.left + r.width / 2, y0 = r.top + r.height / 2, top = x0 < 0 || y0 < 0 ? null : document.elementFromPoint(x0, y0), on = top?.closest(controls);
      const scrolledOff = () => [...(function* () { for (let x: Element | null = p; x; x = x.parentElement) yield x; })()].some((x) => { const b = x.getBoundingClientRect(); return getComputedStyle(x).overflow !== 'visible' && (y0 < b.top || y0 > b.bottom || x0 < b.left || x0 > b.right); });
      if (on && !on.contains(p) && !p.contains(on) && !scrolledOff() && !stuck(on) && !p.closest('label')?.contains(on) && getComputedStyle(p).pointerEvents !== 'none' && !(on.closest(over) && !p.closest(over))) out.push({ kind: 'covered', what: `the words ${name(p)}`, why: `under ${name(on)}` });
      if (button && !told) {
        const b = button.getBoundingClientRect();
        if (r.left < b.left - 1.5 || r.right > b.right + 1.5 || r.top < b.top - 4 || r.bottom > b.bottom + 4) out.push({ kind: 'spills', what: name(button), why: `"${text.slice(0, 40)}" is ${Math.round(r.width)} x ${Math.round(r.height)} in ${Math.round(b.width)} x ${Math.round(b.height)}` });
      }
      for (let x: Element | null = p; x && x !== document.documentElement; x = x.parentElement) {
        const s = getComputedStyle(x), b = x.getBoundingClientRect();
        const cutX = ['hidden', 'clip'].includes(s.overflowX) && (r.right > b.right + 1.5 || r.left < b.left - 1.5);
        const cutY = ['hidden', 'clip'].includes(s.overflowY) && (r.bottom > b.bottom + 4 || r.top < b.top - 4);
        if ((cutX || cutY) && !told) { out.push({ kind: 'cut', what: name(p), why: `"${text.slice(0, 40)}" by ${name(x).slice(0, 60)}: ${cutX ? `${Math.round(Math.max(r.right - b.right, b.left - r.left))} px sideways` : `${Math.round(Math.max(r.bottom - b.bottom, b.top - r.top))} px in height`}` }); break; }
        if (['auto', 'scroll'].includes(s.overflowX) || ['auto', 'scroll'].includes(s.overflowY) || s.position === 'fixed') break;
      }
    }

    // (c) nothing scrolls sideways that should not.
    const page = document.documentElement;
    if (page.scrollWidth > innerWidth) out.push({ kind: 'sideways', what: 'the whole page', why: `${page.scrollWidth} in ${innerWidth}` });
    for (const e of all) {
      if (!['auto', 'scroll'].includes(getComputedStyle(e).overflowX) || e.scrollWidth <= e.clientWidth + 1 || !visible(e) || e.matches('textarea, input, pre') || sideways.some((s) => e.matches(s))) continue;
      out.push({ kind: 'sideways', what: name(e), why: `${e.scrollWidth} in ${e.clientWidth}` });
    }
    return out;
  }, { sideways: SIDEWAYS_OK, passing: PASSING, over: OVER_THE_VIEW });
}

export async function axe(page: Page): Promise<Fault[]> {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  return r.violations.flatMap((v) => v.nodes.map((n) => ({ kind: 'axe' as const, what: n.target.join(' '), why: `${v.id}: ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 160)}` })));
}
