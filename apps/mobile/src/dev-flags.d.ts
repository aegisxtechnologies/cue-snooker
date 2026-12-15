/**
 * Compile-time switch set by Vite (see vite.config.ts): true only for `vite build --mode development`
 * and the dev server, false in every production build, so dev-only code is removed from release bundles.
 * Read it through `DEV_TOOLS` in pro-gate.ts; never check it at runtime from settings, storage or the network.
 */
declare const __CUE_DEV_TOOLS__: boolean;
/**
 * Compile-time switch from VITE_PAYMENT_UI: whether this build shows manual payment instructions.
 * "off" removes them from the bundle. Read it through `PAYMENT_MANUAL` in pro-gate.ts, never at runtime.
 */
declare const __CUE_PAYMENT_UI__: 'manual' | 'off';
/** The app's own version (apps/mobile/package.json), compared with the oldest version the console allows. */
declare const __CUE_APP_VERSION__: string;
