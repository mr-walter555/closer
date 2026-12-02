import { useEffect, useRef } from 'react';

let firstPage = true;

/**
 * Moves keyboard focus to a page's heading when the user navigates to it, so screen
 * readers announce the new page. Skipped on the very first load (focus stays on <body>).
 * Attach the returned ref to an <h1 tabIndex={-1}>.
 */
export function usePageFocus() {
  const ref = useRef(null);
  useEffect(() => {
    if (firstPage) {
      firstPage = false;
      return;
    }
    ref.current?.focus({ preventScroll: true });
  }, []);
  return ref;
}
