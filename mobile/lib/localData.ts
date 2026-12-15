import { useEffect, useState } from "react";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { resetGroupStore } from "./groupStore";
import { stopBackgroundTracking } from "./locationTask";
import { resetProfileStore } from "./profile";
import { clearTrack } from "./track";
import { resetTripsStore } from "./trips";
import { resetUserTypesStore } from "./userTypes";

// Wipe everything this phone holds for the app: AsyncStorage (logbook, trips,
// profile, groups, waypoints, the auth session), hunt photos, and the
// in-memory stores. Used after an account is deleted. Screens that load once
// on mount (Logbook, Map) watch the epoch and reload.

let epoch = 0;
const listeners = new Set<(n: number) => void>();

export async function wipeLocalData(): Promise<void> {
  await stopBackgroundTracking();
  clearTrack();
  try {
    await AsyncStorage.clear();
  } catch {
    // Storage unavailable: the in-memory reset below still clears the screen.
  }
  if (Platform.OS !== "web" && FileSystem.documentDirectory) {
    await FileSystem.deleteAsync(`${FileSystem.documentDirectory}hunt-photos/`, { idempotent: true }).catch(() => {});
  }
  resetProfileStore();
  resetUserTypesStore();
  resetGroupStore();
  resetTripsStore();
  epoch += 1;
  listeners.forEach((l) => l(epoch));
}

/** Bumps after wipeLocalData(); add it to a load-once effect's deps. */
export function useLocalDataEpoch(): number {
  const [n, setN] = useState(epoch);
  useEffect(() => {
    listeners.add(setN);
    return () => {
      listeners.delete(setN);
    };
  }, []);
  return n;
}
