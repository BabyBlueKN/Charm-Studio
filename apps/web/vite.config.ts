import { assistantServer } from './assistantServer.ts';
import { splitCode } from './splitCode.ts';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Production CSP: the development server needs WebSocket and localhost connections for hot
 * reload; the built app connects to nothing but its own origin.
 */
function productionCsp(): Plugin {
  return {
    name: 'charm-studio-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      const dev = "connect-src 'self' ws: http://localhost:* https://api.runpod.ai https://*.proxy.runpod.net";
      if (!html.includes(dev)) throw new Error('index.html CSP changed: update the production CSP plugin');
      // RunPod direct mode (local use) and Pod gateways are the only remote GPU origins.
      return html.replace(dev, "connect-src 'self' https://api.runpod.ai https://*.proxy.runpod.net");
    },
  };
}

/** Dev port: each worktree can run its own server (`CHARM_DEV_PORT`, or the `PORT` a preview tool assigns), so agents never test each other's code. */
const devPort = Number(process.env.CHARM_DEV_PORT ?? process.env.PORT) || 5173;

export default defineConfig({
  // Two servers of one checkout at the same time (tools/ci-lanes.mjs) prepare their libraries in a folder each.
  cacheDir: process.env.CHARM_DEV_CACHE,
  plugins: [react(), productionCsp(), assistantServer(), splitCode()],
  server: { port: devPort, strictPort: true },
  preview: { port: 4173, strictPort: true },
  worker: { format: 'es', plugins: () => [splitCode()] },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
  },
  optimizeDeps: {
    // Only loaded for the first picture of a purchase: found then, it would load the page anew.
    include: ['tesseract.js'],
    // The OCCT build is a large Emscripten module: let it load as-is.
    // HarfBuzz loads its wasm next to its own module (new URL(..., import.meta.url)).
    exclude: ['replicad-opencascadejs', 'harfbuzzjs', 'manifold-3d'],
  },
});
