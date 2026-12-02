import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from 'tailwindcss';
import theme from '../../tailwind.config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) }, dedupe: ['react', 'react-dom'] },
  css: { postcss: { plugins: [tailwindcss({ ...theme, content: [
    fileURLToPath(new URL('./src/**/*.{ts,tsx}', import.meta.url)),
    fileURLToPath(new URL('../../src/components/**/*.{ts,tsx}', import.meta.url)),
  ] })] } },
});
