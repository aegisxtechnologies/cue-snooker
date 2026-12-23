// What the Android Back button does. One rule, applied from the top of the screen down, so Back behaves like the
// on-screen back arrow everywhere instead of closing the app from a screen that has somewhere to go.

export type BackAction = 'close-guide' | 'close-dialog' | 'press-arrow' | 'go-tables' | 'exit';

export interface BackState {
  /** The first-time tour is showing. */
  guideOpen: boolean;
  /** A sheet or confirmation is open on top of the screen. */
  dialogOpen: boolean;
  /** The screen shows its own back arrow (every sub-screen does). Pressing it takes the screen's own way back. */
  hasBackArrow: boolean;
  /** The staff sign-in screen is up. There is nothing behind it. */
  locked: boolean;
  /** The bottom tab the screen belongs to, such as /tables or /settings. */
  screenPath: string;
}

export function backAction(state: BackState): BackAction {
  if (state.guideOpen) return 'close-guide';
  if (state.dialogOpen) return 'close-dialog';
  if (state.hasBackArrow) return 'press-arrow';
  // A main tab other than Tables goes back to Tables first, and Back on Tables leaves the app.
  if (!state.locked && state.screenPath !== '/tables') return 'go-tables';
  return 'exit';
}
