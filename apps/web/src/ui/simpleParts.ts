/**
 * What simple mode says about a part: its plain name, and which settings were changed from what a
 * new part starts with. Simple mode hides most settings but never hides that one was changed
 * (docs/design/FRIENDLY_UI.md, "Two modes"). Read only: nothing here edits a document.
 */
import { isTwistLock, lockParts } from '@charm-studio/defaults';
import {
  BACKING_SHAPE_NAMES, defaultCutterSettings, defaultHandleSettings, handleSize, isPiece, stampHandleSize, primitiveDefs, profileBounds, stampSettingsForMount,
  type DesignEntity, type SceneNode, type StampNode,
} from '@charm-studio/document';
import { designBounds } from '../state/designOps';
import { fmt } from './expr';

/** What a part is, in words a baker uses. */
export function plainKind(n: SceneNode): string {
  switch (n.kind) {
    case 'stamp': return 'Stamp';
    case 'cutter': return 'Cookie cutter';
    case 'handle': return 'Handle';
    case 'lockPart': return lockParts.find((p) => p.id === n.part)!.name;
    case 'text': return 'Words';
    case 'profile': return 'Shape';
    case 'primitive': return primitiveDefs[n.primitive].label;
    case 'group': return isPiece(n) ? 'Cut piece' : 'Parts kept together';
    case 'mechanical': return n.part.type === 'post' ? (n.part.hole.type === 'through' ? 'Spacer' : 'Screw post') : n.part.type === 'knob' ? 'Knob' : n.part.type === 'hinge' ? 'Hinge' : n.part.type === 'gear' ? (n.part.form === 'wheel' ? 'Gear' : n.part.form === 'ring' ? 'Ring gear' : 'Toothed bar') : n.part.type === 'bolt' ? (n.part.head === 'none' ? 'Threaded rod' : 'Bolt') : n.part.type === 'nut' ? 'Nut' : 'Washer';
    default: return 'Part';
  }
}

/** One line on what the part does. */
export function plainPurpose(n: SceneNode): string | null {
  if (n.kind === 'stamp') return n.settings.mode === 'emboss' ? 'Makes the picture stand out on the cookie' : 'Presses the picture into the cookie';
  if (n.kind === 'cutter') return 'Cuts the cookie shape out of the dough';
  if (n.kind === 'handle') return 'Holds the stamp while you press';
  if (n.kind === 'lockPart') return 'Part of the lock that holds the stamp in its cutter';
  return null;
}

/** A piece's name as shown: its own, with a capital, or its number. */
export function pieceName(e: DesignEntity, i: number): string {
  const name = e.name?.trim();
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : `Piece ${i + 1}`;
}

/** The cookie shape's own longest side (mm), before what the stamp adds around it. */
export function artworkLongest(n: StampNode): number {
  const b = (n.artwork.design && designBounds(n.artwork.design)) ?? profileBounds(n.artwork.silhouette, 1);
  return Math.max(b.max[0]! - b.min[0]!, b.max[1]! - b.min[1]!);
}

/** The one depth every built piece shares, or the smallest and largest when they differ. */
export function pictureDepth(n: StampNode): { min: number; max: number } {
  const d = n.artwork.design;
  const of = new Map(d?.treatments.map((t) => [t.id, t.heightMm]));
  const all = (d?.entities ?? []).filter((e) => !e.excluded).map((e) => of.get(e.treatmentId)).filter((h): h is number => h !== undefined);
  return all.length ? { min: Math.min(...all), max: Math.max(...all) } : { min: n.settings.detailMm, max: n.settings.detailMm };
}

/** The stamp thickness the handle and the picture need together, from the stamp's own limits. */
export function neededThickness(n: StampNode): number {
  const s = n.settings;
  const need = (s.mode === 'emboss' ? pictureDepth(n).max : 0) + (s.recess.enabled ? s.recess.depthMm : 0) + s.minRemainingMm;
  return Math.ceil(need * 10 - 1e-6) / 10;
}

const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

/** Settings simple mode does not show up front that are not what a new part starts with. */
export function changedSettings(n: SceneNode, len: (mm: number) => string = (mm) => `${fmt(mm)} mm`): string[] {
  const out: string[] = [];
  const t = n.transform;
  if (n.kind === 'stamp') {
    const s = n.settings;
    const d = stampSettingsForMount(s.mode, !s.recess.enabled ? 'none' : isTwistLock(s.standard) ? 'lock' : 'pin', s.standard, stampHandleSize(s));
    if (s.backingMm !== d.backingMm) out.push(`stamp thickness ${len(s.backingMm)}`);
    if (s.mirror !== d.mirror) out.push('picture not flipped');
    if (s.backing.shape !== d.backing.shape) out.push(`stamp shape ${BACKING_SHAPE_NAMES[s.backing.shape].toLowerCase()}`);
    if (s.filletAuto !== d.filletAuto || s.filletMm !== d.filletMm) out.push('rounding around the picture');
    if (s.backingClearanceMm !== d.backingClearanceMm) out.push(`stamp edge ${len(s.backingClearanceMm)}`);
    if (s.minFaceWallMm !== d.minFaceWallMm || s.minRemainingMm !== d.minRemainingMm) out.push('thinnest walls allowed');
    if (s.recess.enabled && differs(s.recess, d.recess)) out.push(s.recess.manual ? 'handle position' : 'handle fit');
  } else if (n.kind === 'cutter') {
    const s = n.settings, d = defaultCutterSettings(s.standard);
    if (s.clearanceMm !== d.clearanceMm) out.push(`gap around the stamp ${len(s.clearanceMm)}`);
    if (s.cuttingEdgeMm !== d.cuttingEdgeMm || s.baseWallMm !== d.baseWallMm) out.push('wall thickness');
    if (s.lipExtensionMm !== d.lipExtensionMm || s.lipHeightMm !== d.lipHeightMm || s.lipFlangeMm !== d.lipFlangeMm || s.lipFilletMm !== d.lipFilletMm) out.push('rim size');
  } else if (n.kind === 'handle' && differs(n.settings, defaultHandleSettings(n.settings.standard, handleSize(n.settings)))) out.push('handle size and shape');
  if (t.rotation.some((r) => r !== 0)) out.push('turned');
  if (t.mirror.some(Boolean)) out.push('mirrored');
  return out;
}
