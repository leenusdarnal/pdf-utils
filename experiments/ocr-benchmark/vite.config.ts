import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  root: resolve(import.meta.dirname, '.'),
  publicDir: resolve(import.meta.dirname, '../../static'),
  base: './',
  server: { port: 4179, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022'
  },
  worker: { format: 'es' }
});
