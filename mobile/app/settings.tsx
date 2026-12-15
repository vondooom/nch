import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { colors, radius, spacing, type } from "@/constants/theme";
import { Avatar, Button, Card, ListRow, Screen, SectionLabel } from "@/components/ui";
import { BackHeader, ErrorLine, Loading } from "@/components/Connect";
import { useAuth } from "@/lib/auth";
import { confirm } from "@/lib/confirm";
import { LINKS, SUPPORT_EMAIL } from "@/lib/links";
import { BlockedHunter, listBlocked, unblockUser } from "@/lib/moderation";
import { hunterName } from "@/lib/social";
import { isSupabaseConfigured } from "@/lib/supabase";

// Account & settings: who you're signed in as, sign out, blocked hunters,
// the legal / support pages, and Delete account (two steps: tap, then type
// DELETE). Deleting removes the account on the server and wipes this phone.

const CONFIRM_WORD = "DELETE";

const open = (url: string) => void Linking.openURL(url).catch(() => {});

function notify(title: string, message: string) {
  if (Platform.OS === "web") {
    if (typeof window !== "undefined") window.alert(`${title}\n\n${message}`);
  } else Alert.alert(title, message);
}

export default function SettingsScreen() {
  const { session, user, signOut, deleteAccount } = useAuth();
  const [blocked, setBlocked] = useState<BlockedHunter[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [typed, setTyped] = useState("");

  const loadBlocked = useCallback(async () => {
    if (!session) return setBlocked(null);
    const r = await listBlocked();
    if (r.ok) setBlocked(r.data);
    else setError(r.message);
  }, [session]);

  useEffect(() => {
    void loadBlocked();
  }, [loadBlocked]);

  async function unblock(h: BlockedHunter) {
    if (!(await confirm(`Unblock ${hunterName(h)}?`, "They can find you and send a follow request again.", "Unblock"))) return;
    setBusy(true);
    const r = await unblockUser(h.userId);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setBlocked((list) => list?.filter((x) => x.userId !== h.userId) ?? list);
  }

  async function onSignOut() {
    if (!(await confirm("Sign out?", "Your hunts stay on this phone. Sign back in to sync again.", "Sign out"))) return;
    try {
      await signOut();
    } catch (e) {
      setError(`Sign out: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function onDelete() {
    if (typed.trim().toUpperCase() !== CONFIRM_WORD) return;
    setBusy(true);
    setError(null);
    try {
      await deleteAccount();
      setDeleting(false);
      setTyped("");
      router.replace("/");
      notify("Account deleted", "Your Local Hunts account and the data on this phone are gone.");
    } catch (e) {
      setError(`Couldn't delete the account: ${e instanceof Error ? e.message : String(e)}. Nothing was removed — try again, or email ${SUPPORT_EMAIL}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <BackHeader eyebrow="Account" title="Settings" />

      <SectionLabel>Account</SectionLabel>
      <Card>
        {session ? (
          <>
            <Text style={type.body}>Signed in as {user?.email ?? "your account"}.</Text>
            <Button label="Sign out" icon="log-out-outline" variant="ghost" onPress={onSignOut} disabled={busy} style={{ marginTop: spacing.sm, alignSelf: "flex-start" }} />
          </>
        ) : (
          <>
            <Text style={[type.body, { marginBottom: spacing.md }]}>
              {isSupabaseConfigured ? "Not signed in. Everything saves on this phone." : "Everything saves on this phone."}
            </Text>
            {isSupabaseConfigured ? <Button label="Sign in" icon="log-in-outline" onPress={() => router.push("/sign-in")} /> : null}
          </>
        )}
      </Card>

      {session ? (
        <>
          <SectionLabel>Blocked hunters</SectionLabel>
          {blocked === null ? (
            error ? null : <Loading />
          ) : blocked.length ? (
            <Card style={{ paddingVertical: spacing.xs }}>
              {blocked.map((h, i) => (
                <ListRow
                  key={h.userId}
                  left={<Avatar name={hunterName(h)} size={40} />}
                  title={hunterName(h)}
                  subtitle={h.handle ? `@${h.handle}` : undefined}
                  last={i === blocked.length - 1}
                  right={<Button label="Unblock" variant="ghost" onPress={() => void unblock(h)} disabled={busy} />}
                />
              ))}
            </Card>
          ) : (
            <Text style={[type.caption, styles.note]}>Nobody. Block someone from the ••• menu on their profile.</Text>
          )}
        </>
      ) : null}

      <SectionLabel>About</SectionLabel>
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="shield-checkmark-outline" title="Privacy Policy" onPress={() => open(LINKS.privacy)} />
        <ListRow icon="document-text-outline" title="Terms of Use" onPress={() => open(LINKS.terms)} />
        <ListRow icon="help-buoy-outline" title="Support" subtitle={SUPPORT_EMAIL} onPress={() => open(LINKS.support)} last />
      </Card>
      <Text style={[type.caption, styles.note]}>
        No tolerance for objectionable content or abusive users. Report or block anyone from the ••• menu on their profile or posts. We review reports within 24 hours.
      </Text>

      {session ? (
        <>
          <SectionLabel>Delete account</SectionLabel>
          <Card>
            {!deleting ? (
              <>
                <Text style={[type.body, { color: colors.inkMuted }]}>
                  Permanently deletes your account, profile, synced logbook, follows, and the trips and groups you organize. Also clears this phone.
                </Text>
                <Button label="Delete account" icon="trash-outline" variant="danger" onPress={() => setDeleting(true)} style={{ marginTop: spacing.md, alignSelf: "flex-start" }} />
              </>
            ) : (
              <>
                <Text style={type.h3}>This can&apos;t be undone</Text>
                <Text style={[type.body, { color: colors.inkMuted, marginVertical: spacing.sm }]}>
                  Your account, profile, synced hunts, fishing and camps, follows, blocks, and any trips or groups you organize are deleted for good — for everyone in them. Hunts and photos on this phone are cleared too.
                </Text>
                <Text style={styles.label}>Type {CONFIRM_WORD} to confirm</Text>
                <TextInput
                  value={typed}
                  onChangeText={setTyped}
                  placeholder={CONFIRM_WORD}
                  placeholderTextColor={colors.inkFaint}
                  style={styles.input}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!busy}
                  accessibilityLabel={`Type ${CONFIRM_WORD} to confirm`}
                />
                <View style={styles.row}>
                  <Button
                    label="Cancel"
                    variant="ghost"
                    onPress={() => {
                      setDeleting(false);
                      setTyped("");
                    }}
                    disabled={busy}
                  />
                  <Button
                    label={busy ? "Deleting…" : "Delete my account"}
                    icon="trash"
                    variant="danger"
                    onPress={() => void onDelete()}
                    disabled={busy || typed.trim().toUpperCase() !== CONFIRM_WORD}
                  />
                </View>
              </>
            )}
          </Card>
        </>
      ) : (
        <Text style={[type.caption, styles.note]}>Have an account? Sign in to delete it, or see {LINKS.deleteAccount.replace(/^https?:\/\//, "")}.</Text>
      )}

      <ErrorLine msg={error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: -spacing.xs, marginBottom: spacing.md },
  label: { color: colors.inkFaint, fontSize: 13, letterSpacing: 0.2, marginBottom: 4 },
  input: {
    backgroundColor: colors.bgSunken,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    letterSpacing: 2,
  },
  row: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm, marginTop: spacing.md },
});
