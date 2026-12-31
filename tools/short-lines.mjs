/**
 * The lines of a stream, none longer than `most` bytes. A longer one is null, given as soon as it is too long:
 * the rest of it is let go as it comes, so it never fills the memory.
 * @param {AsyncIterable<Uint8Array> | Iterable<Uint8Array>} input
 * @param {number} most
 * @returns {AsyncGenerator<string | null>}
 */
export async function* shortLines(input, most) {
  let kept = [], size = 0, over = false;
  const line = () => Buffer.concat(kept).toString('utf8').replace(/\r$/, '');
  for await (const chunk of input) {
    for (let from = 0; from < chunk.length;) {
      const end = chunk.indexOf(10, from), to = end < 0 ? chunk.length : end;
      if (!over && size + to - from > most) { over = true; kept = []; yield null; }
      if (!over) { kept.push(chunk.subarray(from, to)); size += to - from; }
      if (end >= 0) {
        if (!over) yield line();
        kept = []; size = 0; over = false;
      }
      from = to + 1;
    }
  }
  if (size && !over) yield line();
}
