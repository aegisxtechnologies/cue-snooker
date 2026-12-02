import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aegisx.cue.dev',
  appName: 'Cue DEV',
  webDir: 'dist',
  // Pairing credentials pass through the native bridge; do not log bridge payloads.
  loggingBehavior: 'none',
};

export default config;
