/** Writes the long texts of a large design while the page goes on (packages/persistence/src/longText.ts). */
self.onmessage = ({ data: { n, text } }: MessageEvent<{ n: number; text: string }>) => self.postMessage({ n, blob: new Blob([JSON.stringify(text)]) });
