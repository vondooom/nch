import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { colors, spacing, type } from "@/constants/theme";
import { BigButton, Button, Card, EmptyState, goBack, Screen, ScreenHeader, SectionLabel } from "@/components/ui";
import { ErrorLine } from "@/components/Connect";
import { Field, TripCard } from "@/components/TripParts";
import { parseTripInput, splitTrips, syncTrips, TRIPS_LOCAL_LINE, useTrips } from "@/lib/trips";

// Trips (Build 8): upcoming and past trips, a big "Plan a trip", and a box to
// type a trip code when a norcalhunt://trip link didn't open the app.

export default function TripsScreen() {
  const { trips, me, loaded, server } = useTrips();
  const [showPast, setShowPast] = useState(false);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState<string | null>(null);

  // Pull friends' changes when the list comes into view. Quietly does nothing
  // when the server is off, signed out, or doesn't have trips yet.
  useFocusEffect(
    useCallback(() => {
      void syncTrips();
    }, []),
  );

  const { upcoming, past } = splitTrips(trips);
  const open = (id: string) => router.push({ pathname: "/trips/[id]", params: { id } });

  function lookUp() {
    const c = parseTripInput(code);
    if (!c) return setCodeErr("Trip codes look like ABCD-EF23. Paste the whole link if you have it.");
    setCodeErr(null);
    setCode("");
    router.push({ pathname: "/trip/[code]", params: { code: c } });
  }

  return (
    <Screen>
      <ScreenHeader eyebrow="Friends" title="Trips" subtitle="Who's going, where to meet, who brings what." onBack={() => goBack("/friends")} />

      <BigButton label="Plan a trip" icon="add" onPress={() => router.push("/trips/new")} />

      {server !== "ready" ? <Text style={[type.caption, styles.local]}>{TRIPS_LOCAL_LINE}</Text> : null}

      {!loaded ? null : upcoming.length === 0 && past.length === 0 ? (
        <EmptyState
          icon="compass-outline"
          title="No trips yet"
          body="Plan a hunt, fishing or camping trip: pick a day and a meet point, invite friends or your whole group, and split up the gear."
          style={{ marginTop: spacing.lg }}
        />
      ) : (
        <>
          <SectionLabel>Coming up</SectionLabel>
          {upcoming.length ? (
            upcoming.map((t) => <TripCard key={t.id} trip={t} me={me} onPress={() => open(t.id)} />)
          ) : (
            <Card>
              <Text style={[type.body, { color: colors.inkMuted }]}>Nothing planned. Tap “Plan a trip” to get one on the calendar.</Text>
            </Card>
          )}

          {past.length ? (
            <>
              <SectionLabel right={<Button label={showPast ? "Hide" : `Show ${past.length}`} variant="ghost" onPress={() => setShowPast((v) => !v)} />}>
                Past trips
              </SectionLabel>
              {showPast ? past.map((t) => <TripCard key={t.id} trip={t} me={me} onPress={() => open(t.id)} />) : null}
            </>
          ) : null}
        </>
      )}

      <SectionLabel>Have a trip code?</SectionLabel>
      <Card>
        <Field
          label="Paste the link or type the code"
          value={code}
          onChangeText={(v) => {
            setCode(v);
            setCodeErr(null);
          }}
          placeholder="ABCD-EF23"
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={lookUp}
        />
        <ErrorLine msg={codeErr} />
        <View style={{ marginTop: spacing.xs }}>
          <Button label="Look it up" icon="arrow-forward" onPress={lookUp} disabled={!code.trim()} />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  local: { textAlign: "center", marginBottom: spacing.sm },
});
