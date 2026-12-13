import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.aegisx.cue.dev',
  appName: 'Cue DEV',
  webDir: 'dist',
  backgroundColor: '#0A0A0A',
  // The app is always dark, so keep the status and gesture bar icons light.
  plugins: { SystemBars: { style: 'DARK' } },
  // Pairing credentials pass through the native bridge; do not log bridge payloads.
  loggingBehavior: 'none',
};

export default config;
