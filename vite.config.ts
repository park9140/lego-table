import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const allowedHosts = ['pergola.media', '.pergola.media'];

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts,
  },
  preview: {
    allowedHosts,
  },
  optimizeDeps: {
    exclude: ['occt-wasm'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'esnext',
  },
});
