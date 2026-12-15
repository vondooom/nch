import { useEffect } from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { colors } from "@/constants/theme";
import { WebShell } from "@/components/WebShell";
import { AuthProvider } from "@/lib/auth";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  // Build 8 type is the platform sans (constants/theme.ts), so there's no
  // web font to wait for — hide the splash as soon as we mount.
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <WebShell>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="sign-in" options={{ presentation: "modal" }} />
            {/* Build 8 · moved out of the tab bar, one tap from Home / Friends. */}
            <Stack.Screen name="field-desk" />
            <Stack.Screen name="refuges" />
            <Stack.Screen name="trips/index" />
            <Stack.Screen name="trips/new" />
            <Stack.Screen name="trips/[id]" />
            {/* norcalhunt://trip/<code> → trip/[code]: invite preview + Join. */}
            <Stack.Screen name="trip/[code]" />
            {/* Build 7 · Connect. norcalhunt://invite/<code> → invite/[code] via expo-router. */}
            <Stack.Screen name="profile" />
            <Stack.Screen name="search" />
            <Stack.Screen name="requests" />
            <Stack.Screen name="feed" />
            <Stack.Screen name="hunter/[id]" />
            {/* Build 10 · account, blocked hunters, legal links, delete account. */}
            <Stack.Screen name="settings" />
            <Stack.Screen name="invite/index" />
            <Stack.Screen name="invite/[code]" />
          </Stack>
        </WebShell>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
