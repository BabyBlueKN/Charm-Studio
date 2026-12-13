/**
 * Decorating views of a relief draft: the treatment view, a relief-height map and the Fondant
 * Transfer Map, plus a printable fondant filling guide. Everything here is drawn from the draft's
 * own entities and treatments; transfer capacities come only from a whole-design kernel preview
 * that passed. None of it predicts fondant behaviour, adhesion or transfer success.
 */
import { ringArea } from '@charm-studio/contours';
import type { ReliefArtwork, ReliefEntity, ReliefPreview, Treatment } from '@charm-studio/document';

export type MapMode = 'treatment' | 'height' | 'fondant';

/** Treatment fills shared by the 2D view, its legend and the 3D preview. */
export const MODE_FILL: Record<Treatment['mode'], string> = { raised: '#4f8cff', hollow: '#f2994a', recessed: '#9b51e0' };
/** Ordinal blue ramp for heights, light to dark (no step lighter than 250 on a light surface). */
const HEIGHT_RAMP = ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96', '#0e3d7e'];
/** Below the backing: the opposite pole of the blue/red diverging pair. */
const RECESSED_FILL = '#ec4647';
const INK = '#1d2330';

export interface FeaturePaint {
  fill: string;
  fillOpacity: number;
  /** Line colour drawn even when not selected (line art in the fondant map). */
  outline?: string;
  /** Tooltip detail after the feature's name. */
  detail: string;
}
export interface LegendEntry { swatch: string; label: string; outline?: boolean }

const fmt = (mm: number) => `${Number(mm.toFixed(2))} mm`;

/** Signed crown height: above the backing for raised and hollow rims, below it for recessed pockets. */
export function signedHeight(t: Treatment): number {
  return t.mode === 'recessed' ? -t.heightMm : t.heightMm;
}

/** Fill, tooltip and legend for every included feature in one map mode (excluded features are drawn by the caller). */
export function paintFeatures(draft: ReliefArtwork, mode: MapMode): { paint: Map<string, FeaturePaint>; legend: LegendEntry[] } {
  const byId = new Map(draft.treatments.map((t) => [t.id, t]));
  const included = draft.entities.filter((e) => !e.excluded && byId.has(e.treatmentId));
  const paint = new Map<string, FeaturePaint>();
  const legend: LegendEntry[] = [];
  if (mode === 'treatment') {
    for (const e of included) {
      const t = byId.get(e.treatmentId)!;
      paint.set(e.id, { fill: MODE_FILL[t.mode], fillOpacity: 0.75, detail: `${t.mode} ${fmt(t.heightMm)}` });
    }
    legend.push({ swatch: MODE_FILL.raised, label: 'Raised' }, { swatch: MODE_FILL.hollow, label: 'Hollow transfer' }, { swatch: MODE_FILL.recessed, label: 'Recessed' });
    return { paint, legend };
  }
  if (mode === 'height') {
    const used = [...new Set(included.map((e) => signedHeight(byId.get(e.treatmentId)!)))].sort((a, b) => a - b);
    const up = used.filter((h) => h > 0);
    const colour = (h: number) => {
      if (h < 0) return RECESSED_FILL;
      const i = up.indexOf(h);
      // Spread the used heights over the ramp; one height takes the middle step.
      return HEIGHT_RAMP[up.length === 1 ? 2 : Math.round((i * (HEIGHT_RAMP.length - 1)) / (up.length - 1))]!;
    };
    for (const e of included) {
      const t = byId.get(e.treatmentId)!, h = signedHeight(t);
      paint.set(e.id, { fill: colour(h), fillOpacity: 1,
        detail: h < 0 ? `pocket ${fmt(t.heightMm)} below the backing` : t.mode === 'hollow' ? `rim ${fmt(h)}, cavity floor at the backing` : `crown ${fmt(h)} above the backing` });
    }
    for (const h of used) legend.push({ swatch: colour(h), label: h < 0 ? `${fmt(-h)} pocket` : fmt(h) });
    return { paint, legend };
  }
  const fills = new Map<string, number>();
  for (const e of included) {
    const t = byId.get(e.treatmentId)!;
    if (t.transfer) {
      paint.set(e.id, { fill: t.transfer.colour, fillOpacity: 1, outline: INK, detail: `fondant ${t.transfer.colour}, ${fmt(t.transfer.fillThicknessMm)} thick` });
      fills.set(t.transfer.colour, (fills.get(t.transfer.colour) ?? 0) + 1);
    } else paint.set(e.id, { fill: 'none', fillOpacity: 0, outline: INK, detail: `${t.mode} line, no fondant` });
  }
  for (const [c, n] of fills) legend.push({ swatch: c, label: `${c} · ${n} cavit${n === 1 ? 'y' : 'ies'}` });
  legend.push({ swatch: 'none', label: 'Impression line, no fondant', outline: true });
  return { paint, legend };
}

export interface FondantColour {
  colour: string;
  fillThicknessMm: number;
  features: { id: string; label: string; areaMm2: number; capacityMm3?: number }[];
  /** Crown outline area of the cavities (before the rim inset). */
  areaMm2: number;
  /** Total cavity capacity from the kernel, only when the whole design passed. */
  capacityMm3?: number;
}

const area = (e: ReliefEntity) => Math.abs(ringArea(e.outer.segments.map((s) => s.start)))
  - e.holes.reduce((t, h) => t + Math.abs(ringArea(h.segments.map((s) => s.start))), 0);

/**
 * Per fondant colour: the cavities, their outline area and, when a whole-design preview passed and
 * covers every cavity, the kernel's capacity. Labels come from the caller (tree labels).
 */
export function fondantSummary(draft: ReliefArtwork, labels: ReadonlyMap<string, string>, preview: ReliefPreview | null): FondantColour[] {
  const byId = new Map(draft.treatments.map((t) => [t.id, t]));
  const valid = preview && !preview.issues.length ? new Map(preview.contacts.map((c) => [c.entityId, c.transfer?.capacityMm3])) : null;
  const out = new Map<string, FondantColour>();
  for (const e of draft.entities) {
    const t = byId.get(e.treatmentId);
    if (e.excluded || !t?.transfer) continue;
    const key = t.transfer.colour.toLowerCase();
    const row = out.get(key) ?? { colour: key, fillThicknessMm: t.transfer.fillThicknessMm, features: [], areaMm2: 0 };
    const cap = valid?.get(e.id);
    row.features.push({ id: e.id, label: labels.get(e.id) ?? e.id, areaMm2: area(e), ...(cap !== undefined ? { capacityMm3: cap } : {}) });
    row.areaMm2 += area(e);
    out.set(key, row);
  }
  for (const row of out.values())
    if (row.features.every((f) => f.capacityMm3 !== undefined)) row.capacityMm3 = row.features.reduce((t, f) => t + f.capacityMm3!, 0);
  return [...out.values()].sort((a, b) => b.areaMm2 - a.areaMm2);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** SVG of the Fondant Transfer Map, readable side (as the cookie impression reads). */
export function fondantSvg(draft: ReliefArtwork, widthPx = 480): string {
  const { paint } = paintFeatures(draft, 'fondant');
  const pts = draft.entities.filter((e) => paint.has(e.id)).flatMap((e) => e.outer.segments.map((s) => s.start));
  if (!pts.length) return '';
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = Math.max(1, (x1 - x0) * 0.03);
  const w = x1 - x0 + 2 * pad, h = y1 - y0 + 2 * pad;
  const paths = draft.entities.filter((e) => paint.has(e.id)).map((e) => {
    const p = paint.get(e.id)!;
    const d = [e.outer, ...e.holes].map((c) => 'M' + c.segments.map((s) => `${s.start[0]},${s.start[1]}`).join('L') + 'Z').join('');
    return `<path d="${d}" fill-rule="evenodd" fill="${esc(p.fill)}" stroke="${p.outline ?? 'none'}" stroke-width="${(w / widthPx).toFixed(4)}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${Math.round((widthPx * h) / w)}" viewBox="${x0 - pad} ${-y1 - pad} ${w} ${h}" role="img" aria-label="Fondant Transfer Map"><g transform="scale(1,-1)">${paths}</g></svg>`;
}

/** A self-contained, printable fondant filling guide. */
export function fondantGuideHtml(o: { title: string; draft: ReliefArtwork; summary: FondantColour[]; date: string; travelMm: number }): string {
  const rows = o.summary.map((c) => `<tr><td><span class="sw" style="background:${esc(c.colour)}"></span>${esc(c.colour)}</td><td>${fmt(c.fillThicknessMm)}</td>
    <td>${c.features.length}</td><td>${c.areaMm2.toFixed(1)} mm²</td><td>${c.capacityMm3 !== undefined ? `${c.capacityMm3.toFixed(1)} mm³` : 'not computed'}</td>
    <td>${c.features.map((f) => esc(f.label)).join(', ')}</td></tr>`).join('');
  const computed = o.summary.length > 0 && o.summary.every((c) => c.capacityMm3 !== undefined);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(o.title)}: fondant filling guide</title>
<style>body{font:14px/1.45 system-ui,sans-serif;color:#1d2330;margin:24px;max-width:780px}h1{font-size:20px;margin:0 0 4px}
table{border-collapse:collapse;width:100%;margin:12px 0}th,td{border-bottom:1px solid #d5d9e0;padding:6px 8px;text-align:left;vertical-align:top}
.sw{display:inline-block;width:14px;height:14px;border:1px solid #1d2330;margin-right:6px;vertical-align:-2px}.note{color:#4a5263;font-size:12px}
ol li{margin:4px 0}@media print{body{margin:10mm}}</style></head><body>
<h1>${esc(o.title)}: fondant filling guide</h1><p class="note">${esc(o.date)} · readable side, as the impression appears on the cookie</p>
${fondantSvg(o.draft)}
<table><thead><tr><th>Fondant</th><th>Sheet thickness</th><th>Cavities</th><th>Outline area</th><th>Cavity capacity</th><th>Regions</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No transfer cavities in this design.</td></tr>'}</tbody></table>
<h2 style="font-size:16px">Suggested procedure (untested)</h2>
<ol><li>Roll each fondant colour to its sheet thickness. Suggested prefill order: the colours above, largest area first.</li>
<li>Prefill every cavity of the stamp with its colour, flush with the cavity rim. Remove the excess from the rims and from the impression lines.</li>
<li>Apply a suitable edible adhesive to the exposed fondant surface.</li>
<li>Press to controlled contact: nominal travel ${fmt(o.travelMm)} from first contact. Withdraw the stamp straight up.</li></ol>
<p class="note">None of these steps or settings has been physically tested for this design; filling, release and transfer need real trials. Confirm that every material and adhesive is suitable for food contact independently: nothing here establishes it. Decorating colours do not change any print filament.</p>
<p class="note">${computed ? 'Capacities are the geometry engine’s nominal cavity volumes for this design.' : 'Cavity capacities are not computed: the whole-design geometry check has not passed for this draft.'}
Outline areas are measured on the drawn crown outline, before the rim. This is a geometric guide only: it does not predict how fondant fills, sticks, releases or transfers. The design is an experimental draft and is not approved for manufacture.</p>
</body></html>`;
}
