/**
 * A long text in the browser's database. Chrome takes at most 133,169,152 bytes in one value. More is refused, and when that happens beside
 * another write of the same step, the whole tab crashes (measured 2026-12-29 at 135 MB). A Blob does not count towards it: 480 MB were kept
 * and read back. So a long text goes in as a Blob, and a short one stays the text it always was.
 *
 * Writing a large design as one text holds the page up: 0.7 s for 288 MB, and 1 s more to make a Blob of it. Nearly all of it are the points
 * and triangles of its models, which do not change when a part is moved or named. So each of them becomes a Blob once, in a worker, and is
 * then put together with the rest, which takes no time. The result is the same to the last byte as `serializeProject` (longText.test.ts).
 */
import { longTexts, longTextOf, MAX_PROJECT_CHARS, projectPieces, serializeProject, tooLargeToSave, type LongText, type Project } from '@charm-studio/document';

export type Stored = string | Blob;
/** From here on a design is kept as a Blob (characters). Letters outside Latin take two bytes each, so it is far from what one value can be. */
const LONGEST_TEXT = 16_000_000;
/** Never within a transaction: that ends while a Blob is read. */
export const textIn = async (s: Stored): Promise<string> => (typeof s === 'string' ? s : s.text());
export const toStore = (text: string): Stored => (text.length > LONGEST_TEXT ? new Blob([text]) : text);

/** The same for the bytes of a file: an opened model can be 300 MB. */
export type StoredBytes = ArrayBuffer | Blob;
export const bytesToStore = (data: ArrayBuffer): StoredBytes => (data.byteLength > LONGEST_TEXT ? new Blob([data]) : data);
/** Never within a transaction either. */
export const bytesIn = async (s: StoredBytes): Promise<ArrayBuffer> => (s instanceof Blob ? s.arrayBuffer() : s);
/** And for bytes that may be a part of a larger buffer: only that part goes into the Blob. */
export type StoredView = Uint8Array | Blob;
export const viewToStore = (data: Uint8Array): StoredView => (data.byteLength > LONGEST_TEXT ? new Blob([data as Uint8Array<ArrayBuffer>]) : data);
export const viewIn = async (s: StoredView): Promise<Uint8Array> => (s instanceof Blob ? new Uint8Array(await s.arrayBuffer()) : s);

/** `JSON.stringify` of a text as a Blob. The app gives it a worker; without one it is made here. */
export const longText: { write: (text: string) => Promise<Blob> } = { write: (text) => Promise.resolve(new Blob([JSON.stringify(text)])) };

/** The Blobs of models that are still there. A part that was moved or named is another node with the same text. */
interface Known { node: WeakRef<LongText['node']>; field: LongText['field']; blob: Blob }
let known: Known[] = [];
function blobOf({ node, field, text }: LongText): Blob | undefined {
  known = known.filter((k) => k.node.deref());
  const it = known.find((k) => k.field === field && k.node.deref() === node) ?? known.find((k) => { const n = k.node.deref(); return k.field === field && !!n && longTextOf(n, field) === text; });
  if (it && it.node.deref() !== node) known.push({ ...it, node: new WeakRef(node) });
  return it?.blob;
}
function joined(pieces: (string | LongText)[]): Blob | null {
  const parts = pieces.map((p) => (typeof p === 'string' ? p : blobOf(p)));
  if (parts.includes(undefined)) return null;
  const all = parts as (string | Blob)[], chars = all.reduce((n, p) => n + (typeof p === 'string' ? p.length : p.size), 0);
  if (chars > MAX_PROJECT_CHARS) throw tooLargeToSave(chars);
  return new Blob(all);
}

/** Whether a design is kept as a Blob: then `projectBlob` writes it without holding the page up. */
export const isLong = (p: Project): boolean => longTexts(p) > LONGEST_TEXT;
export async function projectBlob(p: Project): Promise<Blob> {
  const pieces = projectPieces(p);
  for (const it of pieces) {
    if (typeof it === 'string' || blobOf(it)) continue;
    const blob = await longText.write(it.text);
    known.push({ node: new WeakRef(it.node), field: it.field, blob });
  }
  return joined(pieces)!;
}
/** At once, for a page that closes: from what is known already, or else as one text. */
export const projectNow = (p: Project): Stored => (isLong(p) && joined(projectPieces(p))) || toStore(serializeProject(p));
/** The same design as the other to the last character, without writing the long texts. */
export function sameProject(a: Project, b: Project): boolean {
  const x = projectPieces(a), y = projectPieces(b);
  return x.length === y.length && x.every((p, i) => { const q = y[i]!; return typeof p === 'string' ? p === q : typeof q !== 'string' && p.text === q.text; });
}
