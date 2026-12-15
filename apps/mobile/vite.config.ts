import { defineConfig, loadEnv } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from 'tailwindcss';
import theme from '../../tailwind.config';

// Phone-only palette: the shared club views keep their class names, the phone build re-colours them.
const phoneColors = {
  page: '#0A0A0A', primary: '#141414', secondary: '#1E1E1E',
  textPrimary: '#FFFFFF', textSecondary: '#A0A0A0', textTertiary: '#8A8A8A', border: '#2C2C2C',
  green: '#2FCB5E', greenLight: '#123D22', greenDark: '#7BE29A',
  red: '#F0846C', redLight: '#3A1F19', redDark: '#F5A08B',
  blueLight: '#14263A', blue: '#86B7F2', amberLight: '#3A2A12', amber: '#F2A24E',
  purpleLight: '#1F1D3F', purple: '#B8B3F5',
};
const phoneTheme = { ...theme, theme: { ...theme.theme, extend: { ...theme.theme?.extend, colors: phoneColors } } };

// `vite build` is a production build (mode "production"): dev tools are compiled out. Only the dev server and
// `vite build --mode development` (pnpm mobile:build:dev) switch them on. Never a runtime setting.
//
// VITE_PAYMENT_UI = "manual" | "off" decides whether this build shows manual payment instructions (How to pay, the
// payment accounts, "Last paid with"). Google Play's payments policy says a Play-distributed app must not lead users to
// other payment methods, so a Play release must be built with "off"; choosing the value for a Play release is a business
// decision, not a code default. Unset: "manual" in development builds, "off" in every production build (fail closed).
// Like the dev flag it is a compile-time constant, so "off" removes the instructions from the bundle entirely.
const envDir = fileURLToPath(new URL('../..', import.meta.url));
function paymentUi(mode: string): 'manual' | 'off' {
  const wanted = loadEnv(mode, envDir, 'VITE_PAYMENT_UI').VITE_PAYMENT_UI?.trim().toLowerCase();
  if (wanted === 'manual' || wanted === 'off') return wanted;
  if (wanted) console.warn(`VITE_PAYMENT_UI must be "manual" or "off" (got "${wanted}"); using "off".`);
  return !wanted && mode === 'development' ? 'manual' : 'off';
}

const appVersion = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

export default defineConfig(({ mode }) => ({
  define: { __CUE_DEV_TOOLS__: JSON.stringify(mode === 'development'), __CUE_PAYMENT_UI__: JSON.stringify(paymentUi(mode)), __CUE_APP_VERSION__: JSON.stringify(appVersion) },
  esbuild: { jsx: 'automatic' },
  // Read the repo-root .env.local so the app and website share one Supabase config.
  // Only the public URL and publishable key are exposed; server secrets in the same file
  // (DATABASE_URL, SUPER_ADMIN_EMAIL) don't match these prefixes and never reach the bundle.
  envDir,
  envPrefix: ['VITE_', 'NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'],
  resolve: { alias: { '@': fileURLToPath(new URL('../../src', import.meta.url)) }, dedupe: ['react', 'react-dom'] },
  css: { postcss: { plugins: [tailwindcss({ ...phoneTheme, content: [
    fileURLToPath(new URL('./src/**/*.{ts,tsx}', import.meta.url)),
    fileURLToPath(new URL('../../src/components/**/*.{ts,tsx}', import.meta.url)),
  ] })] } },
}));
