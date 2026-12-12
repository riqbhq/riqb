import { useMemo, type ReactNode } from "react";
import { api } from "../lib/api";
import { usePolling } from "../hooks/usePolling";
import { LiveDataContext, OVERVIEW_POLL_MS } from "./live-context";

export function LiveDataProvider({ children }: { children: ReactNode }) {
  const overview = usePolling(api.overview, OVERVIEW_POLL_MS);
  const settings = usePolling(api.settings, 60_000);
  const value = useMemo(() => ({ overview, settings }), [overview, settings]);
  return <LiveDataContext.Provider value={value}>{children}</LiveDataContext.Provider>;
}
