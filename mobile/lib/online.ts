import { useCallback, useEffect, useState } from "react";
import { AppState, Platform } from "react-native";

// Is there a connection? No native dependency (no NetInfo in this build), so:
//   web    → navigator.onLine plus the browser's online / offline events.
//   native → assume online until a request fails with a network error
//            (markOffline). Coming back to the foreground, or "Try again"
//            (markOnline), allows the next request.
// Screens that need the network check `online` BEFORE firing anything.

const browserOnline = () => (Platform.OS === "web" && typeof navigator !== "undefined" && typeof navigator.onLine === "boolean" ? navigator.onLine : true);

export function useOnline(): { online: boolean; markOffline: () => void; markOnline: () => void } {
  const [online, setOnline] = useState(browserOnline);

  useEffect(() => {
    if (Platform.OS === "web") {
      if (typeof window === "undefined" || !window.addEventListener) return;
      const up = () => setOnline(true);
      const down = () => setOnline(false);
      window.addEventListener("online", up);
      window.addEventListener("offline", down);
      return () => {
        window.removeEventListener("online", up);
        window.removeEventListener("offline", down);
      };
    }
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") setOnline(true);
    });
    return () => sub.remove();
  }, []);

  const markOffline = useCallback(() => setOnline(false), []);
  const markOnline = useCallback(() => setOnline(browserOnline()), []);
  return { online, markOffline, markOnline };
}
