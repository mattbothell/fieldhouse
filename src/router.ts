import { useEffect, useState } from 'react';

function useHash(): string {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

/** "#/watch/nfl/123" -> { path: ["watch", "nfl", "123"] }; "#/cast?src=…" -> query has src */
export function useRoute(): { path: string[]; query: URLSearchParams } {
  const [path, query = ''] = useHash().replace(/^#\/?/, '').split('?');
  return {
    path: path.split('/').filter(Boolean).map(decodeURIComponent),
    query: new URLSearchParams(query),
  };
}

export function useStoreVersion(subscribe: (fn: () => void) => () => void): number {
  const [version, setVersion] = useState(0);
  useEffect(() => subscribe(() => setVersion((v) => v + 1)), [subscribe]);
  return version;
}
