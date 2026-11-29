import adapter from '@sveltejs/adapter-static';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    tailwindcss(),
    sveltekit({
      adapter: adapter({
        fallback: '404.html'
      }),
      paths: {
        // GitHub Pages hosts this project under /pdf-utils; local development
        // and ordinary builds use the site root.
        base: (process.env.BASE_PATH ?? '') as '' | `/${string}`
      },
      preprocess: vitePreprocess()
    })
  ],
  test: {
    include: ['src/**/*.{test,spec}.{js,ts}']
  }
});
