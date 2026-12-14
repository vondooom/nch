import { Linking, Platform, StyleSheet, Text, TextInput, TextInputProps, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { colors, font, radius, spacing, type } from "@/constants/theme";
import { Card, Pill } from "@/components/ui";
import { formatTripDate, Rsvp, RSVP_LABEL, rsvpCounts, Trip, TRIP_TYPE_LABEL, TripType } from "@/lib/trips";

// Shared pieces for the Trips screens (app/trips/*, app/trip/[code]) and the
// Friends tab's "next trips" list.

type IconName = keyof typeof Ionicons.glyphMap;

export const TRIP_TYPE_ICON: Record<TripType, IconName> = {
  hunt: "locate-outline",
  fish: "fish-outline",
  camp: "bonfire-outline",
  mixed: "compass-outline",
};

export const TRIP_TYPE_OPTIONS = (["hunt", "fish", "camp", "mixed"] as TripType[]).map((t) => ({ value: t, label: TRIP_TYPE_LABEL[t], icon: TRIP_TYPE_ICON[t] }));

export const RSVP_TONE: Record<Rsvp, "good" | "tan" | "danger" | "neutral"> = { going: "good", maybe: "tan", no: "danger", pending: "neutral" };

export function tripTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "Sat Dec 12 · 5:00 AM" or "Sat Dec 12 – Mon Dec 14". */
export function tripWhen(t: Pick<Trip, "startAt" | "endAt">): string {
  const start = formatTripDate(t.startAt);
  if (t.endAt && formatTripDate(t.endAt) !== start) return `${start} – ${formatTripDate(t.endAt)}`;
  const time = tripTime(t.startAt);
  return time ? `${start} · ${time}` : start;
}

/** One current GPS fix, or a plain-language reason there isn't one. Never throws. */
export async function currentFix(): Promise<{ ok: true; lat: number; lng: number; accuracy?: number } | { ok: false; message: string }> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return { ok: false, message: "Location is off for Local Hunts — turn it on in Settings, or just describe the spot." };
    const pos =
      (await Location.getLastKnownPositionAsync({ maxAge: 2 * 60 * 1000 })) ??
      (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }));
    return { ok: true, lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy ?? undefined };
  } catch (e) {
    return { ok: false, message: `No GPS fix: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Hand a members-only coordinate to the phone's maps app. Only called from member views. */
export function openInMaps(lat: number, lng: number, label: string) {
  const q = encodeURIComponent(label || "Meet point");
  const url =
    Platform.OS === "ios"
      ? `maps:0,0?q=${q}&ll=${lat},${lng}`
      : Platform.OS === "android"
        ? `geo:${lat},${lng}?q=${lat},${lng}(${q})`
        : `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  void Linking.openURL(url).catch(() => undefined);
}

export const fmtCoord = (lat: number, lng: number) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

/** Big, calm text field with a label above it. */
export function Field({ label, hint, style, ...props }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={type.label}>{label}</Text>
      <TextInput placeholderTextColor={colors.inkFaint} style={[styles.input, props.multiline && styles.multi, style]} {...props} />
      {hint ? <Text style={type.caption}>{hint}</Text> : null}
    </View>
  );
}

/** A trip in a list: type icon, name, when, where, who's going, and my RSVP. */
export function TripCard({ trip, me, onPress }: { trip: Trip; me: string; onPress: () => void }) {
  const mine = trip.members.find((m) => m.userId === me);
  const c = rsvpCounts(trip);
  return (
    <Card onPress={onPress} accessibilityLabel={`${trip.name}, ${tripWhen(trip)}`}>
      <View style={styles.row}>
        <View style={styles.typeIcon}>
          <Ionicons name={TRIP_TYPE_ICON[trip.type]} size={24} color={colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={type.h3} numberOfLines={2}>
            {trip.name}
          </Text>
          <Text style={[type.body, { color: colors.inkMuted }]} numberOfLines={1}>
            {tripWhen(trip)}
          </Text>
          {trip.meetPoint.label ? (
            <Text style={type.caption} numberOfLines={1}>
              Meet: {trip.meetPoint.label}
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.inkFaint} />
      </View>
      <View style={styles.foot}>
        <Text style={styles.footText}>
          {c.going} going{c.maybe ? ` · ${c.maybe} maybe` : ""}
          {c.pending ? ` · ${c.pending} invited` : ""}
        </Text>
        {mine ? <Pill label={mine.role === "owner" ? "Organizer" : RSVP_LABEL[mine.rsvp]} tone={mine.role === "owner" ? "primary" : RSVP_TONE[mine.rsvp]} /> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  typeIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  footText: { ...type.body, color: colors.inkMuted, flexShrink: 1 },
  field: { gap: 6, marginBottom: spacing.md },
  input: {
    ...font.regular,
    backgroundColor: colors.bgSunken,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.inkStrong,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 17,
    minHeight: 52,
  },
  multi: { minHeight: 96, textAlignVertical: "top" },
});
