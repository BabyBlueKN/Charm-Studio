import { createRequire } from 'node:module';
import { initOCCT } from '../src/occt/init';

const require = createRequire(import.meta.url);

export async function setupOCCT(): Promise<void> {
  await initOCCT(require.resolve('replicad-opencascadejs/wasm'));
}
