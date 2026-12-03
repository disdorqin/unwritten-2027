import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { townStaticCacheManifest } from './town-static-cache-manifest.mjs';
import { townCountedPointsVite } from './town-counted-points-vite.mjs';

const townBlockout = fileURLToPath(new URL('./town-blockout.html', import.meta.url));
const tavern = fileURLToPath(new URL('./index.html', import.meta.url));
const townEntry: Record<string, string> = { townBlockout };
const fullEntry: Record<string, string> = { tavern, townBlockout };

export default defineConfig(({ mode }) => ({
  define: {'import.meta.env.VITE_TOWN_COUNTED_RELEASE': JSON.stringify(mode==='town-preview'&&process.env.TOWN_COUNTED_POINT_RELEASE==='1'?'1':'0')},
  plugins: mode==='town-preview' ? [townStaticCacheManifest(process.env.VITE_TOWN_RELEASE),townCountedPointsVite(import.meta.url)] : [],
  server: {
    host: '0.0.0.0',
    proxy: {
      '/ws/': { target: 'http://127.0.0.1:4000', ws: true },
      '/info': { target: 'http://127.0.0.1:4000' },
    },
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      input: mode === 'town-preview' || mode === 'town-rehearsal' ? townEntry : fullEntry,
    },
  },
}));
