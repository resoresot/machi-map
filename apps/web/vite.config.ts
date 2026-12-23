import { readFileSync } from 'node:fs';
import { mansionPoints } from './src/map/mansion-points.ts';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  define: {
    __MANSION_POINTS__: JSON.stringify(mansionPoints(JSON.parse(
      readFileSync(new URL('./public/data/houses.geojson', import.meta.url), 'utf8'),
    ))),
  },
  plugins: [react()],
  optimizeDeps: { exclude: ['maplibre-gl'] },
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5317, strictPort: true },
  preview: { allowedHosts: ['.ts.net'] },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 1500 },
});
