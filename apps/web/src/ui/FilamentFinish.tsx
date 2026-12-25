import type { FilamentColour, FilamentProduct } from '@charm-studio/catalog';
import { paint } from './MyFilaments';

export function finishLabel(p: FilamentProduct, c?: FilamentColour) {
  if (c?.translucent) return 'Translucent';
  if (/silk\+/i.test(p.name)) return 'Silk+';
  return p.finish === 'Standard' || !p.finish ? 'Basic' : p.finish.replace(' (matte)', '');
}

export function withFinish(products: readonly FilamentProduct[], finish: string) {
  if (!finish) return products;
  return products.flatMap((p) => {
    if (!p.colours.length) return finishLabel(p) === finish ? [p] : [];
    const colours = p.colours.filter((c) => finishLabel(p, c) === finish);
    return colours.length ? [colours.length === p.colours.length ? p : { ...p, colours }] : [];
  });
}

export function FinishFilter({ products, value, change }: { products: readonly FilamentProduct[]; value: string; change: (v: string) => void }) {
  const labels = new Set<string>();
  for (const p of products) {
    if (!p.colours.length) labels.add(finishLabel(p));
    for (const c of p.colours) labels.add(finishLabel(p, c));
  }
  if (value) labels.add(value);
  return <select className="filament-finish" aria-label="Finish" value={value} onChange={(e) => change(e.target.value)}>
    <option value="">All finishes</option>
    {[...labels].sort().map((label) => <option key={label}>{label}</option>)}
  </select>;
}

export function Swatch({ p, c }: { p: FilamentProduct; c: FilamentColour }) {
  return <span aria-hidden className="swatch" data-finish={finishLabel(p, c)} style={{ background: paint(c) }} />;
}

/** Under the name of a colour: its hex code, and the finish when it is a special one. */
export function colourLine(p: FilamentProduct, c: FilamentColour) {
  const finish = colourDescription(p, c);
  return [c.hex.join(' '), finish !== 'Basic' && finish].filter(Boolean).join(' · ');
}

export function colourDescription(p: FilamentProduct, c: FilamentColour) {
  return finishLabel(p, c) + (c.kind === 'gradient' ? ' · Gradient' : c.kind === 'multicolour' ? ' · Side by side' : '');
}
