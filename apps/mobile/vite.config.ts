import { defineConfig } from 'vite';

export default defineConfig({
  // Keep the static frontend independent of the website's Tailwind/PostCSS setup.
  css: { postcss: { plugins: [] } },
});
