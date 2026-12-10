import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { colors, fonts, spacing, type } from "@/constants/theme";
import { BigButton, Button, Card, EmptyState, goBack, Screen, ScreenHeader } from "@/components/ui";
import { ErrorLine, Loading } from "@/components/Connect";
import { TRIP_TYPE_ICON } from "@/components/TripParts";
import { bootTrips, formatTripDate, getTripsState, isMember, joinTripByCode, parseTripInput, previewTripCode, Rsvp, TRIP_TYPE_LABEL, TripPreview } from "@/lib/trips";

// norcalhunt://trip/<code> lands here (expo-router maps the path). Before you
// join you see the invite preview only — name, type, start date and head
// count, never the meet point, pins, notes, gear list or names. Joining goes
// through the server's accept_trip_invite; with no server (or no trips tables
// there yet) we say so plainly instead of pretending to join.

type Load =
  | { k: "loading" }
  | { k: "preview"; p: TripPreview }
  | { k: "none" }
  | { k: "local"; message: string }
  | { k: "signed_out"; message: string }
  | { k: "error"; message: string };

export default function TripInviteScreen() {
  const params = useLocalSearchParams<{ code: string }>();
  const code = parseTripInput(String(params.code ?? ""));
  const [load, setLoad] = useState<Load>({ k: "loading" });
  const [busy, setBusy] = useState<Rsvp | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    let live = true;
    void (async () => {
      // Already on it (your own trip, or joined before)? Straight to the trip.
      await bootTrips();
      const s = getTripsState();
      const mine = s.trips.find((t) => t.code === code && isMember(t, s.me));
      if (mine) {
        router.replace({ pathname: "/trips/[id]", params: { id: mine.id } });
        return;
      }
      const r = await previewTripCode(code);
      if (!live) return;
      if (r.ok) setLoad(r.data ? { k: "preview", p: r.data } : { k: "none" });
      else setLoad(r.reason === "local" ? { k: "local", message: r.message } : r.reason === "signed_out" ? { k: "signed_out", message: r.message } : { k: "error", message: r.message });
    })();
    return () => {
      live = false;
    };
  }, [code]);

  async function join(v: Rsvp) {
    if (!code) return;
    setBusy(v);
    const r = await joinTripByCode(code, v);
    setBusy(null);
    if (!r.ok) return setError(r.message);
    router.replace({ pathname: "/trips/[id]", params: { id: r.data.tripId } });
  }

  const back = () => goBack("/friends");

  if (!code) {
    return (
      <Screen>
        <ScreenHeader eyebrow="Trip invite" title="Join a trip" onBack={back} />
        <EmptyState icon="alert-circle-outline" title="That link doesn't look right" body="Trip codes look like ABCD-EF23. Ask whoever sent it for the link again." />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenHeader eyebrow="Trip invite" title={load.k === "preview" ? load.p.name : "Join a trip"} onBack={back} />
      <Card>
        <Text style={type.label}>Trip code</Text>
        <Text style={styles.code}>{code}</Text>
      </Card>

      {load.k === "loading" ? (
        <Loading />
      ) : load.k === "none" ? (
        <EmptyState icon="search-outline" title="No trip with that code" body="It may have been deleted, or the code was mistyped. Check with whoever sent it." />
      ) : load.k === "signed_out" ? (
        <Card>
          <Text style={[type.body, { marginBottom: spacing.md }]}>{load.message}</Text>
          <Button label="Sign in" icon="log-in-outline" onPress={() => router.push("/sign-in")} />
        </Card>
      ) : load.k === "local" || load.k === "error" ? (
        <EmptyState
          icon="cloud-offline-outline"
          title={load.k === "local" ? "Can't open shared trips yet" : "Couldn't look up that trip"}
          body={load.k === "local" ? `${load.message} Ask the organizer to add you, or keep this code for later.` : load.message}
          action={{ label: "My trips", icon: "list", onPress: () => router.replace("/trips") }}
        />
      ) : (
        <Card>
          <View style={styles.row}>
            <Ionicons name={TRIP_TYPE_ICON[load.p.type]} size={22} color={colors.primary} />
            <Text style={type.eyebrow}>{TRIP_TYPE_LABEL[load.p.type]} trip</Text>
          </View>
          <Text style={type.h2}>{load.p.name}</Text>
          <Text style={[type.bodyLarge, { marginTop: spacing.xs }]}>{formatTripDate(load.p.startAt)}</Text>
          <Text style={[type.body, { color: colors.inkMuted }]}>
            {load.p.memberCount} {load.p.memberCount === 1 ? "person" : "people"} on the trip
          </Text>
          <View style={styles.lock}>
            <Ionicons name="lock-closed-outline" size={15} color={colors.inkMuted} />
            <Text style={[type.caption, styles.flex]}>Meet point, pins, notes and the gear list show once you join.</Text>
          </View>
          <ErrorLine msg={error} />
          <BigButton label={busy === "going" ? "Joining…" : "Join — I'm going"} icon="checkmark" onPress={() => join("going")} disabled={!!busy} />
          <View style={styles.row}>
            <Button label={busy === "maybe" ? "Joining…" : "Join — maybe"} variant="ghost" onPress={() => join("maybe")} disabled={!!busy} style={styles.flex} />
            <Button label="Not now" variant="ghost" onPress={back} disabled={!!busy} style={styles.flex} />
          </View>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  code: { ...type.h2, fontFamily: fonts.mono, letterSpacing: 3, color: colors.primary, marginTop: 2 },
  lock: { flexDirection: "row", alignItems: "center", gap: 6, marginVertical: spacing.md },
});
