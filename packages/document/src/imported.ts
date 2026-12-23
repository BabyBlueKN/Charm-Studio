import type { ImportedNode } from './types';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** How much bigger or smaller than in its file an opened shape can be made. */
export const IMPORT_SCALE = { min: 1e-4, max: 1e4 } as const;
/** Largest stored solid, in base64 characters (a part with 1,200 faces needs about 150,000). */
export const MAX_IMPORTED_CHARS = 64 * 1024 * 1024;

/** Bytes as base64 text, for a project file. */
export function toBase64(bytes: Uint8Array): string {
  const native = bytes as Uint8Array & { toBase64?(): string };
  if (native.toBase64) return native.toBase64();
  let out = '';
  for (let i = 0; i < bytes.length; i += 12288) out += btoa(String.fromCharCode(...bytes.subarray(i, i + 12288)));
  return out;
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const factory = Uint8Array as typeof Uint8Array & { fromBase64?(s: string): Uint8Array<ArrayBuffer> };
  return factory.fromBase64?.(text) ?? Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

/** Structure only: whether the stored solid can be read is found out by the kernel, which says so on the part. */
export function validateImported(raw: { shape?: unknown; scale?: unknown; source?: unknown }): string | null {
  const { shape, scale, source } = raw;
  if (typeof shape !== 'string' || !shape.length || shape.length > MAX_IMPORTED_CHARS || shape.length % 4 || /[^A-Za-z0-9+/=]/.test(shape)) return 'The opened shape is damaged.';
  if (typeof scale !== 'number' || !(scale >= IMPORT_SCALE.min && scale <= IMPORT_SCALE.max)) return `An opened shape can be made ${IMPORT_SCALE.max} times bigger or smaller at most.`;
  if (!isObj(source) || typeof source.fileName !== 'string' || source.fileName.length > 260 ||
    !(source.unit === null || (typeof source.unit === 'string' && source.unit.length <= 40))) return 'The name of the opened file is damaged.';
  return null;
}

/** What a part needs to be added: everything but the fields every part has. */
export interface ImportedPart extends Pick<ImportedNode, 'shape' | 'source'> {
  name: string;
  /** Where the middle of its base goes, mm. */
  position: [number, number, number];
}
