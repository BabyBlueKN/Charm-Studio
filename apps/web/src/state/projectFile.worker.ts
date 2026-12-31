import { readProjectFile } from './readProjectFile';

self.onmessage = async ({data}: MessageEvent<File>) => {
  try {
    self.postMessage({ project: await readProjectFile(data) });
  } catch (e) {
    self.postMessage({error:e instanceof Error ? e.message : String(e)});
  }
};
