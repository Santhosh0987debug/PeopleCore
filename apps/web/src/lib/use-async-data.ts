import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AsyncState<T> =
  | { key: string; version: number; status: 'loading'; data: null; error: null }
  | { key: string; version: number; status: 'error'; data: null; error: unknown }
  | { key: string; version: number; status: 'ready'; data: T; error: null };

function loadingState<T>(key: string, version: number): AsyncState<T> {
  return { key, version, status: 'loading', data: null, error: null };
}

/**
 * Load tenant data with abort-on-unmount semantics. `key` identifies the
 * request so switching organizations or route parameters reloads
 * deterministically without copying fetched data into state during an effect.
 */
export function useAsyncData<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<AsyncState<T>>(() => loadingState(key, 0));
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    loadRef
      .current(controller.signal)
      .then((data) => {
        if (active) {
          setState({ key, version, status: 'ready', data, error: null });
        }
      })
      .catch((error: unknown) => {
        if (active && !controller.signal.aborted) {
          setState({ key, version, status: 'error', data: null, error });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [key, version]);

  const reload = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  const current = useMemo<AsyncState<T>>(
    () => (state.key === key && state.version === version ? state : loadingState<T>(key, version)),
    [key, state, version],
  );

  return { ...current, reload };
}
