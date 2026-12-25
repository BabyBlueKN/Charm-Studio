/** W-15: the visual system stays one system — colours are tokens, and every token exists in both themes. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const tokensCss = read('../workspace.css');
const structure = read('../styles.css');
const components = ['visual', 'welcome', 'studio', 'properties', 'finish'].map((f) => read(`./${f}.css`)).join('\n');
const COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\(/i;
const block = (selector: string) => {
  const at = tokensCss.indexOf(selector + ' {');
  return tokensCss.slice(at, tokensCss.indexOf('}', at));
};
const defined = (css: string) => new Map([...css.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!]));

describe('visual system', () => {
  it('writes colours only as tokens', () => {
    const rules = tokensCss.replace(block(':root'), '').replace(block(":root[data-theme='dark']"), '');
    for (const [name, css] of [['styles.css', structure], ['ui/*.css', components], ['workspace.css rules', rules]] as const)
      expect(css.split('\n').filter((l) => COLOUR.test(l)), name).toEqual([]);
  });

  it('uses no token that is not defined', () => {
    const all = tokensCss + structure + components;
    const known = defined(all);
    // Set from React: panel widths and the split position.
    const inline = ['--left-w', '--right-w', '--split', '--list-h', '--over', '--hint-over'];
    const used = [...new Set([...all.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!))];
    expect(used.filter((t) => !known.has(t) && !inline.includes(t))).toEqual([]);
  });

  it('gives every colour token a dark value, except the ones meant to be the same', () => {
    const light = defined(block(':root'));
    const dark = defined(block(":root[data-theme='dark']"));
    const same = [...light].filter(([k, v]) => COLOUR.test(v) && !dark.has(k)).map(([k]) => k);
    // The cookie itself and the brand mark keep their colours in both themes.
    expect(same.sort()).toEqual(['--brand-2', '--cookie-dough', '--cookie-line', '--cookie-lip', '--cookie-wall']);
  });
});
