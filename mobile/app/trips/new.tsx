import { useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { colors, font, radius, spacing, type } from "@/constants/theme";
import { BigButton, Button, Card, Chip, Counter, goBack, Screen, ScreenHeader, SectionLabel, SegmentedPicker } from "@/components/ui";
import { ErrorLine } from "@/components/Connect";
import { currentFix, Field, fmtCoord, tripTime, TRIP_TYPE_OPTIONS } from "@/components/TripParts";
import { formatTripDate, MEET_LABEL_MAX, NAME_MAX, NOTES_MAX, planTrip, seedLabels, TripType } from "@/lib/trips";

// Plan a trip: type, name, day + time, how many nights, meet point (words,
// plus an optional pin from where you're standing), notes. The gear list
// starts from the suggestions for the type.

const DAY = 24 * 60 * 60 * 1000;
const STEP_MIN = 30;

function defaultStart(): Date {
  const d = new Date(Date.now() + DAY);
  d.setHours(6, 0, 0, 0);
  return d;
}

const PLACEHOLDER: Record<TripType, string> = {
  hunt: "Opening weekend at Delevan",
  fish: "Stripers on the Sac",
  camp: "Lassen weekend",
  mixed: "Fish & hunt weekend",
};

export default function NewTripScreen() {
  const [kind, setKind] = useState<TripType>("hunt");
  const [name, setName] = useState("");
  const [start, setStart] = useState<Date>(defaultStart);
  const [nights, setNights] = useState(0);
  const [meet, setMeet] = useState("");
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [notes, setNotes] = useState("");
  const [seed, setSeed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const shiftDay = (n: number) => setStart((d) => new Date(d.getTime() + n * DAY));
  const shiftTime = (n: number) => setStart((d) => new Date(d.getTime() + n * STEP_MIN * 60 * 1000));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const canGoEarlier = start.getTime() - DAY >= today.getTime();

  async function dropPin() {
    setLocating(true);
    const r = await currentFix();
    setLocating(false);
    if (!r.ok) return setError(r.message);
    setError(null);
    setPin({ lat: r.lat, lng: r.lng });
  }

  async function save() {
    setBusy(true);
    const r = await planTrip({
      type: kind,
      name: name.trim() || "",
      startAt: start.toISOString(),
      ...(nights > 0 ? { endAt: new Date(start.getTime() + nights * DAY).toISOString() } : null),
      meetPoint: { label: meet, ...(pin ? { lat: pin.lat, lng: pin.lng } : null) },
      notes,
      seed,
    });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.replace({ pathname: "/trips/[id]", params: { id: r.trip.id } });
  }

  return (
    <Screen>
      <ScreenHeader eyebrow="Trips" title="Plan a trip" onBack={() => goBack("/friends")} />

      <SectionLabel>What kind of trip?</SectionLabel>
      <SegmentedPicker options={TRIP_TYPE_OPTIONS} value={kind} onChange={setKind} />

      <Card>
        <Field label="Trip name" value={name} onChangeText={setName} placeholder={PLACEHOLDER[kind]} maxLength={NAME_MAX} returnKeyType="done" />

        <Text style={type.label}>Day</Text>
        <View style={styles.stepper}>
          <StepBtn icon="chevron-back" label="Day before" onPress={() => shiftDay(-1)} disabled={!canGoEarlier} />
          <Text style={styles.stepValue}>{formatTripDate(start.toISOString())}</Text>
          <StepBtn icon="chevron-forward" label="Day after" onPress={() => shiftDay(1)} />
        </View>

        <Text style={type.label}>Meet time</Text>
        <View style={styles.stepper}>
          <StepBtn icon="remove" label="Earlier" onPress={() => shiftTime(-1)} />
          <Text style={styles.stepValue}>{tripTime(start.toISOString())}</Text>
          <StepBtn icon="add" label="Later" onPress={() => shiftTime(1)} />
        </View>

        <View style={styles.nights}>
          <View style={styles.flex}>
            <Text style={type.title}>Nights</Text>
            <Text style={type.caption}>{nights === 0 ? "Day trip" : `Back ${formatTripDate(new Date(start.getTime() + nights * DAY).toISOString())}`}</Text>
          </View>
          <Counter value={nights} onChange={setNights} min={0} max={14} label="Nights" />
        </View>
      </Card>

      <SectionLabel>Where do you meet?</SectionLabel>
      <Card>
        <Field
          label="Meet point"
          value={meet}
          onChangeText={setMeet}
          placeholder="Check station lot, 4:30"
          maxLength={MEET_LABEL_MAX}
          hint="Only people on the trip see the meet point."
        />
        {pin ? (
          <View style={styles.pinRow}>
            <Ionicons name="location" size={20} color={colors.primary} />
            <Text style={[type.body, styles.flex]}>Pin dropped at {fmtCoord(pin.lat, pin.lng)}</Text>
            <Button label="Remove" variant="ghost" onPress={() => setPin(null)} />
          </View>
        ) : Platform.OS !== "web" ? (
          <Button label={locating ? "Finding you…" : "Drop a pin where I am"} icon="locate-outline" variant="ghost" onPress={dropPin} disabled={locating} />
        ) : null}
      </Card>

      <SectionLabel>Notes</SectionLabel>
      <Card>
        <Field label="Anything everyone should know" value={notes} onChangeText={setNotes} placeholder="Bring waders, we're walking in." multiline maxLength={NOTES_MAX} />
        <Text style={type.label}>Gear list</Text>
        <View style={styles.chips}>
          <Chip label="Start with suggestions" active={seed} onPress={() => setSeed(true)} />
          <Chip label="Start empty" active={!seed} onPress={() => setSeed(false)} />
        </View>
        {seed ? <Text style={type.caption}>{seedLabels(kind).join(" · ")}</Text> : null}
      </Card>

      <ErrorLine msg={error} />
      <BigButton label={busy ? "Saving…" : "Create trip"} icon="checkmark" onPress={save} disabled={busy} />
      <Text style={[type.caption, { textAlign: "center" }]}>Next: invite friends or a whole group.</Text>
    </Screen>
  );
}

function StepBtn({ icon, label, onPress, disabled }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.stepBtn, disabled && { opacity: 0.35 }, pressed && { opacity: 0.78 }]}
    >
      <Ionicons name={icon} size={24} color={colors.inkStrong} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stepper: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: 6, marginBottom: spacing.md },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bgSunken,
    borderWidth: 1,
    borderColor: colors.border,
  },
  stepValue: { ...font.semibold, flex: 1, textAlign: "center", fontSize: 20, color: colors.inkStrong },
  nights: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pinRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingLeft: spacing.md },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: 6, marginBottom: spacing.sm },
});
