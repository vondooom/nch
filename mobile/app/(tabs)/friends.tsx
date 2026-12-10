import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { colors, spacing, type } from "@/constants/theme";
import { Avatar, BigButton, Button, Card, IconBadge, ListRow, Screen, ScreenHeader, SectionLabel } from "@/components/ui";
import { ConnectSection } from "@/components/ConnectSection";
import { useAuth } from "@/lib/auth";
import { activityMix, HuntLog, isSeedHunt, loadLogs, onlyHunts, total } from "@/lib/huntLog";
import { useMyProfile, VISIBILITY_LABEL } from "@/lib/profile";
import { isSupabaseConfigured } from "@/lib/supabase";
import { typesLabel, useUserTypes } from "@/lib/userTypes";

// Friends tab: you, your people, trips, and the group tools (leases, clubs,
// guide services, blinds, draws, leaderboard). The group tools themselves
// still live in the Logbook; these rows deep-link straight to them.

type ToolTab = "groups" | "blinds" | "draws" | "board";
const tool = (tab: ToolTab) => router.navigate({ pathname: "/tracker", params: { tab, at: String(Date.now()) } });

export default function FriendsScreen() {
  const { profile } = useMyProfile();
  const { session, user } = useAuth();
  const { types } = useUserTypes();
  const [hunts, setHunts] = useState<HuntLog[]>([]);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadLogs().then((h) => live && setHunts(h.filter((x) => !isSeedHunt(x))));
      return () => {
        live = false;
      };
    }, []),
  );

  const display = profile.displayName.trim() || (profile.handle ? `@${profile.handle}` : "You");
  const mix = activityMix(hunts);
  const birds = onlyHunts(hunts).reduce((a, h) => a + total(h.counts), 0);

  return (
    <Screen>
      <ScreenHeader title="Friends" subtitle="Your people, your trips, your crew." />

      <Card onPress={() => router.push("/profile")} accessibilityLabel="Edit my profile">
        <View style={styles.profileRow}>
          <Avatar name={display} size={60} />
          <View style={styles.flex}>
            <Text style={type.h3} numberOfLines={1}>
              {display}
            </Text>
            <Text style={type.caption} numberOfLines={1}>
              {profile.handle ? `@${profile.handle}` : "No handle yet — tap to pick one"}
              {profile.homeArea ? ` · ${profile.homeArea}` : ""}
            </Text>
            <Text style={type.caption} numberOfLines={1}>
              Log shared with: {VISIBILITY_LABEL[profile.logbookPrivacy]}
            </Text>
          </View>
        </View>
        <View style={styles.statLine}>
          <Text style={styles.statText}>
            <Text style={styles.statNum}>{mix.hunt}</Text> hunt{mix.hunt === 1 ? "" : "s"} · {birds} birds
          </Text>
          <Text style={styles.statText}>
            <Text style={styles.statNum}>{mix.fish}</Text> fishing
          </Text>
          <Text style={styles.statText}>
            <Text style={styles.statNum}>{mix.camp}</Text> camp{mix.camp === 1 ? "" : "s"}
          </Text>
        </View>
        {types.length ? <Text style={[type.caption, { marginTop: spacing.xs }]}>{typesLabel(types)}</Text> : null}
        <Text style={styles.edit}>Edit profile & privacy</Text>
      </Card>

      <SectionLabel>Trips</SectionLabel>
      <Card>
        <View style={styles.tripHead}>
          <IconBadge name="compass-outline" size={48} tone="tan" />
          <View style={styles.flex}>
            <Text style={type.h3}>Plan a trip together</Text>
            <Text style={[type.body, { color: colors.inkMuted }]}>Hunt, fish or camp — who&apos;s going, who brings what.</Text>
          </View>
        </View>
        <BigButton label="Open Trips" icon="arrow-forward" variant="secondary" onPress={() => router.push("/trips")} style={{ marginBottom: 0 }} />
      </Card>

      <ConnectSection />

      <SectionLabel>Groups & clubs</SectionLabel>
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="people-circle-outline" title="Groups, clubs & guide services" subtitle="Leases, duck clubs, guide slates, invites" onPress={() => tool("groups")} />
        <ListRow icon="home-outline" title="Blinds" subtitle="Blind pins, seats, water levels, schedules" onPress={() => tool("blinds")} />
        <ListRow icon="ticket-outline" title="Draws" subtitle="Refuge draw numbers and club blind draws" onPress={() => tool("draws")} />
        <ListRow icon="trophy-outline" title="Leaderboard & share" subtitle="Season board and share cards" onPress={() => tool("board")} last />
      </Card>

      <SectionLabel>Account</SectionLabel>
      <Card>
        {session ? (
          <Text style={type.body}>Signed in as {user?.email ?? "your account"}. Sign out from the Logbook.</Text>
        ) : (
          <>
            <Text style={[type.body, { marginBottom: spacing.md }]}>
              {isSupabaseConfigured
                ? "Sign in to sync your hunts and connect with friends. Everything still saves on this phone."
                : "Everything saves on this phone."}
            </Text>
            {isSupabaseConfigured ? <Button label="Sign in" icon="log-in-outline" onPress={() => router.push("/sign-in")} /> : null}
          </>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  profileRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  statLine: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.lg, rowGap: spacing.xs, marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  statText: { ...type.body, color: colors.inkMuted },
  statNum: { ...type.numeral, fontSize: 18, color: colors.inkStrong },
  edit: { ...type.label, color: colors.primary, marginTop: spacing.md },
  tripHead: { flexDirection: "row", alignItems: "center", gap: spacing.md, marginBottom: spacing.sm },
});
