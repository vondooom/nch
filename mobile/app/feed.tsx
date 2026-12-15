import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { spacing, type } from "@/constants/theme";
import { Button, Chip, Screen } from "@/components/ui";
import { BackHeader, ConnectGate, ErrorLine, HuntViewCard, Loading, useConnectState } from "@/components/Connect";
import { Activity, ACTIVITIES } from "@/lib/huntLog";
import { ModerationMenu } from "@/components/Moderation";
import { FeedItem, friendFeed, hunterName } from "@/lib/social";

// Recent hunts, fishing and camps from hunters you follow — only what each one
// lets you see, redacted through lib/privacy.ts (coarse area unless you share
// a group with them).

export default function FeedScreen() {
  const { state } = useConnectState();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [act, setAct] = useState<"ALL" | Activity>("ALL");
  const shown = items?.filter((it) => act === "ALL" || (it.view.activity ?? "hunt") === act);

  const load = useCallback(async () => {
    const r = await friendFeed(50);
    if (r.ok) {
      setItems(r.data);
      setError(null);
    } else setError(r.message);
  }, []);

  useEffect(() => {
    if (state === "ready") void load();
  }, [state, load]);

  return (
    <Screen>
      <BackHeader eyebrow="Friends" title="Friends feed" />
      {state === "ready" && items?.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.md }}>
          <Chip label="All" active={act === "ALL"} onPress={() => setAct("ALL")} />
          {ACTIVITIES.map((a) => (
            <Chip key={a.id} label={a.label} icon={a.icon} active={act === a.id} onPress={() => setAct(a.id)} />
          ))}
        </View>
      ) : null}
      {state !== "ready" ? (
        <ConnectGate state={state} />
      ) : (
        <>
          <ErrorLine msg={error} />
          {!items && !error ? <Loading /> : null}
          {items && !items.length ? (
            <>
              <Text style={[type.body, { marginBottom: spacing.md }]}>Nothing yet. Follow a few friends and their hunts, fishing and camps show up here.</Text>
              <Button label="Find hunters" icon="search" onPress={() => router.push("/search")} />
            </>
          ) : null}
          {items?.length && !shown?.length ? <Text style={type.body}>Nothing in this filter yet.</Text> : null}
          {shown?.map((it) => (
            <HuntViewCard
              key={`${it.author.userId}-${it.view.id}`}
              v={it.view}
              author={it.author}
              menu={
                <ModerationMenu
                  userId={it.author.userId}
                  name={hunterName(it.author)}
                  target={{ type: "hunt", id: it.view.id }}
                  onBlockChange={(b) => b && setItems((list) => list?.filter((x) => x.author.userId !== it.author.userId) ?? list)}
                />
              }
            />
          ))}
          {items?.length ? <Button label="Refresh" icon="refresh" variant="ghost" onPress={() => void load()} style={{ marginTop: spacing.sm }} /> : null}
        </>
      )}
    </Screen>
  );
}
