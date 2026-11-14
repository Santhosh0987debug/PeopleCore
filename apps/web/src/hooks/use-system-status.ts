import { useCallback, useEffect, useState } from 'react';
import { ApiRequestError, fetchSystemSnapshot, type SystemSnapshot } from '../lib/api';

export type SystemPhase = 'loading' | 'online' | 'degraded' | 'offline';

interface SystemStatusState {
  phase: SystemPhase;
  snapshot: SystemSnapshot | null;
  errorMessage: string | null;
  isRefreshing: boolean;
}

const initialState: SystemStatusState = {
  phase: 'loading',
  snapshot: null,
  errorMessage: null,
  isRefreshing: false,
};

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) {
    return error.message;
  }

  return 'The API did not respond. Check that the server is running and try again.';
}

export function useSystemStatus() {
  const [state, setState] = useState<SystemStatusState>(initialState);
  const [refreshToken, setRefreshToken] = useState(0);

  const refresh = useCallback(() => {
    setState((previous) => ({
      ...previous,
      isRefreshing: previous.phase !== 'loading',
    }));
    setRefreshToken((token) => token + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let inFlight = false;

    const load = async () => {
      if (inFlight) {
        return;
      }

      inFlight = true;

      try {
        const snapshot = await fetchSystemSnapshot(controller.signal);
        if (!active) {
          return;
        }

        setState({
          phase: snapshot.readiness ? 'online' : 'degraded',
          snapshot,
          errorMessage: snapshot.readinessMessage,
          isRefreshing: false,
        });
      } catch (error) {
        if (!active) {
          return;
        }

        setState({
          phase: 'offline',
          snapshot: null,
          errorMessage: getErrorMessage(error),
          isRefreshing: false,
        });
      } finally {
        inFlight = false;
      }
    };

    void load();
    const interval = window.setInterval(() => {
      void load();
    }, 30_000);

    return () => {
      active = false;
      window.clearInterval(interval);
      controller.abort();
    };
  }, [refreshToken]);

  return {
    ...state,
    isLoading: state.phase === 'loading',
    refresh,
  };
}
