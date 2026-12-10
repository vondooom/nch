import { useEffect, useState } from "react";
import { Share, Text, View } from "react-native";
import { router } from "expo-router";
import { spacing, type } from "@/constants/theme";
import { Card, ListRow, SectionLabel } from "@/components/ui";
import { ConnectGate, useConnectState } from "@/components/Connect";
import { useMyProfile } from "@/lib/profile";
import { myFollows } from "@/lib/social";

// Friends tab → Connect. The front door to the social side. The screens it
// opens are stack screens under app/. (The profile summary sits above this on
// the Friends tab, so there's no "My profile" row here.)

export function ConnectSection() {
  const { state } = useConnectState();
  const { profile } = useMyProfile();
  const [incoming, setIncoming] = useState(0);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    if (state !== "ready") return;
    let live = true;
    void myFollows().then((r) => live && r.ok && setIncoming(r.data.incoming.length));
    return () => {
      live = false;
    };
  }, [state]);

  async function shareHandle() {
    if (!profile.handle) {
      router.push("/profile");
      return;
    }
    setNote(null);
    try {
      await Share.share({ message: `I'm @${profile.handle} on NorCalHunt. Friends → Find hunters.` });
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  }

  const ready = state === "ready";
  const off = (sub: string) => (ready ? sub : "Needs sign-in");
  return (
    <View>
      <SectionLabel>Friends</SectionLabel>
      {!ready ? <ConnectGate state={state} /> : null}
      <Card style={{ paddingVertical: spacing.xs }}>
        <ListRow icon="newspaper-outline" title="Friends feed" subtitle={off("Friends' hunts, fishing and camps you're allowed to see")} onPress={() => router.push("/feed")} muted={!ready} />
        <ListRow icon="search" title="Find hunters" subtitle={off("By name or @handle")} onPress={() => router.push("/search")} muted={!ready} />
        <ListRow
          icon="people-outline"
          title="Requests & friends"
          subtitle={off(incoming ? `${incoming} waiting` : "Requests, followers, following")}
          onPress={() => router.push("/requests")}
          muted={!ready}
          badge={incoming}
        />
        <ListRow icon="key-outline" title="Have an invite code?" subtitle={off("Join a lease, club or guide service")} onPress={() => router.push("/invite")} muted={!ready} />
        <ListRow icon="share-outline" title="Share my handle" subtitle={profile.handle ? `@${profile.handle}` : "Set a handle first"} onPress={shareHandle} last />
        {note ? <Text style={type.caption}>{note}</Text> : null}
      </Card>
    </View>
  );
}
