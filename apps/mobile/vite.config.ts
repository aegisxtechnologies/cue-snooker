import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from 'tailwindcss';
import theme from '../../tailwind.config';

export default defineConfig({
  esbuild: { jsx: 'automatic' },
  // Read the repo-root .env.local so the app and website share one Supabase config.
  // Only the public URL and publishable key are exposed; server secrets in the same file
  // (DATABASE_URL, SUPER_ADMIN_EMAIL) don't match these prefixes and never reach the bundle.
  envDir: fileURLToPath(new URL('../..', import.meta.url)),
  envPrefix: ['VITE_', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) }, dedupe: ['react', 'react-dom'] },
  css: { postcss: { plugins: [tailwindcss({ ...theme, content: [
    fileURLToPath(new URL('./src/**/*.{ts,tsx}', import.meta.url)),
    fileURLToPath(new URL('../../src/components/**/*.{ts,tsx}', import.meta.url)),
  ] })] } },
});
