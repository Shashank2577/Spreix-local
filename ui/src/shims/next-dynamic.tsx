/**
 * Stand-in for `next/dynamic`: React.lazy plus the `loading` option. `ssr` is
 * accepted and ignored (there is no server).
 */
import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';

interface Options {
  loading?: () => ReactNode;
  ssr?: boolean;
}

export default function dynamic<P extends object>(
  loader: () => Promise<ComponentType<P> | { default: ComponentType<P> }>,
  options: Options = {},
): ComponentType<P> {
  const Lazy = lazy(async () => {
    const mod = await loader();
    return 'default' in mod ? mod : { default: mod };
  });
  const Dynamic = (props: P) => (
    <Suspense fallback={options.loading?.() ?? null}>
      <Lazy {...props} />
    </Suspense>
  );
  return Dynamic;
}
