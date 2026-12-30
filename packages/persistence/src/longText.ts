/**
 * A long text in the browser's database. Chrome takes at most 133,169,152 bytes in one value. More is refused, and when that happens beside
 * another write of the same step, the whole tab crashes (measured 2026-12-29 at 135 MB). A Blob does not count towards it: 480 MB were kept
 * and read back. So a long text goes in as a Blob, and a short one stays the text it always was.
 */
export type Stored = string | Blob;
/** Letters outside Latin take two bytes each, so this is less than half of what one value can be. */
const LONGEST_TEXT = 60_000_000;
export const toStore = (text: string): Stored => (text.length > LONGEST_TEXT ? new Blob([text]) : text);
/** Never within a transaction: that ends while a Blob is read. */
export const textIn = async (s: Stored): Promise<string> => (typeof s === 'string' ? s : s.text());
