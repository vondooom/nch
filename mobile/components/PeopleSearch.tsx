import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { colors, radius, spacing, type } from "@/constants/theme";
import { Avatar, Button, Card, ListRow } from "@/components/ui";
import { ErrorLine, Loading, useConnectState } from "@/components/Connect";
import { useOnline } from "@/lib/online";
import {
  followButtonFor,
  hunterName,
  isNetworkError,
  normalizePeopleQuery,
  PEOPLE_SEARCH_DEBOUNCE_MS,
  PEOPLE_SEARCH_OFFLINE,
  PEOPLE_SEARCH_UNAVAILABLE,
  PersonHit,
  requestFollow,
  searchPeople,
} from "@/lib/social";

// Find people by name or @handle. Used inline on the Friends tab and on the
// pushed /search screen. Signed-in only (renders nothing otherwise; the
// caller shows ConnectGate). Debounced, 2+ characters, no request while
// offline. Results come only from the server: public profile fields plus your
// follow state with each person. Tap a row for their profile.

export function PeopleSearch({ autoFocus }: { autoFocus?: boolean }) {
  const { state } = useConnectState();
  const { online, markOffline, markOnline } = useOnline();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PersonHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState<string | null>(null);
  const seq = useRef(0);

  const term = normalizePeopleQuery(q);
  const ready = state === "ready";

  useEffect(() => {
    const mine = ++seq.current;
    if (!ready || !term || !online) {
      setBusy(false);
      if (!term) {
        setHits(null);
        setError(null);
      }
      return;
    }
    setBusy(true);
    // Debounce: only the last keystroke in a 300 ms window becomes a query.
    const t = setTimeout(async () => {
      const r = await searchPeople(term);
      if (mine !== seq.current) return;
      setBusy(false);
      if (r.ok) {
        setHits(r.data);
        setError(null);
        setUnavailable(false);
      } else if (r.reason === "offline" || isNetworkError(r.message)) {
        markOffline();
      } else if (r.reason === "unavailable") {
        setUnavailable(true);
        setHits(null);
      } else setError(r.message);
    }, PEOPLE_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [term, ready, online, retry, markOffline]);

  if (!ready) return null;

  async function follow(h: PersonHit) {
    setPending(h.userId);
    const r = await requestFollow(h.userId);
    setPending(null);
    if (!r.ok) {
      if (isNetworkError(r.message)) markOffline();
      else setError(r.message);
      return;
    }
    setHits((list) => list?.map((x) => (x.userId === h.userId ? { ...x, iFollow: r.data } : x)) ?? list);
  }

  const typed = q.trim().replace(/^@+/, "");
  return (
    <View>
      <View style={styles.search}>
        <Ionicons name="search" size={16} color={colors.inkFaint} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Find people by name or @handle"
          placeholderTextColor={colors.inkFaint}
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          autoFocus={autoFocus}
          returnKeyType="search"
          accessibilityLabel="Find people by name or handle"
        />
        {q ? (
          <Pressable onPress={() => setQ("")} hitSlop={10} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={colors.inkMuted} />
          </Pressable>
        ) : null}
      </View>

      {!online ? (
        <Card tone="soft">
          <View style={styles.row}>
            <Ionicons name="cloud-offline-outline" size={18} color={colors.accent} />
            <Text style={[type.body, styles.flex]}>{PEOPLE_SEARCH_OFFLINE}</Text>
            <Button
              label="Try again"
              variant="ghost"
              onPress={() => {
                markOnline();
                setRetry((n) => n + 1);
              }}
            />
          </View>
        </Card>
      ) : unavailable && term ? (
        <Text style={[type.caption, styles.note]}>{PEOPLE_SEARCH_UNAVAILABLE}.</Text>
      ) : (
        <>
          <ErrorLine msg={error} />
          {typed.length === 1 ? <Text style={[type.caption, styles.note]}>Type at least 2 letters.</Text> : null}
          {busy && !hits ? <Loading /> : null}
          {hits && term ? (
            hits.length ? (
              <Card style={{ paddingVertical: spacing.xs }}>
                {hits.map((h, i) => {
                  const b = followButtonFor(h);
                  const sub = [h.handle ? `@${h.handle}` : "", h.homeArea].filter(Boolean).join(" · ");
                  return (
                    <ListRow
                      key={h.userId}
                      left={<Avatar name={hunterName(h)} size={40} />}
                      title={hunterName(h)}
                      subtitle={sub || undefined}
                      last={i === hits.length - 1}
                      onPress={() => router.push({ pathname: "/hunter/[id]", params: { id: h.userId } })}
                      right={
                        <Button
                          label={b.label}
                          icon={b.canPress ? "person-add-outline" : b.label === "Requested" ? "time-outline" : "checkmark"}
                          variant={b.canPress ? "primary" : "ghost"}
                          disabled={!b.canPress || pending === h.userId}
                          onPress={() => void follow(h)}
                        />
                      }
                    />
                  );
                })}
              </Card>
            ) : !busy ? (
              <Text style={[type.caption, styles.note]}>No one matches “{typed}”.</Text>
            ) : null
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  note: { marginBottom: spacing.sm },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.bgSunken,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    marginBottom: spacing.sm,
  },
  input: { flex: 1, color: colors.ink, paddingVertical: 10, fontSize: 15 },
});
