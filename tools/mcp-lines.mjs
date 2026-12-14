// Bound the retained bytes before decoding. Discard an entire oversized frame,
// then resume at the next newline. Null means one invalid JSON-RPC request.
export async function* mcpLines(input, limit = 128 * 1024) {
  const buffer = Buffer.alloc(limit);
  let size = 0, oversized = false;
  for await (const chunk of input) {
    let start = 0;
    while (start < chunk.length) {
      const at = chunk.indexOf(10, start);
      const end = at < 0 ? chunk.length : at;
      if (size + end - start > limit) oversized = true;
      if (!oversized) size += chunk.copy(buffer, size, start, end);
      if (at < 0) break;
      yield oversized ? null : buffer.toString('utf8', 0, size);
      oversized = false;
      size = 0;
      start = at + 1;
    }
  }
  if (oversized || size) yield oversized ? null : buffer.toString('utf8', 0, size);
}
