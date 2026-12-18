import { useCallback, useEffect, useRef, useState } from "react";

export interface PollingState<T> {
  data: T | undefined;
  error: Error | undefined;
  loading: boolean;
  lastUpdated: number | undefined;
  refresh: () => Promise<void>;
}

/**
 * Fetches `fetcher` immediately and then every `intervalMs`, pausing while the
 * tab is hidden. Keeps the last good data visible when a refresh fails.
 * While nothing has loaded yet, a failed request is retried after a few
 * seconds instead of a full interval, so a slow-starting backend does not
 * leave a slow poll (such as settings, every 60 s) empty for a minute.
 * Re-fetches from scratch whenever `key` changes.
 */
const FIRST_LOAD_RETRY_MS = 3_000;

export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs: number,
  key: string | number = "",
): PollingState<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<number>();
  const fetcherRef = useRef(fetcher);
  const requestId = useRef(0);
  const hasData = useRef(false);
  const retryTimer = useRef<number | undefined>(undefined);

  const intervalRef = useRef(intervalMs);
  const runRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    fetcherRef.current = fetcher;
    intervalRef.current = intervalMs;
  });

  const run = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const result = await fetcherRef.current();
      if (id !== requestId.current) return; // a newer request superseded this one
      hasData.current = true;
      setData(result);
      setError(undefined);
      setLastUpdated(Date.now());
    } catch (err) {
      if (id !== requestId.current) return;
      setError(err instanceof Error ? err : new Error(String(err)));
      if (!hasData.current) {
        window.clearTimeout(retryTimer.current);
        retryTimer.current = window.setTimeout(() => void runRef.current(), Math.min(intervalRef.current, FIRST_LOAD_RETRY_MS));
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    runRef.current = run;
  }, [run]);

  useEffect(() => {
    let timer: number | undefined;
    const tick = () => {
      if (document.visibilityState === "visible") void run();
    };
    const start = () => {
      window.clearInterval(timer);
      timer = window.setInterval(tick, intervalMs);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void run();
        start();
      }
    };
    // Kick off the first fetch asynchronously so state updates never happen
    // synchronously inside the effect body.
    const first = window.setTimeout(() => void run(), 0);
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(retryTimer.current);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [run, intervalMs, key]);

  return { data, error, loading, lastUpdated, refresh: run };
}

/** Re-renders the caller every `intervalMs` so relative times stay fresh. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
