import { useEffect, useState } from 'react';

/**
 * Keeps the input responsive while combining quick edits into one server request.
 *
 * @returns The input, its setter and the trimmed term for the query key and request.
 */
export function useCatalogueSearch() {
  const [search, setSearch] = useState('');
  const [applied, setApplied] = useState('');
  const term = search.trim();
  useEffect(() => {
    const timer = setTimeout(() => setApplied(term), 350);
    return () => clearTimeout(timer);
  }, [term]);
  return { search, setSearch, term: term ? applied : '' };
}
