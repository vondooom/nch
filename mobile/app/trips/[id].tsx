import { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { colors, fonts, radius, spacing, type } from "@/constants/theme";
import { Avatar, BigButton, Button, Card, Chip, EmptyState, goBack, ListRow, Pill, Screen, ScreenHeader, SectionLabel, SegmentedPicker, Sheet } from "@/components/ui";
import { ConnectGate, ErrorLine, Loading, useConnectState } from "@/components/Connect";
import { currentFix, Field, fmtCoord, openInMaps, RSVP_TONE, TRIP_TYPE_ICON, tripWhen } from "@/components/TripParts";
import { confirm } from "@/lib/confirm";
import { useGroupStore } from "@/lib/groupStore";
import { GROUP_TYPE_LABEL } from "@/lib/groups";
import { HunterProfile, hunterName, myFollows } from "@/lib/social";
import {
  addTripItem,
  addTripPin,
  checklistSummary,
  claimTripItem,
  deleteTrip,
  inviteFriendsToTrip,
  inviteGroupToTrip,
  ITEM_MAX,
  leaveTripById,
  memberName,
  PinKind,
  postTripUpdate,
  removeTripItem,
  removeTripMember,
  removeTripPin,
  removeTripUpdate,
  Rsvp,
  RSVP_LABEL,
  rsvpCounts,
  rsvpTrip,
  sortedPins,
  sortedUpdates,
  syncTrips,
  toggleTripItem,
  Trip,
  TripItem,
  tripShareText,
  TRIP_TYPE_LABEL,
  unclaimTripItem,
  UPDATE_MAX,
  PIN_LABEL_MAX,
  TRIPS_LOCAL_LINE,
  useTrips,
  viewTripAs,
} from "@/lib/trips";
import { ModerationMenu } from "@/components/Moderation";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One trip, for people on it. Everything below the header — meet-point pin,
// notes, who's coming, the gear list, updates, pins — is members-only; the
// screen renders only what viewTripAs() returns for a member, and anyone else
// gets "not on this phone" (the invite preview lives at app/trip/[code]).

type Where = "rsvp" | "items" | "updates" | "pins" | "members" | "trip";
const PIN_KIND_LABEL: Record<PinKind, string> = { meet: "Meet", pin: "Spot", waypoint: "Waypoint" };
const PIN_ICON: Record<PinKind, keyof typeof Ionicons.glyphMap> = { meet: "flag-outline", pin: "location-outline", waypoint: "navigate-outline" };

function ago(at: number): string {
  const m = Math.round((Date.now() - at) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { trips, me, loaded, server } = useTrips();
  const [err, setErr] = useState<{ where: Where; msg: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void syncTrips();
    }, []),
  );

  const trip = trips.find((t) => t.id === String(id ?? ""));
  const view = trip ? viewTripAs(trip, { userId: me }) : null;

  if (!loaded) {
    return (
      <Screen>
        <ScreenHeader eyebrow="Trips" title="Trip" onBack={() => goBack("/friends")} />
        <Loading />
      </Screen>
    );
  }
  if (!view || view.access !== "member") {
    return (
      <Screen>
        <ScreenHeader eyebrow="Trips" title="Trip" onBack={() => goBack("/friends")} />
        <EmptyState
          icon="compass-outline"
          title="This trip isn't here"
          body="It may have been deleted, or you're not on it. If someone sent you a trip link, open the link to join."
          action={{ label: "All trips", icon: "list", onPress: () => router.replace("/trips") }}
        />
      </Screen>
    );
  }

  const t = view.trip;
  const owner = view.isOwner;
  const run = async (where: Where, p: Promise<{ ok: boolean; error?: string }>) => {
    const r = await p;
    setErr(r.ok ? null : { where, msg: r.error ?? "Something went wrong." });
    return r.ok;
  };
  const errFor = (where: Where) => (err?.where === where ? err.msg : null);

  async function shareLink() {
    try {
      await Share.share({ message: tripShareText(t) });
    } catch {
      /* dismissed */
    }
  }

  async function removeTrip() {
    if (owner) {
      if (!(await confirm("Delete this trip?", `"${t.name}" goes away for everyone on it.`))) return;
      if (await run("trip", deleteTrip(t.id))) router.replace("/trips");
    } else {
      if (!(await confirm("Leave this trip?", "Anything you were bringing goes back on the list.", "Leave"))) return;
      if (await run("trip", leaveTripById(t.id))) router.replace("/trips");
    }
  }

  return (
    <Screen>
      <ScreenHeader eyebrow={`${TRIP_TYPE_LABEL[t.type]} trip`} title={t.name} onBack={() => goBack("/friends")} />

      <Header trip={t} />

      {server !== "ready" ? <Text style={[type.caption, styles.center]}>{TRIPS_LOCAL_LINE}</Text> : null}

      <SectionLabel>Who's coming</SectionLabel>
      <Members trip={t} me={me} owner={owner} onRsvp={(v) => run("rsvp", rsvpTrip(t.id, v))} onRemove={(uid) => run("members", removeTripMember(t.id, uid))} />
      <ErrorLine msg={errFor("rsvp") ?? errFor("members")} />
      <View style={styles.inviteRow}>
        {owner ? <BigButton label="Invite" icon="person-add-outline" onPress={() => setInviteOpen(true)} style={styles.flex} /> : null}
        <BigButton label="Share link" icon="share-outline" variant="secondary" onPress={shareLink} style={styles.flex} />
      </View>

      <SectionLabel>Who's bringing what</SectionLabel>
      <Checklist trip={t} me={me} owner={owner} run={run} />
      <ErrorLine msg={errFor("items")} />

      <SectionLabel>Updates</SectionLabel>
      <Updates trip={t} me={me} owner={owner} run={run} />
      <ErrorLine msg={errFor("updates")} />

      <SectionLabel>Pins & waypoints</SectionLabel>
      <Pins trip={t} me={me} owner={owner} run={run} />
      <ErrorLine msg={errFor("pins")} />

      <View style={{ marginTop: spacing.xl }}>
        <Button label={owner ? "Delete trip" : "Leave trip"} icon={owner ? "trash-outline" : "exit-outline"} variant="danger" onPress={removeTrip} />
        <ErrorLine msg={errFor("trip")} />
      </View>

      <InviteSheet trip={t} visible={inviteOpen} onClose={() => setInviteOpen(false)} onShare={shareLink} />
    </Screen>
  );
}

// ── header ───────────────────────────────────────────────────────────────

function Header({ trip }: { trip: Trip }) {
  const mp = trip.meetPoint;
  const hasPin = mp.lat != null && mp.lng != null;
  return (
    <Card tone="hero">
      <View style={styles.heroTop}>
        <Ionicons name={TRIP_TYPE_ICON[trip.type]} size={22} color={colors.wheat} />
        <Text style={styles.heroWhen}>{tripWhen(trip)}</Text>
      </View>
      <View style={styles.heroMeet}>
        <Ionicons name="flag-outline" size={18} color={colors.onDarkMuted} />
        <View style={styles.flex}>
          <Text style={styles.heroLabel}>Meet point</Text>
          <Text style={styles.heroText}>{mp.label || (hasPin ? "Dropped pin" : "Not set yet")}</Text>
          {hasPin ? <Text style={styles.heroCoord}>{fmtCoord(mp.lat!, mp.lng!)}</Text> : null}
        </View>
        {hasPin ? (
          <Pressable onPress={() => openInMaps(mp.lat!, mp.lng!, mp.label)} accessibilityRole="button" accessibilityLabel="Open meet point in Maps" style={styles.heroBtn}>
            <Ionicons name="map-outline" size={18} color={colors.primaryDark} />
            <Text style={styles.heroBtnText}>Maps</Text>
          </Pressable>
        ) : null}
      </View>
      {trip.notes ? <Text style={[styles.heroText, { marginTop: spacing.md }]}>{trip.notes}</Text> : null}
    </Card>
  );
}

// ── members + RSVP ───────────────────────────────────────────────────────

const RSVP_OPTIONS: { value: Exclude<Rsvp, "pending">; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "going", label: "Going", icon: "checkmark-circle-outline" },
  { value: "maybe", label: "Maybe", icon: "help-circle-outline" },
  { value: "no", label: "Can't", icon: "close-circle-outline" },
];

function Members({ trip, me, owner, onRsvp, onRemove }: { trip: Trip; me: string; owner: boolean; onRsvp: (v: Rsvp) => void; onRemove: (uid: string) => void }) {
  const mine = trip.members.find((m) => m.userId === me);
  const c = rsvpCounts(trip);
  const [showAll, setShowAll] = useState(false);
  const order: Record<Rsvp, number> = { going: 0, maybe: 1, pending: 2, no: 3 };
  const people = [...trip.members].sort((a, b) => order[a.rsvp] - order[b.rsvp] || a.joinedAt - b.joinedAt);
  return (
    <Card>
      <View style={styles.avatars}>
        {people.slice(0, 8).map((m, i) => (
          <View key={m.userId} style={[styles.avatarWrap, i > 0 && { marginLeft: -10 }, m.rsvp === "going" && { borderColor: colors.good }]}>
            <Avatar name={m.name} size={42} tone={m.rsvp === "going" ? "primary" : "tan"} />
          </View>
        ))}
        {people.length > 8 ? <Text style={[type.label, { marginLeft: spacing.sm }]}>+{people.length - 8}</Text> : null}
      </View>
      <Text style={[type.body, { color: colors.inkMuted, marginVertical: spacing.sm }]}>
        {c.going} going · {c.maybe} maybe · {c.no} can&apos;t{c.pending ? ` · ${c.pending} haven't answered` : ""}
      </Text>
      {mine ? (
        <>
          <Text style={type.label}>Are you in?</Text>
          <SegmentedPicker options={RSVP_OPTIONS} value={(mine.rsvp === "pending" ? "" : mine.rsvp) as "going"} onChange={onRsvp} style={{ marginTop: 6, marginBottom: 0 }} />
        </>
      ) : null}
      <Pressable onPress={() => setShowAll((v) => !v)} accessibilityRole="button" style={styles.moreRow}>
        <Text style={styles.link}>{showAll ? "Hide the list" : `See everyone (${people.length})`}</Text>
        <Ionicons name={showAll ? "chevron-up" : "chevron-down"} size={16} color={colors.primary} />
      </Pressable>
      {showAll
        ? people.map((m, i) => (
            <ListRow
              key={m.userId}
              left={<Avatar name={m.name} size={36} />}
              title={m.userId === me ? `${m.name} (you)` : m.name}
              subtitle={[m.role === "owner" ? "Organizer" : null, m.handle ? `@${m.handle}` : null, m.userId.startsWith("roster:") ? "From your group roster" : null].filter(Boolean).join(" · ") || undefined}
              last={i === people.length - 1}
              right={
                <View style={styles.memberRight}>
                  <Pill label={RSVP_LABEL[m.rsvp]} tone={RSVP_TONE[m.rsvp]} />
                  {owner && m.role !== "owner" ? (
                    <Pressable
                      onPress={async () => {
                        if (await confirm("Take them off the trip?", `${m.name} won't see this trip any more.`, "Remove")) onRemove(m.userId);
                      }}
                      hitSlop={8}
                      accessibilityLabel={`Remove ${m.name}`}
                    >
                      <Ionicons name="close-circle-outline" size={22} color={colors.inkFaint} />
                    </Pressable>
                  ) : null}
                </View>
              }
            />
          ))
        : null}
    </Card>
  );
}

// ── checklist ────────────────────────────────────────────────────────────

type Run = (where: Where, p: Promise<{ ok: boolean; error?: string }>) => Promise<boolean>;

function Checklist({ trip, me, owner, run }: { trip: Trip; me: string; owner: boolean; run: Run }) {
  const [label, setLabel] = useState("");
  const s = checklistSummary(trip);
  async function add() {
    if (await run("items", addTripItem(trip.id, label))) setLabel("");
  }
  return (
    <Card>
      {s.total ? (
        <Text style={[type.body, { color: colors.inkMuted, marginBottom: spacing.xs }]}>
          {s.claimed} of {s.total} covered{s.done ? ` · ${s.done} packed` : ""}
          {s.open ? ` · ${s.open} still need someone` : ""}
        </Text>
      ) : (
        <Text style={[type.body, { color: colors.inkMuted }]}>Nothing on the list yet. Add what the trip needs.</Text>
      )}
      {trip.items.map((i, idx) => (
        <ItemRow key={i.id} trip={trip} item={i} me={me} owner={owner} run={run} last={idx === trip.items.length - 1} />
      ))}
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <Field label="Add something" value={label} onChangeText={setLabel} placeholder="Spinning-wing decoy" maxLength={ITEM_MAX} returnKeyType="done" onSubmitEditing={add} />
        </View>
        <Button label="Add" icon="add" onPress={add} disabled={!label.trim()} style={{ marginTop: 10 }} />
      </View>
    </Card>
  );
}

function ItemRow({ trip, item, me, owner, run, last }: { trip: Trip; item: TripItem; me: string; owner: boolean; run: Run; last: boolean }) {
  const mineClaim = item.claimedBy === me;
  const canUnclaim = !!item.claimedBy && (mineClaim || owner);
  const canRemove = item.addedBy === me || owner;
  async function onLong() {
    if (!canRemove) return;
    if (await confirm("Take it off the list?", `"${item.label}" will be removed for everyone.`, "Remove")) await run("items", removeTripItem(trip.id, item.id));
  }
  return (
    <Pressable onLongPress={onLong} delayLongPress={450} style={[styles.item, !last && styles.divider]}>
      <Pressable
        onPress={() => run("items", toggleTripItem(trip.id, item.id))}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.done }}
        accessibilityLabel={`${item.label}, ${item.done ? "packed" : "not packed"}`}
        hitSlop={8}
      >
        <Ionicons name={item.done ? "checkbox" : "square-outline"} size={28} color={item.done ? colors.good : colors.inkFaint} />
      </Pressable>
      <View style={styles.flex}>
        <Text style={[type.title, item.done && styles.doneText]}>{item.label}</Text>
        <Text style={[type.caption, item.claimedBy && { color: mineClaim ? colors.good : colors.ink }]}>
          {item.claimedBy ? (mineClaim ? "You're bringing it" : `${memberName(trip, item.claimedBy)} is bringing it`) : "Nobody yet"}
        </Text>
      </View>
      {!item.claimedBy ? (
        <Button label="I'm bringing it" onPress={() => run("items", claimTripItem(trip.id, item.id))} style={styles.smallBtn} />
      ) : canUnclaim ? (
        <Button label={mineClaim ? "Not me" : "Clear"} variant="ghost" onPress={() => run("items", unclaimTripItem(trip.id, item.id))} style={styles.smallBtn} />
      ) : null}
      {canRemove ? (
        <Pressable onPress={onLong} hitSlop={8} accessibilityLabel={`Remove ${item.label}`} style={styles.webRemove}>
          <Ionicons name="trash-outline" size={18} color={colors.inkFaint} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

// ── updates ──────────────────────────────────────────────────────────────

function Updates({ trip, me, owner, run }: { trip: Trip; me: string; owner: boolean; run: Run }) {
  const [text, setText] = useState("");
  async function post() {
    if (await run("updates", postTripUpdate(trip.id, text))) setText("");
  }
  const list = sortedUpdates(trip);
  return (
    <Card>
      <Field label="Post to the trip" value={text} onChangeText={setText} placeholder="Water's up at the south unit — bring chest waders." multiline maxLength={UPDATE_MAX} />
      <Button label="Post" icon="send-outline" onPress={post} disabled={!text.trim()} />
      {list.length === 0 ? <Text style={[type.caption, { marginTop: spacing.md }]}>No updates yet.</Text> : null}
      {list.map((u, i) => (
        <View key={u.id} style={[styles.update, i < list.length - 1 && styles.divider]}>
          <Avatar name={memberName(trip, u.author)} size={36} />
          <View style={styles.flex}>
            <Text style={type.label}>
              {u.author === me ? "You" : memberName(trip, u.author)} · <Text style={type.caption}>{ago(u.at)}</Text>
            </Text>
            <Text style={type.body}>{u.text}</Text>
          </View>
          {u.author !== me && UUID_RE.test(u.author) ? (
            <ModerationMenu userId={u.author} name={memberName(trip, u.author)} target={{ type: "trip", id: `${trip.id}:${u.id}` }} />
          ) : null}
          {u.author === me || owner ? (
            <Pressable
              onPress={async () => {
                if (await confirm("Delete this update?", "It goes away for everyone on the trip.")) await run("updates", removeTripUpdate(trip.id, u.id));
              }}
              hitSlop={8}
              accessibilityLabel="Delete update"
            >
              <Ionicons name="trash-outline" size={18} color={colors.inkFaint} />
            </Pressable>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

// ── pins ─────────────────────────────────────────────────────────────────

function Pins({ trip, me, owner, run }: { trip: Trip; me: string; owner: boolean; run: Run }) {
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState<PinKind>("pin");
  const [locating, setLocating] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const pins = sortedPins(trip);

  async function dropHere() {
    setLocating(true);
    const fix = await currentFix();
    setLocating(false);
    if (!fix.ok) return setNote(fix.message);
    setNote(null);
    if (await run("pins", addTripPin(trip.id, { label, lat: fix.lat, lng: fix.lng, kind }))) setLabel("");
  }

  return (
    <Card>
      <View style={styles.privacy}>
        <Ionicons name="lock-closed-outline" size={16} color={colors.primary} />
        <Text style={[type.caption, styles.flex]}>Only people on this trip see these pins.</Text>
      </View>
      {pins.length === 0 ? <Text style={[type.body, { color: colors.inkMuted }]}>No pins yet — drop the parking spot, the blind, or the boat ramp.</Text> : null}
      {pins.map((p, i) => (
        <ListRow
          key={p.id}
          icon={PIN_ICON[p.kind]}
          title={p.label}
          subtitle={`${PIN_KIND_LABEL[p.kind]} · ${fmtCoord(p.lat, p.lng)} · ${p.addedBy === me ? "you" : memberName(trip, p.addedBy)}`}
          onPress={() => openInMaps(p.lat, p.lng, p.label)}
          last={i === pins.length - 1}
          right={
            p.addedBy === me || owner ? (
              <Pressable
                onPress={async () => {
                  if (await confirm("Remove this pin?", `"${p.label}" goes away for everyone on the trip.`, "Remove")) await run("pins", removeTripPin(trip.id, p.id));
                }}
                hitSlop={8}
                accessibilityLabel={`Remove ${p.label}`}
              >
                <Ionicons name="trash-outline" size={18} color={colors.inkFaint} />
              </Pressable>
            ) : undefined
          }
        />
      ))}
      {Platform.OS !== "web" ? (
        <View style={{ marginTop: spacing.md }}>
          <Field label="New pin from where you are" value={label} onChangeText={setLabel} placeholder="Truck parking" maxLength={PIN_LABEL_MAX} />
          <View style={styles.chips}>
            {(["meet", "pin", "waypoint"] as PinKind[]).map((k) => (
              <Chip key={k} label={PIN_KIND_LABEL[k]} icon={PIN_ICON[k]} active={kind === k} onPress={() => setKind(k)} />
            ))}
          </View>
          <Button label={locating ? "Finding you…" : "Drop pin here"} icon="locate-outline" onPress={dropHere} disabled={locating} />
          <ErrorLine msg={note} />
        </View>
      ) : (
        <Text style={[type.caption, { marginTop: spacing.sm }]}>Drop pins from the phone app — it uses your GPS.</Text>
      )}
    </Card>
  );
}

// ── invite sheet ─────────────────────────────────────────────────────────

type InviteTab = "friends" | "group" | "link";

function InviteSheet({ trip, visible, onClose, onShare }: { trip: Trip; visible: boolean; onClose: () => void; onShare: () => void }) {
  const [tab, setTab] = useState<InviteTab>("friends");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (visible) setMsg(null);
  }, [visible]);
  return (
    <Sheet visible={visible} onClose={onClose} eyebrow={trip.name} title="Invite people">
      <SegmentedPicker
        options={[
          { value: "friends", label: "Friends", icon: "person-outline" },
          { value: "group", label: "Group", icon: "people-outline" },
          { value: "link", label: "Link", icon: "link-outline" },
        ]}
        value={tab}
        onChange={(v) => {
          setTab(v);
          setMsg(null);
        }}
      />
      {msg ? (
        msg.ok ? (
          <Card tone="soft">
            <Text style={type.body}>{msg.text}</Text>
          </Card>
        ) : (
          <ErrorLine msg={msg.text} />
        )
      ) : null}
      {tab === "friends" ? <FriendPicker trip={trip} onDone={setMsg} /> : tab === "group" ? <GroupPicker trip={trip} onDone={setMsg} /> : <LinkPane trip={trip} onShare={onShare} />}
    </Sheet>
  );
}

type Done = (m: { ok: boolean; text: string }) => void;

function FriendPicker({ trip, onDone }: { trip: Trip; onDone: Done }) {
  const { state } = useConnectState();
  const [friends, setFriends] = useState<HunterProfile[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (state !== "ready") return;
    let live = true;
    void myFollows().then((r) => {
      if (!live) return;
      if (!r.ok) return setErr(r.message);
      // Friends = mutual follows.
      const followers = new Set(r.data.followers.map((f) => f.profile.userId));
      setFriends(r.data.following.filter((f) => followers.has(f.profile.userId)).map((f) => f.profile));
    });
    return () => {
      live = false;
    };
  }, [state]);

  if (state !== "ready") return <ConnectGate state={state} />;
  if (err) return <ErrorLine msg={err} />;
  if (!friends) return <Loading />;
  const onTrip = new Set(trip.members.map((m) => m.userId));
  const avail = friends.filter((f) => !onTrip.has(f.userId));
  if (!friends.length) return <Text style={type.body}>No friends yet. Friends are people you follow who follow you back — search for them on the Friends tab. Or share the trip link.</Text>;
  if (!avail.length) return <Text style={type.body}>All your friends are already on this trip.</Text>;

  async function invite() {
    const people = avail.filter((f) => picked.has(f.userId)).map((f) => ({ userId: f.userId, name: hunterName(f), handle: f.handle || undefined }));
    const r = await inviteFriendsToTrip(trip.id, people);
    if (!r.ok) return onDone({ ok: false, text: r.error });
    setPicked(new Set());
    onDone({ ok: true, text: `Invited ${r.trip.members.length - trip.members.length}. They'll see the trip once they open Local Hunts.` });
  }

  return (
    <>
      <Card style={{ paddingVertical: spacing.xs }}>
        {avail.map((f, i) => {
          const on = picked.has(f.userId);
          return (
            <ListRow
              key={f.userId}
              left={<Avatar name={hunterName(f)} size={40} />}
              title={hunterName(f)}
              subtitle={f.handle ? `@${f.handle}` : undefined}
              last={i === avail.length - 1}
              onPress={() =>
                setPicked((s) => {
                  const n = new Set(s);
                  if (on) n.delete(f.userId);
                  else n.add(f.userId);
                  return n;
                })
              }
              right={<Ionicons name={on ? "checkmark-circle" : "ellipse-outline"} size={26} color={on ? colors.primary : colors.inkFaint} />}
            />
          );
        })}
      </Card>
      <BigButton label={picked.size ? `Invite ${picked.size}` : "Pick friends"} icon="person-add-outline" onPress={invite} disabled={!picked.size} />
    </>
  );
}

function GroupPicker({ trip, onDone }: { trip: Trip; onDone: Done }) {
  const { groups, loaded } = useGroupStore();
  if (!loaded) return <Loading />;
  if (!groups.length)
    return <Text style={type.body}>You don&apos;t have any groups on this phone yet. Make one under Friends → Groups, clubs & guide services.</Text>;
  async function add(gid: string) {
    const g = groups.find((x) => x.id === gid);
    if (!g) return;
    const r = await inviteGroupToTrip(trip.id, { id: g.id, members: g.members, meId: g.meId });
    if (!r.ok) return onDone({ ok: false, text: r.error });
    const added = r.trip.members.length - trip.members.length;
    onDone({
      ok: true,
      text: added ? `Added ${added} from ${g.name}. Roster names stay on this phone — send them the trip link so they can join from theirs.` : `Everyone in ${g.name} is already on the trip.`,
    });
  }
  return (
    <Card style={{ paddingVertical: spacing.xs }}>
      {groups.map((g, i) => {
        const others = g.members.filter((m) => m.id !== g.meId).length;
        return (
          <ListRow
            key={g.id}
            icon="people-outline"
            title={g.name}
            subtitle={`${GROUP_TYPE_LABEL[g.type] ?? "Group"} · ${others} other${others === 1 ? "" : "s"}`}
            last={i === groups.length - 1}
            right={<Button label="Add all" onPress={() => add(g.id)} disabled={!others} />}
          />
        );
      })}
    </Card>
  );
}

function LinkPane({ trip, onShare }: { trip: Trip; onShare: () => void }) {
  return (
    <Card>
      <Text style={type.body}>Anyone with this link can ask to join. Before they join they only see the trip name, type, date and how many are going — never the meet point, pins or notes.</Text>
      <Text style={styles.code} selectable>
        {trip.code}
      </Text>
      <BigButton label="Share link" icon="share-outline" onPress={onShare} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center", marginBottom: spacing.sm },
  heroTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  heroWhen: { ...type.h3, color: colors.onDark, flex: 1 },
  heroMeet: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(255,255,255,0.18)",
  },
  heroLabel: { ...type.label, color: colors.onDarkMuted },
  heroText: { ...type.bodyLarge, color: colors.onDark },
  heroCoord: { ...type.caption, color: colors.onDarkMuted, fontFamily: fonts.mono },
  heroBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: colors.onDark, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 8 },
  heroBtnText: { ...type.label, color: colors.primaryDark },
  avatars: { flexDirection: "row", alignItems: "center" },
  avatarWrap: { borderRadius: 24, borderWidth: 2, borderColor: colors.surface },
  moreRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: spacing.md, paddingVertical: 4 },
  link: { ...type.label, color: colors.primary },
  memberRight: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  inviteRow: { flexDirection: "row", gap: spacing.sm },
  item: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  doneText: { textDecorationLine: "line-through", color: colors.inkMuted },
  smallBtn: { minHeight: 40, paddingHorizontal: 12, paddingVertical: 6 },
  webRemove: { paddingLeft: 2 },
  addRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, marginTop: spacing.md },
  update: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md, paddingVertical: spacing.md },
  privacy: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: spacing.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm },
  code: { ...type.h2, fontFamily: fonts.mono, letterSpacing: 3, textAlign: "center", color: colors.primary, marginVertical: spacing.md },
});
