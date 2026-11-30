import { useMemo, type ComponentType } from 'react';
import { useParams } from 'react-router-dom';

/**
 * Next passes dynamic segments to a page as `params: Promise<{...}>`. This hands a
 * ported page the same thing, memoised on the param VALUES: React's use() suspends
 * forever on a Promise whose identity changes every render.
 */
export function withParams<P extends Record<string, string>>(
  Page: ComponentType<{ params: Promise<P> }>,
): ComponentType {
  return function RouteWithParams() {
    const raw = useParams();
    const key = JSON.stringify(raw);
    const params = useMemo(() => Promise.resolve(JSON.parse(key) as P), [key]);
    return <Page params={params} />;
  };
}
