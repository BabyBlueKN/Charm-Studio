/** How many points a picture has, from the first bytes of its file (W-71): known before it is opened, since a small file can be a picture that no phone has room for. Pure. */
export interface Size { width: number; height: number }

const at = (b: Uint8Array, i: number, text: string): boolean => [...text].every((c, k) => b[i + k] === c.charCodeAt(0));
/** Null: it is not a kind that is known here, or not whole. */
export function sizeOf(b: Uint8Array): Size | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), size = (width: number, height: number): Size | null => (width > 0 && height > 0 ? { width, height } : null);
  try {
    if (at(b, 1, 'PNG') && at(b, 12, 'IHDR')) return size(v.getUint32(16), v.getUint32(20));
    if (at(b, 0, 'GIF8')) return size(v.getUint16(6, true), v.getUint16(8, true));
    if (at(b, 0, 'BM')) return size(Math.abs(v.getInt32(18, true)), Math.abs(v.getInt32(22, true)));
    if (at(b, 0, 'RIFF') && at(b, 8, 'WEBP')) {
      if (at(b, 12, 'VP8X')) return size(1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(26, true) >>> 8));
      if (at(b, 12, 'VP8L')) { const n = v.getUint32(21, true); return size(1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)); }
      if (at(b, 12, 'VP8 ')) return size(v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff);
      return null;
    }
    if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; ;) {
        while (b[i] === 0xff && b[i + 1] === 0xff) i++;
        const m = b[i + 1]!;
        if (b[i] !== 0xff) return null;
        // The frame: its height comes first.
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return size(v.getUint16(i + 7), v.getUint16(i + 5));
        i += 2 + v.getUint16(i + 2);
      }
    }
    // HEIC and AVIF: the largest of the pictures in it, of which some are only its pieces.
    if (at(b, 4, 'ftyp')) {
      let most: Size | null = null;
      for (let i = 8; i + 16 <= b.length; i++) if (b[i] === 0x69 && at(b, i, 'ispe')) { const s = size(v.getUint32(i + 8), v.getUint32(i + 12)); if (s && (!most || s.width * s.height > most.width * most.height)) most = s; }
      return most;
    }
  } catch { /* It ends before that. */ }
  return null;
}
