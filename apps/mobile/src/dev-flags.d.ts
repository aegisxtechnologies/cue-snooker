/**
 * Compile-time switch set by Vite (see vite.config.ts): true only for `vite build --mode development`
 * and the dev server, false in every production build, so dev-only code is removed from release bundles.
 * Read it through `DEV_TOOLS` in pro-gate.ts; never check it at runtime from settings, storage or the network.
 */
declare const __CUE_DEV_TOOLS__: boolean;
