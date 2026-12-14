import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../api/client';

interface ApiHookState<T> {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  reload: (opts?: { silent?: boolean }) => Promise<void>;
  setData: (next: T | null) => void;
}

/** Fetch-on-mount with pull-to-refresh and a readable error message. */
export function useApi<T>(fetcher: () => Promise<T>, deps: unknown[] = []): ApiHookState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fetcher, deps);

  const reload = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (opts?.silent) setRefreshing(true);
      setError(null);
      try {
        setData(await run());
      } catch (err) {
        // err.message for a NETWORK_ERROR is always the same hardcoded string
        // ("Cannot reach the CanaresAI backend.") set in client.ts's catch-all —
        // it never carries the real native fetch failure. That failure is
        // captured as err.details.underlying but was never read here, so every
        // screen built on this hook (list loads included) has been showing the
        // same generic text no matter what actually went wrong underneath.
        const underlying =
          err instanceof ApiError && err.details && typeof err.details === 'object' && 'underlying' in err.details
            ? String((err.details as { underlying?: unknown }).underlying)
            : null;
        const base = err instanceof ApiError ? err.message : 'Something went wrong.';
        setError(underlying ? `${base} (${underlying})` : base);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [run]
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, loading, refreshing, error, reload, setData };
}
