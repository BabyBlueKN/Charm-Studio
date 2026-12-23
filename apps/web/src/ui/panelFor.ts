/** Which panel the properties show. The smallest thing that is chosen wins: a side or a piece before its part (W-14). */
import type { SceneNode } from '@charm-studio/document';

export type NodeKind = SceneNode['kind'];
export type PanelKind = 'none' | 'several' | 'pieces' | 'face' | 'cut' | 'part';
export interface PanelInput {
  /** The chosen parts that exist. */
  parts: readonly Pick<SceneNode, 'id' | 'kind'>[];
  /** Chosen pieces of the chosen stamp's picture. */
  pieces: number;
  /** The part a side was chosen on. */
  faceOf?: string | null;
  splitter?: boolean;
  cutting?: boolean;
}

export function panelFor({ parts, pieces, faceOf, splitter = false, cutting = false }: PanelInput): PanelKind {
  if (!parts.length) return 'none';
  if (parts.length > 1) return 'several';
  const [n] = parts;
  if (splitter) return cutting ? 'cut' : 'part';
  if (n!.kind === 'stamp' && pieces > 0) return 'pieces';
  return faceOf === n!.id ? 'face' : 'part';
}

/** Only parts a person shapes can be solid or a hole; those of a cookie set and opened 3D models never are. */
export const canBeHole = (parts: readonly Pick<SceneNode, 'kind'>[]): boolean => parts.every((n) => !['stamp', 'cutter', 'handle', 'mesh'].includes(n.kind));
