/**
 * Leaving the admin for another site - the SniffSpace sign-in page. One place, so the screens
 * stay testable (a test watches this instead of a real page change).
 */
export const browser = {
  leaveTo(url: string): void {
    window.location.replace(url);
  },
};
