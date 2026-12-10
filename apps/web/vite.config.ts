import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 2000,
  },
  optimizeDeps: {
    // The OCCT build is a large Emscripten module: let it load as-is.
    // HarfBuzz loads its wasm next to its own module (new URL(..., import.meta.url)).
    exclude: ['replicad-opencascadejs', 'harfbuzzjs'],
  },
});
