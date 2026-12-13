import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';

/**
 * Opens the Android share sheet with the report text, so the owner picks WhatsApp
 * (or any chat). Works offline: delivery is handled by the chosen app. In the browser
 * preview it falls back to the Web Share API, then to a wa.me link.
 */
export async function shareReport(text: string) {
  if (Capacitor.isNativePlatform()) {
    try {
      await Share.share({ title: 'Club report', text, dialogTitle: 'Share report' });
    } catch (error) {
      // Closing the share sheet without choosing an app is not an error for the user.
      if (error instanceof Error && /cancel/i.test(error.message)) return;
      throw new Error('Couldn’t open sharing. Try again.');
    }
    return;
  }
  if (navigator.share) { await navigator.share({ text }).catch(() => undefined); return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
}
