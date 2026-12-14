import { bounds, type Region } from '@charm-studio/contours';

// Readable artwork is Y up. Only invert Y for the SVG viewport.
self.onmessage = (event: MessageEvent<{ regions: Region[]; silhouette: Region[] }>) => {
  const { regions, silhouette } = event.data;
  const box = bounds([...regions, ...silhouette]);
  if (!box) return;
  const [x, y] = box.min;
  const [u, v] = box.max;
  const pad = Math.max(u - x, v - y) * 0.04;
  const path = (g: Region) => [g.outer, ...g.holes].map((r) =>
    'M' + r.map(([a, b]) => a + ',' + (-b)).join('L') + 'Z').join('');
  self.postMessage({ paths: regions.map(path), outline: silhouette.map(path).join(''), viewBox: [x - pad, -v - pad, u - x + pad * 2, v - y + pad * 2].join(' ') });
};
