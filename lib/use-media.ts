"use client";
import { useSyncExternalStore } from "react";

/** True when the viewport matches the query. Server snapshot assumes desktop. */
export function useMediaQuery(query: string, serverDefault = true) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => serverDefault,
  );
}
export const useIsDesktop = () => useMediaQuery("(min-width: 768px)");
