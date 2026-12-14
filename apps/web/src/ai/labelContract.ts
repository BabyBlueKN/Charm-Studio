/**
 * Contract for AI feature labelling of a relief draft. Shared by the browser and the local preview
 * server, so it has no dependencies. The model only names features and proposes one treatment role
 * per feature; the editor turns accepted rows into the same pure draft edits the manual controls use,
 * and commits them with the shared revisioned relief command after the person reviews them.
 */

export const labelToolName = 'label_features';
export const LABEL_ROLES = ['primary', 'transfer', 'exclude', 'keep'] as const;
export type LabelRole = (typeof LABEL_ROLES)[number];
export const LABEL_CONFIDENCE = ['low', 'medium', 'high'] as const;
export type LabelConfidence = (typeof LABEL_CONFIDENCE)[number];
/** Most features one request may describe; larger drafts need fragments merged or excluded first. */
export const MAX_LABEL_FEATURES = 150;
export const MAX_LABEL_LENGTH = 40;
export const MAX_REASON_LENGTH = 160;
/** Largest picture accepted by the server, as a data URL. */
export const MAX_PICTURE_CHARS = 1_500_000;

export interface LabelRow {
  /** One-based feature number, as in the summary and the numbered map. */
  feature: number;
  label: string;
  role: LabelRole;
  confidence: LabelConfidence;
  reason: string;
}
export interface LabelProposal { rows: LabelRow[]; notes: string }

export const labelInstructions = [
  'You label the features of a traced picture for a multi-level cookie stamp. Each feature is one closed region of one traced colour.',
  'Coordinates are millimetres on the readable impression, X right and Y up. "inside" names the smallest feature that encloses this one.',
  'Roles: primary = raised relief that presses the main character-defining lines and outlines into the dough;',
  'transfer = a hollow cavity filled with coloured fondant, for solid colour patches large enough to fill (for example eyes, noses, buttons, faces, horns, hooves, shoes);',
  'exclude = leave out of the stamp: shading, highlights, shadows, soft colour patches such as blush, background objects, texture, tiny decorations and stitching too small or too busy to press cleanly;',
  'keep = leave the current treatment unchanged.',
  'Name each feature with a short plain noun phrase (e.g. "left eye", "body outline"). Give confidence low when the evidence is unclear.',
  'Label every listed feature exactly once. Call the label_features tool once with all rows; use notes for anything the person should check.',
  'Never claim that changes were applied or that the stamp will print or transfer correctly.',
].join(' ');

export function labelSchema() {
  return {
    type: 'object', additionalProperties: false, required: ['features', 'notes'],
    properties: {
      features: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['feature', 'label', 'role', 'confidence', 'reason'],
          properties: {
            feature: { type: 'integer', description: 'Feature number from the summary' },
            label: { type: 'string', description: 'Short name, at most 40 characters' },
            role: { type: 'string', enum: [...LABEL_ROLES] },
            confidence: { type: 'string', enum: [...LABEL_CONFIDENCE] },
            reason: { type: 'string', description: 'One short sentence, at most 160 characters' },
          },
        },
      },
      notes: { type: 'string' },
    },
  };
}

const plain = (s: string) => s.replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim();

/**
 * Validate a model's tool input against the draft it described (`count` features). Rejects unknown,
 * duplicate or non-integer feature numbers, unknown roles and empty labels; trims over-long text.
 */
export function parseLabels(input: unknown, count: number): LabelProposal {
  if (!input || typeof input !== 'object' || !('features' in input) || !Array.isArray(input.features))
    throw new Error('Invalid labelling reply');
  const rows: LabelRow[] = [];
  const seen = new Set<number>();
  for (const r of input.features as unknown[]) {
    if (!r || typeof r !== 'object') throw new Error('Invalid labelling row');
    const { feature, label, role, confidence, reason } = r as Record<string, unknown>;
    if (!Number.isSafeInteger(feature) || (feature as number) < 1 || (feature as number) > count) throw new Error(`Unknown feature ${String(feature)}`);
    if (seen.has(feature as number)) throw new Error(`Feature ${feature} labelled twice`);
    if (!LABEL_ROLES.includes(role as LabelRole)) throw new Error(`Unknown role for feature ${feature}`);
    if (!LABEL_CONFIDENCE.includes(confidence as LabelConfidence)) throw new Error(`Unknown confidence for feature ${feature}`);
    if (typeof label !== 'string' || !plain(label)) throw new Error(`Feature ${feature} has no name`);
    if (typeof reason !== 'string') throw new Error(`Feature ${feature} has no reason`);
    seen.add(feature as number);
    rows.push({ feature: feature as number, label: plain(label).slice(0, MAX_LABEL_LENGTH), role: role as LabelRole,
      confidence: confidence as LabelConfidence, reason: plain(reason).slice(0, MAX_REASON_LENGTH) });
  }
  if (!rows.length) throw new Error('The reply labelled no features');
  const notes = 'notes' in input && typeof input.notes === 'string' ? plain(input.notes).slice(0, 600) : '';
  return { rows: rows.sort((a, b) => a.feature - b.feature), notes };
}

/** A PNG or JPEG data URL within the size limit; anything else is refused. */
export function validPicture(picture: unknown): picture is string {
  return typeof picture === 'string' && picture.length <= MAX_PICTURE_CHARS && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(picture);
}
