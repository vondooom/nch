import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Platform, StyleSheet } from "react-native";
import { colors, font } from "@/constants/theme";

// Four tabs, big and plain:  Home · Logbook · Map · Friends
//
// Everything else is a stack screen one tap away: Field Desk (/field-desk) and
// the full refuge list (/refuges) from Home; Trips, Connect, profile and the
// group tools from Friends.

type IconName = keyof typeof Ionicons.glyphMap;

const icon =
  (on: IconName, off: IconName) =>
  ({ color, focused }: { color: string; focused: boolean }) => <Ionicons name={focused ? on : off} size={26} color={color} />;

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.bg },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkFaint,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: Platform.OS === "ios" ? 88 : 72,
          paddingTop: 8,
        },
        tabBarLabelStyle: { ...font.semibold, fontSize: 13, marginTop: 2 },
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("home", "home-outline") }} />
      <Tabs.Screen name="tracker" options={{ title: "Logbook", tabBarIcon: icon("book", "book-outline") }} />
      <Tabs.Screen name="map" options={{ title: "Map", tabBarIcon: icon("map", "map-outline") }} />
      <Tabs.Screen name="friends" options={{ title: "Friends", tabBarIcon: icon("people", "people-outline") }} />
    </Tabs>
  );
}
