import { createContext, useContext } from "react";
import type { Overview, RuntimeSettings } from "../lib/api";
import type { PollingState } from "../hooks/usePolling";

export interface LiveData {
  overview: PollingState<Overview>;
  settings: PollingState<RuntimeSettings>;
}

export const LiveDataContext = createContext<LiveData | null>(null);

export function useLiveData(): LiveData {
  const value = useContext(LiveDataContext);
  if (!value) throw new Error("useLiveData must be used inside <LiveDataProvider>");
  return value;
}

export const OVERVIEW_POLL_MS = 5_000;
