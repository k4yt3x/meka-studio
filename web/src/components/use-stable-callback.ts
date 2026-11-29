import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * `callback` under one identity for the component's life, calling the one it was given last: for
 * handlers held by elements kept from an earlier render, which would otherwise call an old one.
 */
export function useStableCallback<A extends unknown[], R>(callback: (...args: A) => R) {
  const latest = useRef(callback);
  useLayoutEffect(() => {
    latest.current = callback;
  });
  return useCallback((...args: A) => latest.current(...args), []);
}
