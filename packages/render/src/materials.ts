/**
 * Surface appearance of printed filaments for the viewport. Plain data (no Three.js) so it can be
 * tested and used anywhere. Values are visual approximations, not measured optical properties.
 */
export type MaterialFinish = 'basic' | 'matte' | 'silk' | 'glossy' | 'translucent' | 'metal' | 'sparkle' | 'carbon' | 'wood' | 'glow' | 'marble';

export interface FinishParams {
  label: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  /** Fabric-like sheen (silk filaments). */
  sheen: number;
  /** Light passing through (translucent filaments); photorealistic mode only. */
  transmission: number;
  /** Opacity used instead of transmission in the fast modes. */
  opacity: number;
}

export const FINISHES: Record<MaterialFinish, FinishParams> = {
  basic: { label: 'Standard', roughness: 0.48, metalness: 0, clearcoat: 0.15, clearcoatRoughness: 0.45, sheen: 0, transmission: 0, opacity: 1 },
  matte: { label: 'Matte', roughness: 0.9, metalness: 0, clearcoat: 0, clearcoatRoughness: 1, sheen: 0, transmission: 0, opacity: 1 },
  silk: { label: 'Silk', roughness: 0.28, metalness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.2, sheen: 0.6, transmission: 0, opacity: 1 },
  glossy: { label: 'Glossy', roughness: 0.22, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12, sheen: 0, transmission: 0, opacity: 1 },
  translucent: { label: 'Translucent', roughness: 0.25, metalness: 0, clearcoat: 0.4, clearcoatRoughness: 0.15, sheen: 0, transmission: 0.65, opacity: 0.75 },
  metal: { label: 'Metallic', roughness: 0.38, metalness: 0.7, clearcoat: 0.1, clearcoatRoughness: 0.4, sheen: 0, transmission: 0, opacity: 1 },
  sparkle: { label: 'Sparkle', roughness: 0.4, metalness: 0.25, clearcoat: 0.35, clearcoatRoughness: 0.25, sheen: 0, transmission: 0, opacity: 1 },
  carbon: { label: 'Carbon fibre', roughness: 0.75, metalness: 0.05, clearcoat: 0, clearcoatRoughness: 1, sheen: 0.2, transmission: 0, opacity: 1 },
  glow: { label: 'Glow', roughness: 0.6, metalness: 0, clearcoat: 0, clearcoatRoughness: 1, sheen: 0, transmission: 0, opacity: 1 },
  marble: { label: 'Marble', roughness: 0.85, metalness: 0, clearcoat: 0, clearcoatRoughness: 1, sheen: 0, transmission: 0, opacity: 1 },
  wood: { label: 'Wood', roughness: 0.82, metalness: 0, clearcoat: 0, clearcoatRoughness: 1, sheen: 0.15, transmission: 0, opacity: 1 },
};

/**
 * Finish of a filament from its material type and product name (e.g. "PLA", "Bambu PLA Silk+").
 * Unknown names get the standard finish; PETG is glossy unless the name says otherwise.
 */
export function finishFromFilament(type: string, name: string): MaterialFinish {
  const n = name.toLowerCase();
  const t = type.toLowerCase();
  if (/translucent|transparent|\bclear\b/.test(n)) return 'translucent';
  if (/silk/.test(n)) return 'silk';
  if (/metal/.test(n)) return 'metal';
  if (/-cf\b|carbon|\bcf\b/.test(n) || /-cf\b/.test(t)) return 'carbon';
  if (/glow|luminous/.test(n)) return 'glow';
  if (/marble/.test(n)) return 'marble';
  if (/matte|aero/.test(n)) return 'matte';
  if (/wood/.test(n)) return 'wood';
  if (/sparkle|galaxy|glitter/.test(n)) return 'sparkle';
  if (/petg/.test(t) || /petg/.test(n)) return 'glossy';
  return 'basic';
}
