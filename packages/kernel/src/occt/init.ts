import { setOC } from 'replicad';
import opencascade from 'replicad-opencascadejs';

let ready: Promise<void> | null = null;

/**
 * Load OpenCascade (WASM) once and register it with replicad.
 * `wasmUrl` is required in browsers (bundler-resolved asset URL); Node resolves the file path.
 */
export function initOCCT(wasmUrl?: string): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const oc = await (opencascade as unknown as (opts: { locateFile: (f: string) => string }) => Promise<unknown>)({
        locateFile: (f: string) => (wasmUrl && f.endsWith('.wasm') ? wasmUrl : f),
      });
      setOC(oc as Parameters<typeof setOC>[0]);
    })();
    ready.catch(() => {
      ready = null;
    });
  }
  return ready;
}
