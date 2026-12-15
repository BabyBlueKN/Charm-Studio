/**
 * Design edits for stamps (schema 14): every manual tool (and later the AI) changes a copy of the
 * design, regenerates the outlines with contours `designArtwork`, and commits both through
 * `commands.setStampDesign` in one undo step. Nothing is committed when any step reports a problem.
 */
import { designArtwork } from '@charm-studio/contours';
import { stampDefaults } from '@charm-studio/defaults';
import { commands, designFromOutlines, type CookieDesign, type DesignIssue, type StampNode } from '@charm-studio/document';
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
  if (!n.artwork.design) return { ok: false, message: 'Press “Edit pieces separately” for this stamp first.' };
  const d = structuredClone(n.artwork.design);
  try {
    edit(d);
  } catch (e) {
    // An edit that cannot apply (pieces that do not overlap, a wall below the minimum, ...) changes nothing.
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
  return commitDesign(n.id, d, label);
}

export * from './designOps';
