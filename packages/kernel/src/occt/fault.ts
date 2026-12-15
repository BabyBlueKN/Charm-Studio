/**
 * WebAssembly faults inside OCCT ("memory access out of bounds", "unreachable", allocation
 * failures, Emscripten aborts) leave the kernel's memory in an unknown state: nothing built
 * afterwards can be trusted. Such an error is never cached as a part's result; the worker turns it
 * into a crash, and the client restarts the kernel and rebuilds the design from the document.
 */
export function isWasmFault(e: unknown): boolean {
  if (typeof WebAssembly !== 'undefined' && e instanceof WebAssembly.RuntimeError) return true;
  const m = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return /memory access out of bounds|^unreachable$|unreachable executed|out of memory|Cannot enlarge memory|^Aborted\(/i.test(m);
}
