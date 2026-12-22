/**
 * Matches the edit symbol on the visitor frame's canvas toolbar.
 *
 * @returns The decorative pencil for a labelled canvas button.
 */
export function CanvasPencil() {
  return <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 16l12-12 4 4-12 12H4z M14 6l4 4" />
  </svg>;
}
