import { stampPreview } from './stampPreview';

self.onmessage = ({ data }) => {
  try {
    const mesh = stampPreview(data);
    self.postMessage(mesh, { transfer: Object.values(mesh).map(a => a.buffer) });
  } catch {
    // The exact evaluator owns diagnostics, including invalid backing and artwork.
    self.postMessage(null);
  }
};
