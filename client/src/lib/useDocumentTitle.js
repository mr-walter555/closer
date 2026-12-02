import { useEffect } from 'react';

/** Sets the browser tab title as "<page> · Closer", with an optional count first: "(2) Needs you · Closer". */
export function useDocumentTitle(page, count) {
  useEffect(() => {
    const prefix = count > 0 ? `(${count}) ` : '';
    document.title = page ? `${prefix}${page} · Closer` : 'Closer';
  }, [page, count]);
}
