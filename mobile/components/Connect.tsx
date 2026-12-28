import { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { colors, font, radius, spacing, type } from "@/constants/theme";
import { Button, Card, Chip, Header, StatTile } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { cardinal } from "@/lib/geo";
import { Activity, ACTIVITIES, ACTIVITY_BY_ID, ActivityMix, FIELD_CONDITIONS, FISH_METHODS, fishSummary, WATER_CONDITIONS } from "@/lib/huntLog";
import { HuntView } from "@/lib/privacy";
import { VISIBILITIES, Visibility, VISIBILITY_LABEL } from "@/lib/profile";
import { CONNECT_OFF_LINE, CONNECT_OFF_SUB, CONNECT_SIGN_IN, connectState, ConnectState, HunterProfile, hunterName } from "@/lib/social";
import { typesLabel } from "@/lib/userTypes";

// Shared bits for the Connect screens (Friends tab, and the stack
// screens under app/): the coming-soon state, hunter rows, a redacted hunt
// card, the visibility picker.

export function useConnectState(): { state: ConnectState; userId: string | null; loading: boolean } {
  const { session, loading } = useAuth();
  return { state: connectState(session), userId: session?.user.id ?? null, loading };
}

/** Header for a pushed Connect screen, with a back button. */
export function BackHeader({ eyebrow, title }: { eyebrow: string; title: string }) {
  const back = () => (router.canGoBack() ? router.back() : router.replace("/friends"));
  return <Header eyebrow={eyebrow} title={title} onBack={back} />;
}

/** The no-server / signed-out state. Never fakes other hunters. */
export function ConnectGate({ state, children }: { state: ConnectState; children?: ReactNode }) {
  if (state === "off") {
    return (
      <Card style={styles.off}>
        <View style={styles.offHead}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.accent} />
          <Text style={[type.h3, styles.flex]}>{CONNECT_OFF_LINE}</Text>
        </View>
        <Text style={[type.body, { color: colors.inkMuted, fontSize: 14 }]}>{CONNECT_OFF_SUB}</Text>
        {children}
      </Card>
    );
  }
  if (state === "signed_out") {
    return (
      <Card>
        <Text style={[type.body, { marginBottom: spacing.md }]}>{CONNECT_SIGN_IN}</Text>
        <Button label="Sign in" icon="log-in-outline" onPress={() => router.push("/sign-in")} />
        {children}
      </Card>
    );
  }
  return null;
}

export function Loading() {
  return <ActivityIndicator color={colors.accent} style={{ marginVertical: spacing.lg }} />;
}

export function ErrorLine({ msg }: { msg: string | null }) {
  if (!msg) return null;
  return (
    <View style={styles.errRow}>
      <Ionicons name="alert-circle-outline" size={15} color={colors.danger} />
      <Text style={[type.caption, styles.flex, { color: colors.ink }]}>{msg}</Text>
    </View>
  );
}

export function HunterRow({ p, right, onPress }: { p: HunterProfile; right?: ReactNode; onPress?: () => void }) {
  const open = onPress ?? (() => router.push({ pathname: "/hunter/[id]", params: { id: p.userId } }));
  return (
    <Pressable onPress={open} style={({ pressed }) => [styles.hunterRow, pressed && { opacity: 0.8 }]}>
      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{(p.displayName || p.handle || "?").slice(0, 1).toUpperCase()}</Text>
      </View>
      <View style={styles.flex}>
        <Text style={[type.h3, { fontSize: 16 }]} numberOfLines={1}>
          {hunterName(p)}
        </Text>
        <Text style={type.caption} numberOfLines={1}>
          {[p.handle ? `@${p.handle}` : "", p.homeArea, p.userTypes.length ? typesLabel(p.userTypes) : ""].filter(Boolean).join(" · ")}
        </Text>
      </View>
      {right}
    </Pressable>
  );
}

const WATER = Object.fromEntries(WATER_CONDITIONS.map((w) => [w.id, w.label]));
const FIELD = Object.fromEntries(FIELD_CONDITIONS.map((f) => [f.id, f.label]));

/** Hunt / Fish / Camp badge for an entry. */
export function ActivityBadge({ a }: { a: Activity }) {
  const x = ACTIVITY_BY_ID[a];
  return (
    <View style={[styles.actBadge, a === "fish" && { backgroundColor: colors.water }, a === "camp" && { backgroundColor: colors.wheatSoft }]}>
      <Ionicons name={x.icon} size={13} color={colors.primaryDark} />
      <Text style={styles.actBadgeText}>{x.label}</Text>
    </View>
  );
}

/** Three tiles: how many hunts, fishing trips and camps. Pass real counts only. */
export function ActivityMixTiles({ mix, sub }: { mix: ActivityMix; sub?: Partial<Record<Activity, string>> }) {
  return (
    <View style={styles.mixRow}>
      {ACTIVITIES.map((a) => (
        <StatTile key={a.id} icon={a.icon} label={a.id === "hunt" ? "Hunts" : a.id === "fish" ? "Fishing" : "Camps"} value={String(mix[a.id])} sub={sub?.[a.id]} />
      ))}
    </View>
  );
}

const REDACTED_LINE: Record<Activity, string> = {
  hunt: "Spot, blind and notes stay in their groups.",
  fish: "The spot and notes stay in their groups.",
  camp: "Campground, site and notes stay in their groups.",
};

/** One entry as the viewer is allowed to see it. No detail → no spot, no names, no notes. */
export function HuntViewCard({ v, author, menu }: { v: HuntView; author?: HunterProfile; /** e.g. the Report / Block menu, next to the author. */ menu?: ReactNode }) {
  const weather = [v.sky, v.windMph ? `${Math.round(v.windMph)} mph ${cardinal(v.windDir)}` : "", v.tempF ? `${Math.round(v.tempF)}°F` : ""]
    .filter(Boolean)
    .join(" · ");
  const conditions = [v.waterCondition ? `Water ${WATER[v.waterCondition]}` : "", v.fieldCondition ? `Field ${FIELD[v.fieldCondition]}` : ""]
    .filter(Boolean)
    .join(" · ");
  const d = v.detail;
  // Older servers / payloads may not carry the Build 8 fields.
  const a: Activity = v.activity ?? "hunt";
  const tally = a === "fish" ? { n: v.fishCount ?? 0, unit: "fish" } : a === "camp" ? { n: v.nights ?? 0, unit: v.nights === 1 ? "night" : "nights" } : { n: v.birds, unit: "birds" };
  const catchLine =
    a === "fish" ? [fishSummary(v.fish) || "No fish", FISH_METHODS.find((m) => m.id === v.fishMethod)?.label].filter(Boolean).join(" · ") : "";
  return (
    <Card style={styles.huntCard}>
      {author ? <HunterRow p={author} right={menu} /> : null}
      <View style={styles.huntHead}>
        <View style={styles.flex}>
          <View style={styles.dateRow}>
            <ActivityBadge a={a} />
            <Text style={styles.huntDate}>{v.date}</Text>
          </View>
          <Text style={type.h3} numberOfLines={1}>
            {d ? `${d.locationName}${d.blind ? ` · ${d.blind}` : ""}` : v.area}
          </Text>
        </View>
        <View style={styles.birds}>
          <Text style={styles.birdsNum}>{tally.n}</Text>
          <Text style={styles.birdsLabel}>{tally.unit}</Text>
        </View>
      </View>
      {catchLine ? <Text style={[type.body, { fontSize: 15 }]}>{catchLine}</Text> : null}
      <Text style={type.caption}>
        {v.partySize} {a === "hunt" ? `hunter${v.partySize === 1 ? "" : "s"}` : v.partySize === 1 ? "person" : "people"}
        {weather ? ` · ${weather}` : ""}
        {conditions ? ` · ${conditions}` : ""}
        {v.bandCount ? ` · ${v.bandCount} band${v.bandCount === 1 ? "" : "s"}` : ""}
      </Text>
      {d ? (
        <>
          {d.party.length ? <Text style={type.caption}>With {d.party.join(", ")}</Text> : null}
          {d.sightings ? <Text style={type.caption}>Saw: {d.sightings}</Text> : null}
          {d.notes ? <Text style={[type.body, { fontSize: 14, marginTop: 4 }]}>{d.notes}</Text> : null}
        </>
      ) : (
        <View style={styles.redacted}>
          <Ionicons name="eye-off-outline" size={12} color={colors.inkFaint} />
          <Text style={[type.caption, { fontSize: 13 }]}>{REDACTED_LINE[a]}</Text>
        </View>
      )}
      <VisibilityBadge v={v.visibility} />
    </Card>
  );
}

export function VisibilityBadge({ v }: { v: Visibility }) {
  const icon = VISIBILITIES.find((x) => x.id === v)?.icon ?? "lock-closed";
  return (
    <View style={styles.badge}>
      <Ionicons name={icon} size={11} color={colors.inkMuted} />
      <Text style={styles.badgeText}>{VISIBILITY_LABEL[v]}</Text>
    </View>
  );
}

/** Pick a visibility. `inherit` adds a "Default (…)" chip that maps to undefined. */
export function VisibilityPicker({
  value,
  onChange,
  inherit,
}: {
  value: Visibility | undefined;
  onChange: (v: Visibility | undefined) => void;
  inherit?: Visibility;
}) {
  const shown = VISIBILITIES.find((x) => x.id === (value ?? inherit));
  return (
    <View>
      <View style={styles.wrap}>
        {inherit ? <Chip label={`Default · ${VISIBILITY_LABEL[inherit]}`} active={value === undefined} onPress={() => onChange(undefined)} /> : null}
        {VISIBILITIES.map((x) => (
          <Chip key={x.id} label={x.label} icon={x.icon} active={value === x.id} onPress={() => onChange(x.id)} />
        ))}
      </View>
      {shown ? <Text style={type.caption}>{shown.blurb}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  off: { borderColor: colors.accentSoft, backgroundColor: colors.accentSoft },
  offHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: spacing.xs },
  errRow: { flexDirection: "row", alignItems: "center", gap: 6, marginVertical: spacing.sm },
  hunterRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.bgSunken, borderWidth: 1, borderColor: colors.border, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.accent, ...font.bold, fontSize: 18 },
  huntCard: { gap: 4 },
  huntHead: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  huntDate: { color: colors.accent, fontSize: 13, letterSpacing: 0.2 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginBottom: 2 },
  actBadge: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  actBadgeText: { color: colors.primaryDark, fontSize: 12, ...font.semibold },
  mixRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  birds: { alignItems: "center", minWidth: 48 },
  birdsNum: { ...type.numeral, fontSize: 28, color: colors.accent },
  birdsLabel: { ...type.caption, fontSize: 12, letterSpacing: 0.2 },
  redacted: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginTop: 4, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: colors.inkMuted, fontSize: 13, ...font.semibold, letterSpacing: 0.2 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm },
});
