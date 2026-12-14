/**
 * Design edits for stamps (schema 14): every manual tool (and later the AI) changes a copy of the
 * design, regenerates the outlines with contours `designArtwork`, and commits both through
 * `commands.setStampDesign` in one undo step. Nothing is committed when any step reports a problem.
 */
import { designArtwork } from '@charm-studio/contours';
import { stampDefaults } from '@charm-studio/defaults';
import { commands, designFromOutlines, type CookieDesign, type DesignIssue, type StampNode, type Treatment } from '@charm-studio/document';
import { newId } from '@charm-studio/core';
import { docStore } from './app';

export type DesignResult = { ok: true } | { ok: false; message: string };

const fail = (issues: { message: string }[]): DesignResult => ({ ok: false, message: issues.map((i) => i.message).join(' ') });

/** Regenerate outlines from `design` and commit them with it. */
export function commitDesign(stampId: string, design: CookieDesign, label: string): DesignResult {
  const gen = designArtwork(design);
  const errors = gen.issues.filter((i) => i.severity === 'error');
  if (errors.length) return fail(errors);
  const issues: DesignIssue[] = commands.setStampDesign(docStore, stampId, design, { label, generated: { detail: gen.detail, silhouette: gen.silhouette, detailHeights: gen.detailHeights } });
  return issues.length ? fail(issues) : { ok: true };
}

/** Turn a stamp's current outlines into separately editable pieces. */
export function makePiecesEditable(n: StampNode): DesignResult {
  const s = n.settings;
  const design = designFromOutlines(n.artwork.detail, {
    heightMm: s.detailMm, draftDeg: s.draftDeg, crownMm: stampDefaults.debossing.minTopWidthMm,
    ...(n.artwork.detailHeights ? { detailHeights: n.artwork.detailHeights } : {}),
    origin: n.artwork.source?.kind === 'svg' ? 'svg' : n.artwork.text ? 'text' : 'trace',
    silhouette: n.artwork.silhouette,
  });
  return commitDesign(n.id, design, `Make ${n.name} pieces editable`);
}

/** Copy the stamp's design, apply `edit`, and commit it. */
export function editDesign(n: StampNode, label: string, edit: (d: CookieDesign) => void): DesignResult {
  if (!n.artwork.design) return { ok: false, message: 'Make the pieces editable first.' };
  const d = structuredClone(n.artwork.design);
  edit(d);
  return commitDesign(n.id, d, label);
}

/** Give `ids` their own treatment with this height (other pieces sharing a treatment keep theirs). */
export function setPieceHeight(d: CookieDesign, ids: readonly string[], heightMm: number): void {
  const pick = new Set(ids);
  const made = new Map<string, string>();
  for (const e of d.entities) {
    if (!pick.has(e.id)) continue;
    const t = d.treatments.find((x) => x.id === e.treatmentId)!;
    if (t.heightMm === heightMm) continue;
    let id = made.get(t.id);
    if (!id) {
      const next: Treatment = { ...structuredClone(t), id: newId('t'), heightMm };
      d.treatments.push(next);
      id = next.id;
      made.set(t.id, id);
    }
    e.treatmentId = id;
  }
  // Drop treatments nothing uses any more.
  const used = new Set(d.entities.map((e) => e.treatmentId));
  d.treatments = d.treatments.filter((t) => used.has(t.id));
}

/** Fill every hole of the chosen region pieces (a traced ring becomes a solid disc). Strokes are skipped. */
export function fillPieceHoles(d: CookieDesign, ids: readonly string[]): number {
  let filled = 0;
  for (const e of d.entities) {
    if (!ids.includes(e.id) || e.kind === 'stroke' || !e.holes.length) continue;
    filled += e.holes.length;
    e.holes = [];
  }
  return filled;
}
