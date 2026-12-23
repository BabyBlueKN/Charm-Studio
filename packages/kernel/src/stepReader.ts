import * as Comlink from 'comlink';
import { STEP_LIMITS } from '@charm-studio/io';
import type { StepFile } from './occt/step';
import type { KernelWorkerApi } from './worker';

/**
 * Read a STEP file in a geometry worker of its own. The design on screen stays usable meanwhile, `stop` really
 * stops, a file that breaks the reader does not touch the open design, and its memory is given back at the end.
 */
export function openStep(file: File): { result: Promise<StepFile>; stop: () => void } {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'step-reader' });
  const api = Comlink.wrap<KernelWorkerApi>(worker);
  const result = new Promise<StepFile>((resolve, reject) => {
    worker.addEventListener('error', (e) => {
      e.preventDefault();
      reject(new Error('This file is too large or too complicated to open here.'));
    });
    void (async () => {
      if (file.size > STEP_LIMITS.bytes) throw new Error(`This file is ${Math.round(file.size / 1e6)} MB. STEP files up to ${STEP_LIMITS.bytes / 1e6} MB can be opened.`);
      const [bytes] = await Promise.all([file.arrayBuffer(), api.init()]);
      resolve(await api.readStep(Comlink.transfer(bytes, [bytes]), file.name));
    })().catch(reject);
  });
  const stop = () => worker.terminate();
  void result.then(stop, stop);
  return { result, stop };
}
