import { parseProject } from '@charm-studio/document';

self.onmessage = async ({data}: MessageEvent<File>) => {
  try {
    self.postMessage({project:parseProject(await data.text())});
  } catch (e) {
    self.postMessage({error:e instanceof Error ? e.message : String(e)});
  }
};
