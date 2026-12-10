import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { colors, font, radius, spacing, type } from "@/constants/theme";
import { BigButton, Card, ListRow, Pill, Screen, SectionLabel, StatTile } from "@/components/ui";
import { TypeStrip } from "@/components/TypeStrip";
import { REFUGES, Refuge } from "@/lib/refuges";
import { INDEX_WEEK } from "@/lib/harvestWeeks";
import { computeIndex, IndexResult, Rating } from "@/lib/huntIndex";
import { cardinal } from "@/lib/geo";
import { formatClock, shootWindow } from "@/lib/sun";
import { KEYS, readJSON, writeJSON } from "@/lib/storage";
import { useWeather } from "@/lib/useWeather";
import { RefugeWeather } from "@/lib/weather";
import { HuntLog, loadHunts } from "@/lib/huntLog";
import { useMyProfile } from "@/lib/profile";

// Home. Three things, big: the Hunt Score for your spot, the refuges that
// actually shot well this week (CDFW numbers), and one button to log a hunt.
// The full scored list lives on /refuges; shoot times, regs and dispatches on
// /field-desk.

type Row = { refuge: Refuge; weather: RefugeWeather; index: IndexResult };

const WIND_WORD: Record<string, string> = {
  N: "North", NE: "Northeast", E: "East", SE: "Southeast", S: "South", SW: "Southwest", W: "West", NW: "Northwest",
};

const RATING_TONE: Record<Rating, "good" | "primary" | "tan" | "warn" | "danger"> = {
  Excellent: "good",
  Good: "primary",
  Fair: "tan",
  Slow: "warn",
  Tough: "danger",
};

function greeting(d: Date) {
  const h = d.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** One plain line: "Good — north wind, front moving through". */
function verdict(row: Row): string {
  const { index, weather: w } = row;
  const wind = w.windMph < 3 ? "calm air" : `${(WIND_WORD[cardinal(w.windDir)] ?? cardinal(w.windDir)).toLowerCase()} wind`;
  const change = index.subs.find((s) => s.key === "change")?.note ?? "";
  const front = /front/i.test(change)
    ? "front moving through"
    : index.trend === "Falling"
      ? "pressure falling"
      : index.trend === "Rising"
        ? "pressure rising"
        : "steady weather";
  return `${index.rating} — ${wind}, ${front}`;
}

export default function HomeScreen() {
  const { map, loading, updatedAt, refresh } = useWeather();
  const { profile } = useMyProfile();
  const [favorites, setFavorites] = useState<string[]>([]);
  const [hunts, setHunts] = useState<HuntLog[]>([]);
  const [privacyHidden, setPrivacyHidden] = useState(true);

  useEffect(() => {
    readJSON<boolean>(KEYS.privacyDismissed, false).then(setPrivacyHidden);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      Promise.all([readJSON<string[]>(KEYS.favorites, []), loadHunts()]).then(([f, h]) => {
        if (!live) return;
        setFavorites(f);
        setHunts(h);
      });
      return () => {
        live = false;
      };
    }, []),
  );

  const now = new Date();
  const rows: Row[] = useMemo(
    () => REFUGES.map((refuge) => ({ refuge, weather: map[refuge.id], index: computeIndex(refuge, map[refuge.id], new Date()) })),
    [map],
  );

  // Your spot: the first starred refuge with a real score, else the top score.
  const scored = rows.filter((r) => r.index.total != null);
  const favRow = favorites.map((id) => scored.find((r) => r.refuge.id === id)).find(Boolean) ?? null;
  const topRow = scored.reduce<Row | null>((a, b) => (!a || b.index.total! > a.index.total! ? b : a), null);
  const hero = favRow ?? topRow;

  // Best refuges this week = official CDFW birds per hunter, Index week only.
  const best = rows
    .filter((r) => r.refuge.harvest?.isIndexWeek)
    .sort((a, b) => b.refuge.harvest!.birdsPerHunter - a.refuge.harvest!.birdsPerHunter)
    .slice(0, 4);

  const live = hero ? hero.weather.source !== "baseline" : false;
  const name = profile.displayName.trim().split(/\s+/)[0] || (profile.handle ? `@${profile.handle}` : "");
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12);
  const shoot = hero ? shootWindow(tomorrow, hero.refuge.coords.lat, hero.refuge.coords.lon) : null;

  const logHunt = () => router.navigate({ pathname: "/tracker", params: { tab: "log", activity: "hunt", at: String(Date.now()) } });
  const openRefuge = (id: string) => router.push({ pathname: "/refuges", params: { open: id } });

  return (
    <Screen>
      <View style={styles.greet}>
        <View style={styles.flex}>
          <Text style={type.h1}>
            {greeting(now)}
            {name ? `, ${name}` : ""}
          </Text>
          <Text style={[type.bodyLarge, { color: colors.inkMuted }]}>
            {now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
          </Text>
        </View>
        <Pressable onPress={refresh} style={styles.refresh} accessibilityRole="button" accessibilityLabel="Refresh live weather" hitSlop={8}>
          {loading ? <ActivityIndicator color={colors.primary} /> : <Ionicons name="refresh" size={22} color={colors.primary} />}
        </Pressable>
      </View>

      {!privacyHidden ? (
        <Card tone="soft" style={styles.privacy}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
          <Text style={[type.body, styles.flex]}>Your hunt data is yours. We don&apos;t share or sell it.</Text>
          <Pressable
            onPress={() => {
              setPrivacyHidden(true);
              void writeJSON(KEYS.privacyDismissed, true);
            }}
            hitSlop={10}
            accessibilityLabel="Dismiss privacy note"
          >
            <Ionicons name="close" size={20} color={colors.inkMuted} />
          </Pressable>
        </Card>
      ) : null}

      {hero ? (
        <Card onPress={() => openRefuge(hero.refuge.id)} accessibilityLabel={`Hunt score ${Math.round(hero.index.total! / 10)} out of 10 at ${hero.refuge.short}`}>
          <View style={styles.heroHead}>
            <Text style={[type.h3, styles.flex]}>Tomorrow&apos;s Hunt Score</Text>
            <Pill label={hero.refuge.short} icon={favRow ? "star" : "location-outline"} tone="tan" />
          </View>
          <View style={styles.scoreRow}>
            <Text style={styles.scoreBig}>{Math.round(hero.index.total! / 10)}</Text>
            <Text style={styles.scoreOf}>/ 10</Text>
          </View>
          <Text style={[type.bodyLarge, { color: colors.inkStrong }]}>{verdict(hero)}</Text>
          <View style={styles.tiles}>
            <StatTile
              icon="flag-outline"
              label="Wind"
              value={`${cardinal(hero.weather.windDir)} ${Math.round(hero.weather.windMph)} mph`}
              sub={`Gusts ${Math.round(hero.weather.gustMph)} mph`}
              tone="sunken"
            />
            <StatTile
              icon="thermometer-outline"
              label="Temp"
              value={`${Math.round(hero.weather.tempF)}°F`}
              sub={`${hero.weather.sky} · baro ${hero.index.trend.toLowerCase()}`}
              tone="sunken"
            />
          </View>
          {shoot ? (
            <Text style={[type.caption, { marginTop: spacing.md }]}>
              Shoot light tomorrow {formatClock(shoot.open)} – {formatClock(shoot.close)}
            </Text>
          ) : null}
          <Text style={type.caption}>
            {live
              ? `Scored from live weather at ${hero.refuge.short} now${updatedAt ? ` (updated ${formatClock(new Date(updatedAt))})` : ""} + CDFW reports.`
              : "Offline — scored from baseline weather until a refresh gets through."}
            {favRow ? "" : " Star a refuge to make it yours."}
          </Text>
        </Card>
      ) : (
        <Card>
          <Text style={type.h3}>Tomorrow&apos;s Hunt Score</Text>
          <Text style={[type.body, { color: colors.inkMuted, marginTop: spacing.xs }]}>
            No refuge has CDFW harvest numbers yet, so there&apos;s no score to show. Weather and shoot times are on each refuge.
          </Text>
        </Card>
      )}

      <BigButton label="Log a Hunt" icon="add" onPress={logHunt} style={{ marginTop: spacing.xs }} />

      <SectionLabel
        right={
          <Pressable onPress={() => router.push("/refuges")} hitSlop={8} accessibilityRole="button">
            <Text style={styles.seeAll}>See all</Text>
          </Pressable>
        }
      >
        Best refuges this week
      </SectionLabel>
      <Card style={{ paddingVertical: spacing.xs }}>
        {best.length ? (
          best.map((r, i) => (
            <ListRow
              key={r.refuge.id}
              icon="water-outline"
              title={r.refuge.short}
              subtitle={`${r.refuge.harvest!.birdsPerHunter.toFixed(1)} birds/hunter · ${r.refuge.harvest!.hunters} hunters`}
              right={r.index.rating ? <Pill label={r.index.rating} tone={RATING_TONE[r.index.rating]} /> : undefined}
              onPress={() => openRefuge(r.refuge.id)}
              last={i === best.length - 1}
            />
          ))
        ) : (
          <Text style={[type.body, { color: colors.inkMuted, paddingVertical: spacing.md }]}>
            No refuges in this week&apos;s CDFW report yet.
          </Text>
        )}
      </Card>
      <Text style={[type.caption, { marginTop: -spacing.xs }]}>CDFW weekly hunt results · {INDEX_WEEK.range}</Text>

      <SectionLabel>More</SectionLabel>
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="time-outline" title="Field Desk" subtitle="Shoot times, seasons, bag limits, dispatches" onPress={() => router.push("/field-desk")} />
        <ListRow icon="list-outline" title="All refuges & Hunt Index" subtitle="Every area scored, with weather and maps" onPress={() => router.push("/refuges")} />
        <ListRow icon="map-outline" title="Map" subtitle="Walk in, mark blinds, find the truck" onPress={() => router.navigate("/map")} last />
      </Card>

      <TypeStrip hunts={hunts} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  greet: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, marginBottom: spacing.lg },
  refresh: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  privacy: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.md },
  heroHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  scoreRow: { flexDirection: "row", alignItems: "baseline", gap: 6, marginTop: spacing.sm },
  scoreBig: { ...type.display, fontSize: 76, lineHeight: 84, color: colors.primary },
  scoreOf: { ...font.bold, fontSize: 30, color: colors.tan },
  tiles: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
  seeAll: { ...font.semibold, fontSize: 16, color: colors.primary },
});
