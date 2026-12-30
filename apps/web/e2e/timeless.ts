import { expect } from '@playwright/test';

/** Without the hour in which the archive was written, which is all that two savings of the same differ in. */
export function timeless(bytes: Buffer): Buffer {
  const b = Buffer.from(bytes), end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let at = b.readUInt32LE(end + 16);
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    expect(b.readUInt32LE(at)).toBe(0x02014b50);
    b.fill(0, at + 12, at + 16);
    const local = b.readUInt32LE(at + 42);
    b.fill(0, local + 10, local + 14);
    at += 46 + b.readUInt16LE(at + 28) + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
  }
  return b;
}
