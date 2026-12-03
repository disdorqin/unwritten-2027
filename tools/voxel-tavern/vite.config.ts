import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { townStaticCacheManifest } from './town-static-cache-manifest.mjs';

const townBlockout = fileURLToPath(new URL('./town-blockout.html', import.meta.url));
const tavern = fileURLToPath(new URL('./index.html', import.meta.url));
const townEntry: Record<string, string> = { townBlockout };
const fullEntry: Record<string, string> = { tavern, townBlockout };

export default defineConfig(({ mode }) => ({
  plugins: mode==='town-preview' ? [townStaticCacheManifest(process.env.VITE_TOWN_RELEASE)] : [],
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
