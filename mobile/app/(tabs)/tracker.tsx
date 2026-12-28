import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import * as Location from "expo-location";
import { colors, font, radius, spacing, type } from "@/constants/theme";
import { Bar, BigButton, Button, Card, Chip, Counter, Header, Screen, SectionLabel, SegmentedPicker, Stat, StatTile } from "@/components/ui";
import {
  ACTIVITIES,
  Activity,
  ACTIVITY_BY_ID,
  activityMix,
  activityOf,
  campStats,
  cleanFish,
  entryTally,
  FISH_METHODS,
  FISH_SPECIES,
  FishCatch,
  fishCount,
  fishStats,
  fishSummary,
  isActivity,
  loadLogs,
  nightsOf,
  onlyHunts,
  bagStatus,
  cleanTeamName,
  CountKey,
  countKey,
  FIELD_CONDITIONS,
  hasBlindDetails,
  HuntLog,
  huntSpotKey,
  isSeedHunt,
  isSexed,
  LimitLevel,
  loadSpots,
  locationLabel,
  LocationKind,
  mergeSpots,
  migrateCounts,
  normName,
  removeBlind,
  sameTeam,
  saveHunts,
  saveSpots,
  seasonOf,
  seasonStats,
  seedLogs,
  Sex,
  sortHunts,
  SPECIES,
  speciesCount,
  Spot,
  spotKey,
  TEAM_NAME_MAX,
  teamKey,
  teamSyncable,
  total,
  uniqueTeams,
  upsertSpot,
  WATER_CONDITIONS,
  worstLevel,
} from "@/lib/huntLog";
import { REFUGE_BY_ID, REFUGES } from "@/lib/refuges";
import { isoDay } from "@/lib/regs";
import { cardinal, distanceMeters, LatLon } from "@/lib/geo";
import { shootWindow } from "@/lib/sun";
import { useWeather } from "@/lib/useWeather";
import { newId } from "@/lib/waypoints";
import { useLocalDataEpoch } from "@/lib/localData";
import { confirm } from "@/lib/confirm";
import { isSupabaseConfigured, onLegacySchema, pullMyHunts, pushHunts, SIGN_IN_TO_SYNC, SYNC_OFF_LINE } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { KEYS, readJSON, writeJSON } from "@/lib/storage";
import { DrawsPanel } from "@/components/DrawsPanel";
import { GroupsPanel } from "@/components/GroupsPanel";
import { BlindsPanel } from "@/components/BlindsPanel";
import { LeaderboardPanel } from "@/components/LeaderboardPanel";
import { HowIHuntSheet } from "@/components/HowIHunt";
import { typesLabel, UserTypeId, useUserTypes } from "@/lib/userTypes";
import { groupStore, useGroupStore } from "@/lib/groupStore";
import { GROUP_TYPE_LABEL, linkHuntToGroup, memberName } from "@/lib/groups";
import { groupCan } from "@/lib/permissions";
import { DEFAULT_GUEST_LIMIT, dropGuestDaysForHunt, guestDaysUsed, syncGuestDaysForHunt } from "@/lib/guestDays";
import { huntShareText } from "@/lib/leaderboard";
import { effectiveVisibility, useMyProfile, VISIBILITY_LABEL } from "@/lib/profile";
import { VisibilityPicker } from "@/components/Connect";
import { deleteHuntPhoto, explainDenied, photoUri, pickHuntPhoto, PhotoSource } from "@/lib/photos";

type Tab = "log" | "book" | "stats" | "draws" | "groups" | "blinds" | "board";

const TABS: Tab[] = ["log", "book", "stats", "draws", "groups", "blinds", "board"];

type ToolTab = { k: Tab; label: string; icon: keyof typeof Ionicons.glyphMap; for: UserTypeId[] };
const TOOL_TABS: ToolTab[] = [
  { k: "draws", label: "Draws", icon: "ticket", for: ["refuge_rat"] },
  { k: "groups", label: "Groups", icon: "people", for: ["blind_lease", "guide_service", "duck_club"] },
  { k: "blinds", label: "Blinds", icon: "home", for: ["blind_lease", "guide_service", "duck_club"] },
  { k: "board", label: "Board", icon: "trophy", for: ["refuge_rat"] },
];

/** Tools for the hunter's types first; everything stays reachable. */
function orderTools(types: UserTypeId[]): (ToolTab & { emph: boolean })[] {
  const score = (t: ToolTab) => {
    // Guides live in Groups (the daily slate); refuge rats in Draws.
    if (types.includes("guide_service") && t.k === "groups") return 3;
    if (types.includes("refuge_rat") && t.k === "draws") return types.length === 1 ? 3 : 2;
    return t.for.some((x) => types.includes(x)) ? 1 : 0;
  };
  return TOOL_TABS.map((t, i) => ({ ...t, emph: score(t) > 0, i, s: score(t) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map(({ i: _i, s: _s, ...t }) => t);
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const PRIVACY_LINE = "Your hunt data is yours. We don't share or sell it.";
const SYNC_LINE = "Logs stay on this phone until you sign in. After you sign in, your hunts sync to your account.";

function blankDraft(refugeId: string, teamCode: string, activity: Activity = "hunt"): HuntLog {
  const now = new Date();
  const r = REFUGE_BY_ID[refugeId];
  if (activity !== "hunt") {
    return {
      id: "",
      activity,
      date: isoDay(now),
      locationKind: "free",
      refugeId: null,
      locationName: "",
      blind: "",
      party: ["Me"],
      teamCode: "",
      sky: "",
      windDir: 0,
      windMph: 0,
      tempF: 0,
      start: "",
      end: "",
      notes: "",
      counts: {},
      fish: activity === "fish" ? [] : undefined,
      nights: activity === "camp" ? 1 : undefined,
      createdAt: 0,
    };
  }
  return {
    id: "",
    activity: "hunt",
    date: isoDay(now),
    locationKind: "refuge",
    refugeId,
    locationName: r.name,
    blind: "",
    party: ["Me"],
    teamCode,
    sky: "",
    windDir: 0,
    windMph: 0,
    tempF: 0,
    start: hhmm(shootWindow(now, r.coords.lat, r.coords.lon).open),
    end: "",
    notes: "",
    counts: {},
    createdAt: 0,
  };
}

const LEVEL_COLOR: Record<LimitLevel, string> = {
  ok: colors.good,
  near: colors.warn,
  at: colors.accentDeep,
  over: colors.danger,
  closed: colors.inkFaint,
};

export default function TrackerScreen() {
  // `at` is a nonce so "+ Log a Hunt" on Home re-opens the form even when tab=log is already in the URL.
  const params = useLocalSearchParams<{ tab?: string; at?: string; activity?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.includes(params.tab as Tab) ? (params.tab as Tab) : "log");
  const [typesOpen, setTypesOpen] = useState(false);
  const { types } = useUserTypes();
  const tools = orderTools(types);

  // Deep links from the Index strip ("/tracker?tab=draws").
  useEffect(() => {
    if (params.tab && TABS.includes(params.tab as Tab)) setTab(params.tab as Tab);
  }, [params.tab, params.at]);
  const [hunts, setHunts] = useState<HuntLog[]>([]);
  const [storedSpots, setStoredSpots] = useState<Spot[]>([]);
  const [teamCode, setTeamCode] = useState("BUTTE-7");
  const [draft, setDraft] = useState<HuntLog>(() => blankDraft("gray-lodge", "BUTTE-7"));
  // Set while the form is editing a saved hunt; the new-hunt draft waits in the stash.
  const [editingId, setEditingId] = useState<string | null>(null);
  const stash = useRef<HuntLog | null>(null);
  const [fix, setFix] = useState<LatLon | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [autoFilling, setAutoFilling] = useState(false);
  const { map: weather } = useWeather();
  const { session, user, signOut } = useAuth();

  // Re-run after an account deletion wipes the phone (lib/localData.ts).
  const dataEpoch = useLocalDataEpoch();
  useEffect(() => {
    loadLogs().then(setHunts);
    loadSpots().then(setStoredSpots);
    readJSON<string>(KEYS.teamCode, "BUTTE-7").then((c) => {
      setTeamCode(c);
      setDraft((d) => ({ ...d, teamCode: c }));
    });
  }, [dataEpoch]);

  // `hunts` is the whole logbook (hunt, fish, camp). Bird stats, spots, groups,
  // blinds and the leaderboard only ever see the hunts.
  const huntsOnly = useMemo(() => onlyHunts(hunts), [hunts]);
  const spots = useMemo(() => mergeSpots(storedSpots, huntsOnly), [storedSpots, huntsOnly]);
  const draftActivity = activityOf(draft);
  const places = useMemo(() => {
    const seen = new Map<string, { name: string; county?: string }>();
    for (const h of hunts) {
      if (activityOf(h) !== draftActivity || draftActivity === "hunt") continue;
      const name = h.locationName.trim();
      if (name && !seen.has(normName(name))) seen.set(normName(name), { name, county: h.county });
    }
    return [...seen.values()].slice(0, 12);
  }, [hunts, draftActivity]);
  const editing = editingId ? hunts.find((h) => h.id === editingId) ?? null : null;

  const commit = (list: HuntLog[]) => {
    const sorted = sortHunts(list);
    setHunts(sorted);
    void saveHunts(sorted);
  };

  const commitSpots = (fn: (prev: Spot[]) => Spot[]) =>
    setStoredSpots((prev) => {
      const next = fn(prev);
      void saveSpots(next);
      return next;
    });

  const clearSamples = () => {
    const seedCount = hunts.filter(isSeedHunt).length;
    if (!seedCount) return;
    if (editing && isSeedHunt(editing)) cancelEdit();
    commit(hunts.filter((h) => !isSeedHunt(h)));
    setNotice(`Cleared ${seedCount} sample hunts — logbook now shows only your real hunts.`);
  };

  const restoreSamples = () => {
    const seeds = seedLogs();
    const byId = new Map(hunts.map((h) => [h.id, h]));
    seeds.forEach((h) => byId.set(h.id, h));
    commit([...byId.values()]);
    setNotice(`Restored ${seeds.length} sample hunts for preview.`);
  };

  const patch = (p: Partial<HuntLog>) => setDraft((d) => ({ ...d, ...p }));

  const lastRefuge = useRef("gray-lodge");
  useEffect(() => {
    if (draft.refugeId) lastRefuge.current = draft.refugeId;
  }, [draft.refugeId]);

  /** Switch Hunt / Fish / Camp. Keeps date, weather, party, notes, photo and privacy. */
  const setActivity = (a: Activity) =>
    setDraft((d) => {
      if (activityOf(d) === a) return d;
      const fresh = blankDraft(a === "hunt" ? lastRefuge.current : "gray-lodge", a === "hunt" ? teamCode : "", a);
      const keep = { date: d.date, sky: d.sky, windDir: d.windDir, windMph: d.windMph, tempF: d.tempF, party: d.party, notes: d.notes, photo: d.photo, visibility: d.visibility };
      return { ...fresh, ...keep, id: d.id, createdAt: d.createdAt };
    });

  // Home's "Log a Hunt" (and any ?activity= link) opens the form on that activity — never mid-edit.
  useEffect(() => {
    if (params.tab === "log" && isActivity(params.activity) && !editingId) setActivity(params.activity);
  }, [params.at, params.activity]);

  // "Weather filled in automatically": a new entry for today at a refuge picks
  // up that refuge's live weather. Never the offline baseline, never an edit.
  useEffect(() => {
    if (editingId || draft.sky || draft.tempF || draft.windMph) return;
    if (draft.date !== isoDay(new Date()) || !draft.refugeId) return;
    const w = weather[draft.refugeId];
    if (!w || w.source === "baseline") return;
    patch({ sky: w.sky, windDir: Math.round(w.windDir), windMph: Math.round(w.windMph), tempF: Math.round(w.tempF) });
  }, [editingId, draft.refugeId, draft.date, weather]);
  const bump = (key: CountKey, delta: number) =>
    setDraft((d) => ({ ...d, counts: { ...d.counts, [key]: Math.max(0, (d.counts[key] ?? 0) + delta) } }));

  const svsma = draft.refugeId ? REFUGE_BY_ID[draft.refugeId]?.svsma ?? false : false;
  const zoneId = draft.refugeId ? REFUGE_BY_ID[draft.refugeId]?.zoneId : undefined;
  const limits = bagStatus(draft.counts, draft.party.length, draft.date, svsma, zoneId);
  const worst = worstLevel(limits);

  function startEdit(h: HuntLog) {
    if (!editingId) stash.current = draft;
    setDraft({ ...h, counts: { ...h.counts }, party: [...h.party] });
    setEditingId(h.id);
    setNotice(null);
    setTab("log");
  }

  function finishEdit() {
    setEditingId(null);
    setDraft(stash.current ?? blankDraft("gray-lodge", teamCode));
    stash.current = null;
  }

  function cancelEdit() {
    // A photo picked during the edit but never saved would be orphaned.
    if (draft.photo && draft.photo !== editing?.photo) void deleteHuntPhoto(draft.photo);
    finishEdit();
    setTab("book");
  }

  async function autoFill() {
    setAutoFilling(true);
    let where = draft.refugeId ? REFUGE_BY_ID[draft.refugeId].coords : REFUGES[0].coords;
    let fromGps = false;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === "granted") {
        const pos =
          (await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 })) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        where = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        fromGps = true;
        setFix(where);
      }
    } catch {
      // No fix — fall back to the selected refuge.
    }
    const nearest = REFUGES.reduce((a, b) => (distanceMeters(where, b.coords) < distanceMeters(where, a.coords) ? b : a));
    const w = weather[nearest.id];
    const moveTo = fromGps && distanceMeters(where, nearest.coords) < 15000 && draft.locationKind === "refuge" && draft.refugeId !== nearest.id;
    patch({
      sky: w.sky,
      windDir: Math.round(w.windDir),
      windMph: Math.round(w.windMph),
      tempF: Math.round(w.tempF),
      ...(moveTo ? { refugeId: nearest.id, locationName: nearest.name, blind: "" } : null),
    });
    setNotice(
      `${fromGps ? "GPS" : "Selected refuge"} → ${nearest.short} weather (${w.source === "baseline" ? "offline baseline" : "live"}): ${w.sky}, ${Math.round(w.windMph)} mph from ${cardinal(w.windDir)} (${Math.round(w.windDir)}°), ${Math.round(w.tempF)}°F.`,
    );
    setAutoFilling(false);
  }

  async function saveDraft() {
    const activity = activityOf(draft);
    if (activity !== "hunt") return saveOther(activity);
    // Zero birds is a real result: a skunked hunt saves with no species and no note.
    const party = draft.party.map((p) => p.trim()).filter(Boolean);
    const locationName = draft.refugeId
      ? REFUGE_BY_ID[draft.refugeId].name
      : draft.locationName.trim() || (draft.locationKind === "club" ? "Duck club" : "Free roam");
    const guestNames = (draft.guestNames ?? []).map((n) => n.trim()).filter(Boolean);
    const bands = (draft.bands ?? []).filter((b) => b.number.trim());
    const log: HuntLog = {
      ...draft,
      activity: "hunt",
      fish: undefined,
      fishMethod: undefined,
      nights: undefined,
      county: undefined,
      guestNames: guestNames.length ? guestNames : undefined,
      guestHostId: guestNames.length ? draft.guestHostId : undefined,
      bands: bands.length ? bands : undefined,
      waterLevel: draft.waterLevel?.trim() || undefined,
      sightings: draft.sightings?.trim() || undefined,
      trophies: draft.trophies?.trim() || undefined,
      clientName: draft.clientName?.trim() || undefined,
      id: editing?.id ?? newId("hunt"),
      party: party.length ? party : ["Me"],
      teamCode: cleanTeamName(draft.teamCode),
      blind: draft.blind.trim(),
      counts: migrateCounts(draft.counts),
      end: draft.end || (editing ? "" : hhmm(new Date())),
      locationName,
      createdAt: editing?.createdAt ?? Date.now(),
      updatedAt: editing ? Date.now() : undefined,
      synced: false,
    };
    // Editing replaces the row in place (same id) — never a second copy.
    const next = editing ? hunts.map((h) => (h.id === log.id ? log : h)) : [log, ...hunts];
    commit(next);
    // Group log + club guest days follow the hunt (all on this phone).
    if (log.groupId) groupStore.setGroups((prev) => linkHuntToGroup(prev, log.id, log.groupId));
    groupStore.setGuestDays((prev) => syncGuestDaysForHunt(prev, log, () => newId("guest")));
    // Latest water reading at a blind becomes the blind's current level.
    if (log.blindId && log.waterLevel && log.date >= isoDay(new Date(Date.now() - 2 * 864e5))) {
      groupStore.setBlinds((prev) => prev.map((b) => (b.id === log.blindId ? { ...b, waterLevel: log.waterLevel, updatedAt: Date.now() } : b)));
    }
    if (editing?.photo && editing.photo !== log.photo) void deleteHuntPhoto(editing.photo);
    commitSpots((prev) =>
      upsertSpot(prev, {
        kind: log.locationKind,
        refugeId: log.refugeId,
        name: log.locationName,
        blind: log.blind,
        // Today's GPS fix only describes today's spot, not an older hunt being edited.
        coords: log.locationKind !== "refuge" && !editing ? fix ?? undefined : undefined,
      }),
    );
    if (log.teamCode) {
      setTeamCode(log.teamCode);
      void writeJSON(KEYS.teamCode, log.teamCode);
    }
    const synced = await syncOne(log, next);
    setNotice(`${editing ? "Updated" : "Logged"} ${total(log.counts)} birds at ${locationLabel(log)}${log.blind ? ` · ${log.blind}` : ""}${synced}.`);
    if (editing) finishEdit();
    // Leases and clubs log the same group (and usually the same blind) every time.
    else setDraft({ ...blankDraft(log.refugeId ?? "gray-lodge", log.teamCode), groupId: log.groupId, blindId: log.blindId });
    setTab("book");
  }

  /** Push one saved entry; returns the notice suffix. */
  async function syncOne(log: HuntLog, next: HuntLog[]): Promise<string> {
    if (isSeedHunt(log)) return " · sample hunt, kept on this phone only";
    if (!isSupabaseConfigured) return "";
    if (!session) return " · on this phone — sign in to sync";
    try {
      const ids = await pushHunts([log]);
      if (ids.length) {
        commit(next.map((h) => (ids.includes(h.id) ? { ...h, synced: true } : h)));
        return " · synced to your account";
      }
      if (onLegacySchema()) return " · on this phone — until per-account sync is live, only entries with a team name upload";
      return "";
    } catch (e) {
      return ` · saved on this phone, will sync later (${e instanceof Error ? e.message : String(e)})`;
    }
  }

  /** Fish and camp entries: same store, same sync, none of the hunt-only side effects. */
  async function saveOther(activity: "fish" | "camp") {
    const fish = activity === "fish" ? cleanFish(draft.fish) : undefined;
    const nights = activity === "camp" ? nightsOf(draft) : undefined;
    // Zero fish is a real result too: a skunked trip saves with no catch and no note.
    if (activity === "camp" && !nights && !draft.notes.trim() && !draft.locationName.trim()) {
      setNotice("Add where you camped, the nights, or a note before saving.");
      return;
    }
    const party = draft.party.map((p) => p.trim()).filter(Boolean);
    const log: HuntLog = {
      ...draft,
      activity,
      id: editing?.id ?? newId(activity),
      locationKind: "free",
      refugeId: null,
      locationName: draft.locationName.trim() || (activity === "fish" ? "Fishing spot" : "Campground"),
      // Camp: the site name. Fish: unused. Either way a precise-location field.
      blind: activity === "camp" ? draft.blind.trim() : "",
      county: draft.county?.trim() || undefined,
      party: party.length ? party : ["Me"],
      teamCode: "",
      counts: {},
      fish,
      fishMethod: activity === "fish" ? draft.fishMethod : undefined,
      nights,
      // Hunt-only Build 6 fields never ride on a fish / camp entry.
      blindId: undefined,
      groupId: undefined,
      waterCondition: undefined,
      fieldCondition: undefined,
      waterLevel: undefined,
      sightings: undefined,
      bands: undefined,
      trophies: undefined,
      clientMemberId: undefined,
      clientName: undefined,
      guestHostId: undefined,
      guestNames: undefined,
      createdAt: editing?.createdAt ?? Date.now(),
      updatedAt: editing ? Date.now() : undefined,
      synced: false,
    };
    const next = editing ? hunts.map((h) => (h.id === log.id ? log : h)) : [log, ...hunts];
    commit(next);
    // A hunt switched to fish / camp leaves its group log and guest days.
    if (editing && activityOf(editing) === "hunt") {
      groupStore.setGroups((prev) => prev.map((g) => (g.huntIds.includes(log.id) ? { ...g, huntIds: g.huntIds.filter((id) => id !== log.id) } : g)));
      groupStore.setGuestDays((prev) => dropGuestDaysForHunt(prev, log.id));
    }
    if (editing?.photo && editing.photo !== log.photo) void deleteHuntPhoto(editing.photo);
    const synced = await syncOne(log, next);
    const what = activity === "fish" ? `${fishCount(log)} fish` : `${nights} night${nights === 1 ? "" : "s"}`;
    setNotice(`${editing ? "Updated" : "Logged"} ${what} at ${log.locationName}${synced}.`);
    if (editing) finishEdit();
    else setDraft({ ...blankDraft("gray-lodge", "", activity), county: log.county });
    setTab("book");
  }

  /** Photo changes from the logbook detail apply straight away (local-only, so no sync). */
  function setHuntPhoto(h: HuntLog, photo: string | undefined) {
    commit(hunts.map((x) => (x.id === h.id ? { ...x, photo } : x)));
    if (h.photo && h.photo !== photo) void deleteHuntPhoto(h.photo);
  }

  return (
    <Screen>
      <Header
        eyebrow={`${seasonOf(isoDay(new Date()))} season`}
        title="Logbook"
        right={
          <Pressable onPress={() => setTypesOpen(true)} style={styles.typesBtn} accessibilityLabel="How I hunt" hitSlop={6}>
            <Ionicons name="person-circle-outline" size={18} color={colors.accent} />
            <Text style={styles.typesBtnText} numberOfLines={1}>
              {types.length ? typesLabel(types) : "How I hunt"}
            </Text>
          </Pressable>
        }
      />
      <HowIHuntSheet visible={typesOpen} onClose={() => setTypesOpen(false)} />
      <View style={styles.segment}>
        {(
          [
            ["log", editing ? "Edit" : "Log", editing ? "create" : "add-circle"],
            ["book", "Logbook", "list"],
            ["stats", "Season Stats", "stats-chart"],
          ] as [Tab, string, keyof typeof Ionicons.glyphMap][]
        ).map(([k, label, icon]) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[styles.segBtn, tab === k && styles.segBtnOn]}>
            <Ionicons name={icon} size={15} color={tab === k ? colors.onAccent : colors.inkMuted} />
            <Text style={[styles.segText, tab === k && { color: colors.onAccent }]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.segment, { marginTop: -spacing.sm }]}>
        {tools.map(({ k, label, icon, emph }) => (
          <Pressable key={k} onPress={() => setTab(k)} style={[styles.segBtn, emph && tab !== k && styles.segBtnEmph, tab === k && styles.segBtnOn]}>
            <Ionicons name={icon} size={15} color={tab === k ? colors.onAccent : emph ? colors.accent : colors.inkMuted} />
            <Text style={[styles.segText, emph && { color: colors.ink }, tab === k && { color: colors.onAccent }]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {notice ? (
        <Pressable onPress={() => setNotice(null)} style={styles.notice}>
          <Ionicons name="information-circle" size={18} color={colors.accent} />
          <Text style={[type.body, styles.flex, { fontSize: 14 }]}>{notice}</Text>
        </Pressable>
      ) : null}

      {tab === "log" ? (
        <LogForm
          draft={draft}
          editing={editing}
          onCancelEdit={cancelEdit}
          patch={patch}
          setActivity={setActivity}
          bump={bump}
          limits={limits}
          worst={worst}
          svsma={svsma}
          autoFill={autoFill}
          autoFilling={autoFilling}
          onSave={saveDraft}
          onNotice={setNotice}
          spots={spots}
          places={places}
          onAddBlind={(blind) => {
            commitSpots((prev) => upsertSpot(prev, { kind: draft.locationKind, refugeId: draft.refugeId, name: draft.locationName, blind }));
            patch({ blind });
          }}
          onRemoveBlind={async (spot, blind) => {
            const used = hunts.filter((h) => huntSpotKey(h) === spot.key && normName(h.blind) === normName(blind)).length;
            if (used) {
              setNotice(`“${blind}” is on ${used} logged hunt${used === 1 ? "" : "s"} — edit those hunts to retire it.`);
              return;
            }
            if (await confirm("Remove this blind?", `${blind} · ${spot.name}`, "Remove")) {
              commitSpots((prev) => removeBlind(prev, spot.key, blind));
              if (normName(draft.blind) === normName(blind)) patch({ blind: "" });
            }
          }}
          recentCodes={huntsOnly.map((h) => h.teamCode)}
          userTypes={types}
        />
      ) : tab === "book" ? (
        <Logbook
          hunts={hunts}
          teamCode={teamCode}
          editingId={editingId}
          onClearSamples={clearSamples}
          onRestoreSamples={restoreSamples}
          onEdit={startEdit}
          onPhoto={setHuntPhoto}
          onNotice={setNotice}
          onDelete={async (h) => {
            if (await confirm(`Delete this ${ACTIVITY_BY_ID[activityOf(h)].noun}?`, `${h.date} · ${locationLabel(h)}`)) {
              if (editingId === h.id) finishEdit();
              commit(hunts.filter((x) => x.id !== h.id));
              groupStore.setGuestDays((prev) => dropGuestDaysForHunt(prev, h.id));
              void deleteHuntPhoto(h.photo);
            }
          }}
          accountEmail={user?.email ?? (session ? "your account" : null)}
          typesText={typesLabel(types)}
          onEditTypes={() => setTypesOpen(true)}
          onSignIn={() => router.push("/sign-in")}
          onSignOut={async () => {
            if (await confirm("Sign out?", "Your hunts stay on this phone. Sign back in to sync again.", "Sign out")) {
              try {
                await signOut();
                setNotice("Signed out. Logs stay on this phone until you sign in again.");
              } catch (e) {
                setNotice(`Sign out failed: ${e instanceof Error ? e.message : String(e)}`);
              }
            }
          }}
          onPull={async (code) => {
            if (!isSupabaseConfigured) {
              setNotice(SYNC_OFF_LINE);
              return;
            }
            if (!session) {
              setNotice(SIGN_IN_TO_SYNC);
              router.push("/sign-in");
              return;
            }
            try {
              // Upload hunts logged or edited offline before pulling the account's logs.
              const pending = hunts.filter((h) => !isSeedHunt(h) && !h.synced);
              const pushed = pending.length ? await pushHunts(pending) : [];
              const local = hunts.map((h) => (pushed.includes(h.id) ? { ...h, synced: true } : h));
              if (pushed.length) commit(local);
              // `code` only matters on the pre-migration schema (team_code pull).
              const remote = await pullMyHunts(code);
              const byId = new Map(local.map((h) => [h.id, h]));
              // Photos never leave the phone, so keep ours when the cloud copy lands.
              remote.forEach((h) => {
                const mine = byId.get(h.id);
                byId.set(h.id, mine?.photo ? { ...h, photo: mine.photo } : h);
              });
              commit([...byId.values()]);
              setNotice(`${pushed.length ? `Pushed ${pushed.length} offline hunts · ` : ""}Pulled ${remote.length} hunts from your account.`);
            } catch (e) {
              setNotice(`Sync failed: ${e instanceof Error ? e.message : String(e)}`);
            }
          }}
        />
      ) : tab === "draws" ? (
        <DrawsPanel userId={user?.id ?? null} onNotice={setNotice} emphasis={types.includes("refuge_rat")} />
      ) : tab === "groups" ? (
        <GroupsPanel hunts={huntsOnly} spots={spots} userId={user?.id ?? null} userTypes={types} onNotice={setNotice} />
      ) : tab === "blinds" ? (
        <BlindsPanel hunts={huntsOnly} spots={spots} onNotice={setNotice} emphasis={types.includes("blind_lease")} />
      ) : tab === "board" ? (
        <LeaderboardPanel hunts={huntsOnly} onNotice={setNotice} />
      ) : (
        <Stats hunts={hunts} onClearSamples={clearSamples} />
      )}
    </Screen>
  );
}

// ── Log a hunt / fish / camp ──────────────────────────────────────────────

const ACTIVITY_OPTIONS = ACTIVITIES.map((a) => ({ value: a.id, label: a.label, icon: a.icon }));

const STEP2_TITLE: Record<Activity, string> = { hunt: "What did you shoot?", fish: "What did you catch?", camp: "Your camp" };
const SAVE_LABEL: Record<Activity, string> = { hunt: "Save Hunt", fish: "Save Catch", camp: "Save Camp" };
const WHERE_PLACEHOLDER: Record<Activity, string> = {
  hunt: "e.g. Colusa rice, levee 3",
  fish: "e.g. Sacramento River at Knights Landing",
  camp: "e.g. Lake Almanor · Rocky Point campground",
};

function StepLabel({ n, children, right }: { n: number; children: string; right?: ReactNode }) {
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepNum}>
        <Text style={styles.stepNumText}>{n}</Text>
      </View>
      <Text style={[type.h3, styles.flex]} accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

function LogForm({
  draft,
  editing,
  onCancelEdit,
  patch,
  setActivity,
  bump,
  limits,
  worst,
  svsma,
  autoFill,
  autoFilling,
  onSave,
  onNotice,
  spots,
  places,
  onAddBlind,
  onRemoveBlind,
  recentCodes,
  userTypes,
}: {
  draft: HuntLog;
  editing: HuntLog | null;
  onCancelEdit: () => void;
  patch: (p: Partial<HuntLog>) => void;
  setActivity: (a: Activity) => void;
  bump: (key: CountKey, d: number) => void;
  limits: ReturnType<typeof bagStatus>;
  worst: LimitLevel;
  svsma: boolean;
  autoFill: () => void;
  autoFilling: boolean;
  onSave: () => void;
  onNotice: (s: string) => void;
  spots: Spot[];
  /** Fish / camp places used before, newest first. */
  places: { name: string; county?: string }[];
  onAddBlind: (blind: string) => void;
  onRemoveBlind: (spot: Spot, blind: string) => void;
  recentCodes: string[];
  userTypes: UserTypeId[];
}) {
  const { session } = useAuth();
  const { profile } = useMyProfile();
  const activity = activityOf(draft);
  const isHunt = activity === "hunt";
  const [member, setMember] = useState("");
  const [newBlind, setNewBlind] = useState("");
  const [newFish, setNewFish] = useState("");
  const [whereOpen, setWhereOpen] = useState(false);
  const [weatherOpen, setWeatherOpen] = useState(false);
  const birds = total(draft.counts);
  const codes = uniqueTeams(["BUTTE-7", "YOLO-DAWN", ...recentCodes]);
  const here = spots.find((s) => s.key === spotKey(draft.locationKind, draft.refugeId, draft.locationName)) ?? null;
  const blinds = here?.blinds ?? [];
  const typedBlind = draft.blind.trim() && !blinds.some((b) => normName(b) === normName(draft.blind)) ? draft.blind.trim() : null;
  const savedPlaces = spots.filter((s) => s.kind === draft.locationKind && s.kind !== "refuge");
  const team = draft.teamCode.trim();
  const fish = draft.fish ?? [];
  const nights = nightsOf(draft);
  const hasWeather = !!(draft.sky || draft.tempF || draft.windMph);
  const placeName = isHunt ? (draft.refugeId ? REFUGE_BY_ID[draft.refugeId]?.name ?? draft.locationName : draft.locationName.trim()) : draft.locationName.trim();
  // Nothing picked yet → the picker starts open.
  const showWhere = whereOpen || !placeName;

  const addBlind = () => {
    const b = newBlind.trim();
    if (!b) return;
    if (draft.locationKind !== "refuge" && !draft.locationName.trim()) {
      onNotice("Name the club or spot first, then add its blinds.");
      return;
    }
    onAddBlind(b);
    setNewBlind("");
  };

  const setFish = (next: FishCatch[]) => patch({ fish: next });
  const addFish = (species: string) => {
    const name = species.trim().slice(0, 40);
    if (!name) return;
    const at = fish.findIndex((f) => normName(f.species) === normName(name));
    if (at >= 0) setFish(fish.map((f, i) => (i === at ? { ...f, count: f.count + 1 } : f)));
    else setFish([...fish, { id: newId("fish"), species: name, count: 1 }]);
    setNewFish("");
  };
  const quickFish = FISH_SPECIES.filter((n) => !fish.some((f) => normName(f.species) === normName(n)));

  const addMember = () => {
    if (member.trim()) patch({ party: [...draft.party, member.trim()] });
    setMember("");
  };

  return (
    <View>
      {editing ? (
        <Card style={styles.editBanner}>
          <View style={styles.logHead}>
            <Ionicons name="create" size={18} color={colors.accent} />
            <View style={styles.flex}>
              <Text style={type.h3}>Editing a saved {ACTIVITY_BY_ID[activityOf(editing)].noun}</Text>
              <Text style={type.caption}>
                {editing.date} · {locationLabel(editing)}
                {isSeedHunt(editing) ? " · sample hunt, changes stay on this phone" : editing.synced ? " · saving updates the synced copy" : ""}
              </Text>
            </View>
          </View>
          <Button label="Cancel edit" icon="close" variant="ghost" onPress={onCancelEdit} style={{ marginTop: spacing.sm }} />
        </Card>
      ) : null}

      <SegmentedPicker options={ACTIVITY_OPTIONS} value={activity} onChange={setActivity} style={styles.activityPicker} />

      {/* ── Step 1 · Where? ── */}
      <StepLabel n={1}>Where?</StepLabel>
      <Card>
        <View style={styles.wherePillRow}>
          <View style={styles.wherePill}>
            <Ionicons name="location" size={18} color={colors.primary} />
            <View style={styles.flex}>
              <Text style={styles.wherePillText} numberOfLines={1}>
                {placeName || (isHunt ? "Pick a spot" : activity === "fish" ? "Pick the water" : "Pick the campground")}
              </Text>
              <Text style={type.caption} numberOfLines={1}>
                {new Date(`${draft.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                {isHunt && draft.blind.trim() ? ` · ${draft.blind.trim()}` : ""}
                {!isHunt && draft.county ? ` · ${draft.county} County` : ""}
              </Text>
            </View>
          </View>
          {placeName ? (
            <Pressable onPress={() => setWhereOpen(!whereOpen)} hitSlop={8} accessibilityRole="button" accessibilityLabel={whereOpen ? "Done choosing place" : "Change place"}>
              <Text style={styles.changeLink}>{whereOpen ? "Done" : "Change"}</Text>
            </Pressable>
          ) : null}
        </View>

        {showWhere ? (
          <View style={{ marginTop: spacing.md }}>
            <Field label="Date (YYYY-MM-DD)" value={draft.date} onChange={(v) => patch({ date: v })} />
            {isHunt ? (
              <>
                <View style={styles.chipRow}>
                  {(
                    [
                      ["refuge", "Refuge"],
                      ["club", "Club"],
                      ["free", "Free Roam"],
                    ] as [LocationKind, string][]
                  ).map(([k, label]) => (
                    <Chip
                      key={k}
                      label={label}
                      active={draft.locationKind === k}
                      onPress={() => {
                        if (k === draft.locationKind) return;
                        const r = draft.refugeId ?? "gray-lodge";
                        patch(
                          k === "refuge"
                            ? { locationKind: k, refugeId: r, locationName: REFUGE_BY_ID[r].name, blind: "" }
                            : { locationKind: k, refugeId: null, locationName: "", blind: "" },
                        );
                      }}
                    />
                  ))}
                </View>
                {draft.locationKind === "refuge" ? (
                  <View style={styles.chipRow}>
                    {REFUGES.map((r) => (
                      <Chip
                        key={r.id}
                        label={r.short}
                        active={draft.refugeId === r.id}
                        onPress={() => draft.refugeId !== r.id && patch({ refugeId: r.id, locationName: r.name, blind: "" })}
                      />
                    ))}
                  </View>
                ) : (
                  <>
                    {savedPlaces.length ? (
                      <>
                        <Text style={styles.fieldLabel}>{draft.locationKind === "club" ? "Your clubs" : "Your spots"}</Text>
                        <View style={styles.chipRow}>
                          {savedPlaces.map((sp) => (
                            <Chip
                              key={sp.key}
                              label={sp.name}
                              icon="location"
                              active={here?.key === sp.key}
                              onPress={() => here?.key !== sp.key && patch({ locationName: sp.name, blind: "" })}
                            />
                          ))}
                        </View>
                      </>
                    ) : null}
                    <Field
                      label={draft.locationKind === "club" ? "Club name" : "Spot"}
                      value={draft.locationName}
                      onChange={(v) => patch({ locationName: v })}
                      placeholder={draft.locationKind === "club" ? "e.g. Butte Sink club" : WHERE_PLACEHOLDER.hunt}
                      autoCapitalize="words"
                    />
                  </>
                )}

                <Text style={styles.fieldLabel}>Blind / Pond # {blinds.length ? `· ${blinds.length} saved here` : ""}</Text>
                <View style={styles.chipRow}>
                  <Chip label="No blind" active={!draft.blind.trim()} onPress={() => patch({ blind: "" })} />
                  {blinds.map((b) => (
                    <Chip
                      key={b}
                      label={b}
                      icon="home"
                      active={normName(draft.blind) === normName(b)}
                      onPress={() => patch({ blind: normName(draft.blind) === normName(b) ? "" : b })}
                      onLongPress={() => here && onRemoveBlind(here, b)}
                    />
                  ))}
                  {typedBlind ? <Chip label={typedBlind} icon="home" active /> : null}
                </View>
                <View style={styles.addRow}>
                  <TextInput
                    value={newBlind}
                    onChangeText={setNewBlind}
                    placeholder="Add a blind at this spot (e.g. Spaced Blind 14)"
                    placeholderTextColor={colors.inkFaint}
                    style={[styles.input, styles.flex]}
                    onSubmitEditing={addBlind}
                    returnKeyType="done"
                  />
                  <Button label="Add" icon="add" variant="ghost" onPress={addBlind} />
                </View>
                {blinds.length ? <Text style={[type.caption, { marginTop: -6, marginBottom: spacing.sm }]}>Long-press a blind to remove it.</Text> : null}

                <View style={styles.twoCol}>
                  <Field label="Start" value={draft.start} onChange={(v) => patch({ start: v })} placeholder="06:28" />
                  <Field label="End" value={draft.end} onChange={(v) => patch({ end: v })} placeholder="now" />
                </View>
              </>
            ) : (
              <>
                {places.length ? (
                  <>
                    <Text style={styles.fieldLabel}>{activity === "fish" ? "Your waters" : "Your campgrounds"}</Text>
                    <View style={styles.chipRow}>
                      {places.map((p) => (
                        <Chip
                          key={normName(p.name)}
                          label={p.name}
                          icon="location"
                          active={normName(draft.locationName) === normName(p.name)}
                          onPress={() => patch({ locationName: p.name, county: draft.county || p.county })}
                        />
                      ))}
                    </View>
                  </>
                ) : null}
                <Field
                  label={activity === "fish" ? "Lake, river or spot" : "Campground or area"}
                  value={draft.locationName}
                  onChange={(v) => patch({ locationName: v })}
                  placeholder={WHERE_PLACEHOLDER[activity]}
                  autoCapitalize="words"
                />
                <Field
                  label="County (what friends see)"
                  value={draft.county ?? ""}
                  onChange={(v) => patch({ county: v.replace(/\s*county\s*$/i, "").slice(0, 40) || undefined })}
                  placeholder="e.g. Plumas"
                  autoCapitalize="words"
                  maxLength={40}
                />
                <Text style={[type.caption, { marginTop: -4 }]}>
                  The {activity === "fish" ? "spot" : "campground and site"} stay{activity === "fish" ? "s" : ""} private — friends only see the county.
                </Text>
              </>
            )}
          </View>
        ) : null}
      </Card>

      {/* ── Step 2 · what ── */}
      <StepLabel
        n={2}
        right={
          isHunt ? (
            <Text style={styles.birdTotal}>{birds} birds</Text>
          ) : activity === "fish" ? (
            <Text style={styles.birdTotal}>{fishCount(draft)} fish</Text>
          ) : null
        }
      >
        {STEP2_TITLE[activity]}
      </StepLabel>

      {isHunt ? (
        <>
          <Card style={{ paddingVertical: spacing.sm }}>
            {(["duck", "white", "dark"] as const).map((g) => (
              <View key={g}>
                <Text style={styles.groupLabel}>{g === "duck" ? "Ducks · drakes & hens" : g === "white" ? "White geese" : "Dark geese"}</Text>
                {SPECIES.filter((s) => s.group === g).map((s) => {
                  if (!isSexed(s.id)) {
                    const n = draft.counts[s.id] ?? 0;
                    return (
                      <View key={s.id} style={styles.counterRow}>
                        <Text style={[styles.counterName, n > 0 && { color: colors.inkStrong }]}>{s.name}</Text>
                        <Stepper n={n} name={s.name} onBump={(d) => bump(s.id, d)} />
                      </View>
                    );
                  }
                  const all = speciesCount(draft.counts, s.id);
                  const unsexed = draft.counts[s.id] ?? 0;
                  return (
                    <View key={s.id} style={styles.duckBlock}>
                      <View style={styles.duckHead}>
                        <Text style={[styles.counterName, all > 0 && { color: colors.inkStrong }]}>{s.name}</Text>
                        {all > 0 ? <Text style={styles.duckTotal}>{all}</Text> : null}
                      </View>
                      {(["drake", "hen"] as Sex[]).map((sex) => (
                        <View key={sex} style={styles.sexLine}>
                          <Text style={styles.sexLabel}>{sex === "drake" ? "Drake" : "Hen"}</Text>
                          <Stepper n={draft.counts[countKey(s.id, sex)] ?? 0} name={`${s.name} ${sex}`} onBump={(d) => bump(countKey(s.id, sex), d)} />
                        </View>
                      ))}
                      {unsexed > 0 ? (
                        <View style={styles.sexLine}>
                          <Text style={[styles.sexLabel, { width: undefined, flex: 1 }]}>Unsexed (older log)</Text>
                          <Stepper n={unsexed} name={`${s.name} unsexed`} onBump={(d) => bump(s.id, d)} />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ))}
          </Card>

          {birds === 0 ? (
            <Text style={[type.caption, { marginBottom: spacing.sm }]}>No birds? Leave everything at 0 and save — a skunked hunt still counts in your log and averages.</Text>
          ) : null}

          <SectionLabel>Pacific Flyway daily limits</SectionLabel>
          <Card style={worst === "over" ? { borderColor: colors.danger } : worst === "at" || worst === "near" ? { borderColor: colors.warn } : undefined}>
            <Text style={type.caption}>
              Per-hunter limits × {Math.max(1, draft.party.length)} in the blind{svsma ? " · Sacramento Valley SMA" : ""}. Each hunter may only take their own limit.
              Duck totals count drakes and hens; hen limits count hens only.
            </Text>
            {limits.map((l) => (
              <View key={l.key} style={styles.limitRow}>
                <View style={styles.limitHead}>
                  <Ionicons
                    name={l.level === "over" ? "alert-circle" : l.level === "at" ? "checkmark-circle" : l.level === "near" ? "warning" : l.level === "closed" ? "lock-closed" : "ellipse-outline"}
                    size={14}
                    color={LEVEL_COLOR[l.level]}
                  />
                  <Text style={styles.limitLabel}>{l.label}</Text>
                  <Text style={styles.limitCount}>
                    {l.count} / {l.limit}
                  </Text>
                </View>
                <Bar value={l.count} max={Math.max(l.limit, l.count, 1)} color={LEVEL_COLOR[l.level]} height={5} />
                {l.level === "over" ? (
                  <Text style={[styles.limitNote, { color: colors.danger }]}>{l.note ?? "Over the daily limit — stop shooting this species."}</Text>
                ) : l.level === "at" ? (
                  <Text style={[styles.limitNote, { color: colors.accentDeep }]}>Limit reached.</Text>
                ) : l.level === "near" ? (
                  <Text style={[styles.limitNote, { color: colors.warn }]}>One away from the limit.</Text>
                ) : l.note ? (
                  <Text style={styles.limitNote}>{l.note}</Text>
                ) : null}
              </View>
            ))}
          </Card>
        </>
      ) : activity === "fish" ? (
        <>
          <Card style={{ paddingVertical: spacing.sm }}>
            {fish.length === 0 ? <Text style={[type.body, { color: colors.inkMuted, marginVertical: spacing.sm }]}>Tap a species to add it.</Text> : null}
            {fish.map((f, i) => (
              <View key={f.id} style={styles.duckBlock}>
                <View style={styles.counterRow}>
                  <Pressable
                    onPress={() => setFish(fish.filter((_, j) => j !== i))}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${f.species}`}
                    style={{ marginRight: spacing.sm }}
                  >
                    <Ionicons name="close-circle-outline" size={22} color={colors.inkFaint} />
                  </Pressable>
                  <Text style={[styles.counterName, { color: colors.inkStrong }]} numberOfLines={1}>
                    {f.species}
                  </Text>
                  <Counter value={f.count} label={f.species} onChange={(v) => setFish(fish.map((x, j) => (j === i ? { ...x, count: v } : x)))} />
                </View>
                <View style={styles.twoCol}>
                  <DecimalField
                    label="Biggest · length (in)"
                    value={f.lengthIn}
                    onChange={(n) => setFish(fish.map((x, j) => (j === i ? { ...x, lengthIn: n } : x)))}
                  />
                  <DecimalField label="Weight (lb)" value={f.weightLb} onChange={(n) => setFish(fish.map((x, j) => (j === i ? { ...x, weightLb: n } : x)))} />
                </View>
              </View>
            ))}
            <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Add a species</Text>
            <View style={styles.chipRow}>
              {quickFish.map((n) => (
                <Chip key={n} label={n} icon="add" onPress={() => addFish(n)} />
              ))}
            </View>
            <View style={styles.addRow}>
              <TextInput
                value={newFish}
                onChangeText={setNewFish}
                placeholder="Other species"
                placeholderTextColor={colors.inkFaint}
                style={[styles.input, styles.flex]}
                onSubmitEditing={() => addFish(newFish)}
                returnKeyType="done"
                autoCapitalize="words"
              />
              <Button label="Add" icon="add" variant="ghost" onPress={() => addFish(newFish)} />
            </View>
            <Text style={styles.fieldLabel}>Method</Text>
            <View style={styles.chipRow}>
              {FISH_METHODS.map((m) => (
                <Chip key={m.id} label={m.label} active={draft.fishMethod === m.id} onPress={() => patch({ fishMethod: draft.fishMethod === m.id ? undefined : m.id })} />
              ))}
            </View>
          </Card>

          {fishCount(draft) === 0 ? (
            <Text style={[type.caption, { marginBottom: spacing.sm }]}>No fish? Leave it at 0 and save — a skunked trip still counts in your log and averages.</Text>
          ) : null}
        </>
      ) : (
        <Card>
          <Field label="Site (optional)" value={draft.blind} onChange={(v) => patch({ blind: v })} placeholder="e.g. Site 14" autoCapitalize="words" />
          <View style={[styles.counterRow, { borderBottomWidth: 0 }]}>
            <Text style={[styles.counterName, { color: colors.inkStrong, fontSize: 17 }]}>Nights</Text>
            <Counter value={nights} label="Nights" onChange={(v) => patch({ nights: v })} max={60} />
          </View>
          <Text style={[styles.fieldLabel, { marginTop: spacing.sm }]}>Camp notes</Text>
          <TextInput
            value={draft.notes}
            onChangeText={(v) => patch({ notes: v })}
            placeholder="Water, shade, bugs, who snored, what you'd bring next time."
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
            multiline
          />
        </Card>
      )}

      {/* ── Weather ── */}
      <Card tone="soft" style={styles.weatherCard}>
        <View style={styles.weatherRow}>
          <Ionicons name="partly-sunny-outline" size={22} color={colors.primaryDark} />
          <Text style={[type.body, styles.flex]}>
            {hasWeather
              ? `Weather filled in automatically: ${[draft.tempF ? `${Math.round(draft.tempF)}°F` : "", draft.windMph ? `${cardinal(draft.windDir)} wind ${Math.round(draft.windMph)} mph` : "calm", draft.sky].filter(Boolean).join(", ")}`
              : "No weather yet — tap Use my location, or add it by hand."}
          </Text>
        </View>
        <View style={styles.weatherBtns}>
          <Chip label={autoFilling ? "Reading…" : "Use my location"} icon="locate" onPress={autoFill} />
          <Chip label={weatherOpen ? "Done" : "Edit"} icon={weatherOpen ? "checkmark" : "create-outline"} onPress={() => setWeatherOpen(!weatherOpen)} />
        </View>
        {weatherOpen ? (
          <View style={{ marginTop: spacing.sm }}>
            <View style={styles.twoCol}>
              <Field label="Sky" value={draft.sky} onChange={(v) => patch({ sky: v })} placeholder="Overcast" />
              <Field label="Temp °F" value={draft.tempF ? String(draft.tempF) : ""} onChange={(v) => patch({ tempF: Number(v) || 0 })} keyboard="numeric" />
            </View>
            <View style={styles.twoCol}>
              <Field label="Wind mph" value={draft.windMph ? String(draft.windMph) : ""} onChange={(v) => patch({ windMph: Number(v) || 0 })} keyboard="numeric" />
              <Field
                label={`Wind from ° (${cardinal(draft.windDir)})`}
                value={draft.windDir ? String(draft.windDir) : ""}
                onChange={(v) => patch({ windDir: (Number(v) || 0) % 360 })}
                keyboard="numeric"
              />
            </View>
          </View>
        ) : null}
      </Card>

      {/* ── Who went ── */}
      <SectionLabel>{isHunt ? "Hunt party & blind group" : "Who went"}</SectionLabel>
      <Card>
        <View style={styles.chipRow}>
          {draft.party.map((p, i) => (
            <Chip key={`${p}-${i}`} label={`${p}  ✕`} onPress={() => patch({ party: draft.party.filter((_, j) => j !== i) })} />
          ))}
        </View>
        <View style={styles.addRow}>
          <TextInput
            value={member}
            onChangeText={setMember}
            placeholder={isHunt ? "Add hunter" : "Add someone"}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, styles.flex]}
            onSubmitEditing={addMember}
          />
          <Button label="Add" icon="person-add" variant="ghost" onPress={addMember} />
        </View>
        {isHunt ? (
          <>
            <Field
              label="Team / Blind Group Name"
              value={draft.teamCode}
              onChange={(v) => patch({ teamCode: v })}
              placeholder="e.g. Butte Sink Crew"
              autoCapitalize="words"
              maxLength={TEAM_NAME_MAX}
            />
            {team ? (
              <Text style={[type.caption, { marginTop: -4, marginBottom: spacing.sm }]}>
                {teamSyncable(team)
                  ? teamKey(team) !== team
                    ? `Group key ${teamKey(team)} — use “${team}” on every hunt with this crew to keep them together.`
                    : "Use the same name on every hunt with this crew to keep them together."
                  : "Use at least two letters or numbers for a group name."}
              </Text>
            ) : null}
            <View style={styles.chipRow}>
              {codes.map((c) => (
                <Chip key={teamKey(c)} label={c} active={sameTeam(draft.teamCode, c)} onPress={() => patch({ teamCode: c })} />
              ))}
            </View>
          </>
        ) : null}
      </Card>

      {isHunt ? <BlindDetails draft={draft} patch={patch} userTypes={userTypes} onNotice={onNotice} /> : null}

      <SectionLabel>Photo</SectionLabel>
      <PhotoControls
        photo={draft.photo}
        onChange={(photo) => patch({ photo })}
        onNotice={onNotice}
        // The saved entry's own photo is only deleted on Save, so Cancel can't lose it.
        onDiscard={(old) => old !== editing?.photo && void deleteHuntPhoto(old)}
        dashed
      />

      {activity !== "camp" ? (
        <>
          <SectionLabel>Notes</SectionLabel>
          <TextInput
            value={draft.notes}
            onChangeText={(v) => patch({ notes: v })}
            placeholder={isHunt ? "How the birds worked, what the spread looked like, what you'd change." : "What they hit, depth, water color, what you'd change."}
            placeholderTextColor={colors.inkFaint}
            style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
            multiline
          />
        </>
      ) : null}

      <SectionLabel>Who sees this</SectionLabel>
      <Card>
        <VisibilityPicker value={draft.visibility} onChange={(v) => patch({ visibility: v })} inherit={profile.logbookPrivacy} />
        <Text style={[type.caption, { marginTop: 4 }]}>
          {isHunt
            ? "Outside your groups it's the area and the birds — never GPS, blind or notes."
            : activity === "fish"
              ? "Outside your groups it's the county and the catch — never the spot or notes."
              : "Outside your groups it's the county and the nights — never the campground, site or notes."}
          {isHunt && draft.groupId ? " The group log follows the group's roles either way." : ""}
        </Text>
      </Card>
      <BigButton label={editing ? "Save changes" : SAVE_LABEL[activity]} icon="checkmark" onPress={onSave} style={{ marginTop: spacing.lg }} />
      {editing ? <Button label="Cancel edit" icon="close" variant="ghost" onPress={onCancelEdit} style={{ marginTop: spacing.sm }} /> : null}
      <Text style={[type.caption, { marginTop: spacing.sm, textAlign: "center" }]}>
        Saved on this phone first — works with zero bars.
        {isSupabaseConfigured ? (session ? " Entries sync to your account; photos stay on this phone." : ` ${SYNC_LINE}`) : ""}
      </Text>
      <PrivacyLine />
    </View>
  );
}

// ── Blind, water & client (Build 6, all optional) ─────────────────────────

const WATER_LABEL = Object.fromEntries(WATER_CONDITIONS.map((w) => [w.id, w.label]));
const FIELD_LABEL = Object.fromEntries(FIELD_CONDITIONS.map((w) => [w.id, w.label]));

function BlindDetails({
  draft,
  patch,
  userTypes,
  onNotice,
}: {
  draft: HuntLog;
  patch: (p: Partial<HuntLog>) => void;
  userTypes: UserTypeId[];
  onNotice: (s: string) => void;
}) {
  const { groups, blinds, guestDays } = useGroupStore();
  const wantsOpen = userTypes.some((t) => t !== "refuge_rat") || hasBlindDetails(draft);
  const [openPick, setOpen] = useState<boolean | null>(null);
  const open = openPick ?? wantsOpen;
  const [band, setBand] = useState("");
  const [bandSp, setBandSp] = useState("");
  const loggable = groups.filter((g) => groupCan.log(g));
  const g = groups.find((x) => x.id === draft.groupId);
  const blindChoices = blinds.filter((b) => (draft.groupId ? b.groupId === draft.groupId : !b.groupId || !groups.some((x) => x.id === b.groupId)));
  const clients = g?.type === "guide_service" ? g.members.filter((m) => m.role === "client") : [];
  const hosts = g?.type === "duck_club" ? g.members.filter((m) => m.role !== "guest" && m.role !== "client") : [];
  const guestText = (draft.guestNames ?? []).join(", ");
  const guestCount = (draft.guestNames ?? []).filter((n) => n.trim()).length;
  const limit = g?.guestDayLimit ?? DEFAULT_GUEST_LIMIT;
  const usedBefore =
    g && draft.guestHostId ? guestDaysUsed(guestDays.filter((x) => x.huntId !== draft.id || !draft.id), g.id, draft.guestHostId, draft.date) : 0;

  const filled = [
    g ? g.name : "",
    blinds.find((b) => b.id === draft.blindId)?.name ?? "",
    draft.waterCondition ? `water ${WATER_LABEL[draft.waterCondition]}` : "",
    draft.sightings ? "sightings" : "",
    draft.bands?.length ? `${draft.bands.length} band${draft.bands.length === 1 ? "" : "s"}` : "",
    draft.clientName ? `client ${draft.clientName}` : "",
    guestCount ? `${guestCount} guest${guestCount === 1 ? "" : "s"}` : "",
  ].filter(Boolean);

  function addBand() {
    const n = band.trim();
    if (!n) return;
    patch({ bands: [...(draft.bands ?? []), { id: newId("band"), number: n, species: bandSp.trim() || undefined, clientName: draft.clientName?.trim() || undefined }] });
    setBand("");
    setBandSp("");
  }

  return (
    <>
      <SectionLabel
        right={<Chip label={open ? "Hide" : "Show"} icon={open ? "chevron-up" : "chevron-down"} onPress={() => setOpen(!open)} />}
      >
        Blind, water & sightings
      </SectionLabel>
      {!open ? (
        <Pressable onPress={() => setOpen(true)}>
          <Card>
            <Text style={type.caption}>
              {filled.length ? filled.join(" · ") : "Optional — group & blind, water and field conditions, what you saw, bands, clients, guests."}
            </Text>
          </Card>
        </Pressable>
      ) : (
        <Card>
          {loggable.length ? (
            <>
              <Text style={styles.fieldLabel}>Group log</Text>
              <View style={styles.chipRow}>
                <Chip label="None" active={!draft.groupId} onPress={() => patch({ groupId: undefined, blindId: undefined, clientMemberId: undefined, guestHostId: undefined })} />
                {loggable.map((x) => (
                  <Chip
                    key={x.id}
                    label={x.name}
                    icon="people"
                    active={draft.groupId === x.id}
                    onPress={() =>
                      patch({
                        groupId: x.id,
                        blindId: blinds.find((b) => b.id === draft.blindId)?.groupId === x.id ? draft.blindId : undefined,
                        guestHostId: x.type === "duck_club" ? draft.guestHostId ?? x.meId : undefined,
                      })
                    }
                  />
                ))}
              </View>
              {g ? <Text style={[type.caption, { marginTop: -4, marginBottom: spacing.sm }]}>{GROUP_TYPE_LABEL[g.type]} — this hunt joins its shared log on this phone.</Text> : null}
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Blind {blindChoices.length ? "" : "· add blinds on the Blinds tab"}</Text>
          {blindChoices.length ? (
            <View style={styles.chipRow}>
              <Chip label="None" active={!draft.blindId} onPress={() => patch({ blindId: undefined })} />
              {blindChoices.map((b) => (
                <Chip
                  key={b.id}
                  label={b.name}
                  icon="home"
                  active={draft.blindId === b.id}
                  onPress={() =>
                    draft.blindId === b.id
                      ? patch({ blindId: undefined })
                      : patch({ blindId: b.id, blind: draft.blind.trim() ? draft.blind : b.name, waterLevel: draft.waterLevel || b.waterLevel })
                  }
                />
              ))}
            </View>
          ) : null}

          <Text style={styles.fieldLabel}>Water</Text>
          <View style={styles.chipRow}>
            {WATER_CONDITIONS.map((w) => (
              <Chip key={w.id} label={w.label} active={draft.waterCondition === w.id} onPress={() => patch({ waterCondition: draft.waterCondition === w.id ? undefined : w.id })} />
            ))}
          </View>
          <Field label="Water level (optional)" value={draft.waterLevel ?? ""} onChange={(v) => patch({ waterLevel: v })} placeholder="18 in at the gauge" />
          <Text style={styles.fieldLabel}>Field</Text>
          <View style={styles.chipRow}>
            {FIELD_CONDITIONS.map((f) => (
              <Chip key={f.id} label={f.label} active={draft.fieldCondition === f.id} onPress={() => patch({ fieldCondition: draft.fieldCondition === f.id ? undefined : f.id })} />
            ))}
          </View>
          <Field label="Bird sightings" value={draft.sightings ?? ""} onChange={(v) => patch({ sightings: v })} placeholder="500 specs north at 7, pintail high all morning" />

          {g?.type === "guide_service" ? (
            <>
              <Text style={styles.fieldLabel}>Client</Text>
              {clients.length ? (
                <View style={styles.chipRow}>
                  {clients.map((m) => (
                    <Chip
                      key={m.id}
                      label={m.name}
                      icon="person"
                      active={draft.clientMemberId === m.id}
                      onPress={() =>
                        draft.clientMemberId === m.id ? patch({ clientMemberId: undefined, clientName: undefined }) : patch({ clientMemberId: m.id, clientName: m.name })
                      }
                    />
                  ))}
                </View>
              ) : null}
              <Field label="Client name" value={draft.clientName ?? ""} onChange={(v) => patch({ clientName: v, clientMemberId: undefined })} placeholder="Dave S." autoCapitalize="words" />
              <Field label="Trophies" value={draft.trophies ?? ""} onChange={(v) => patch({ trophies: v })} placeholder="Bull sprig for the wall, first limit" />
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Bands {draft.bands?.length ? `· ${draft.bands.length}` : ""}</Text>
          {(draft.bands ?? []).map((b) => (
            <View key={b.id} style={styles.bandRow}>
              <Text style={[type.body, styles.flex, { fontSize: 14 }]}>
                🏷 {b.number}
                {b.species ? ` · ${b.species}` : ""}
                {b.clientName ? ` · ${b.clientName}` : ""}
              </Text>
              <Pressable onPress={() => patch({ bands: (draft.bands ?? []).filter((x) => x.id !== b.id) })} hitSlop={8} accessibilityLabel="Remove band">
                <Ionicons name="close" size={16} color={colors.inkFaint} />
              </Pressable>
            </View>
          ))}
          <View style={styles.addRow}>
            <TextInput value={band} onChangeText={setBand} placeholder="Band #" placeholderTextColor={colors.inkFaint} style={[styles.input, styles.flex]} />
            <TextInput value={bandSp} onChangeText={setBandSp} placeholder="Species" placeholderTextColor={colors.inkFaint} style={[styles.input, styles.flex]} />
            <Button label="Add" icon="pricetag" variant="ghost" onPress={addBand} />
          </View>

          {g?.type === "duck_club" ? (
            <>
              <Text style={styles.fieldLabel}>Guests · host</Text>
              <View style={styles.chipRow}>
                {hosts.map((m) => (
                  <Chip key={m.id} label={m.name} icon="person" active={draft.guestHostId === m.id} onPress={() => patch({ guestHostId: m.id })} />
                ))}
              </View>
              <Field
                label="Guest names (comma-separated)"
                value={guestText}
                onChange={(v) => patch({ guestNames: v.split(",").map((x) => x.trimStart()) })}
                placeholder="Rick P., Sam"
                autoCapitalize="words"
              />
              {draft.guestHostId && guestCount ? (
                <Text style={[type.caption, { marginTop: -4, color: usedBefore + guestCount > limit ? colors.danger : usedBefore + guestCount === limit ? colors.warn : colors.inkMuted }]}>
                  {memberName(g, draft.guestHostId)}: {usedBefore + guestCount} of {limit} guest days this season
                  {usedBefore + guestCount > limit ? " — over the club limit." : usedBefore + guestCount === limit ? " — at the limit." : "."}
                </Text>
              ) : null}
            </>
          ) : null}
          {!loggable.length && userTypes.some((t) => t !== "refuge_rat") ? (
            <Pressable onPress={() => onNotice("Start your lease, guide service or club on the Groups tab, then pick it here.")}>
              <Text style={[type.caption, { marginTop: spacing.sm, color: colors.accent }]}>No groups yet — set one up on the Groups tab.</Text>
            </Pressable>
          ) : null}
        </Card>
      )}
    </>
  );
}

/** Build 6 details on an opened logbook entry. */
function HuntExtras({ h }: { h: HuntLog }) {
  const { groups, blinds } = useGroupStore();
  const { profile } = useMyProfile();
  const g = groups.find((x) => x.id === h.groupId);
  const b = blinds.find((x) => x.id === h.blindId);
  const lines = [
    g ? `Group: ${g.name}` : "",
    b ? `Blind: ${b.name}${b.property ? ` · ${b.property}` : ""}` : "",
    [h.waterCondition ? `Water ${WATER_LABEL[h.waterCondition]}` : "", h.waterLevel ?? "", h.fieldCondition ? `Field ${FIELD_LABEL[h.fieldCondition]}` : ""].filter(Boolean).join(" · "),
    h.sightings ? `Saw: ${h.sightings}` : "",
    h.clientName ? `Client: ${h.clientName}` : "",
    h.bands?.length ? `Bands: ${h.bands.map((x) => `${x.number}${x.species ? ` (${x.species})` : ""}`).join(", ")}` : "",
    h.trophies ? `Trophies: ${h.trophies}` : "",
    h.guestNames?.length ? `Guests: ${h.guestNames.join(", ")}${g && h.guestHostId ? ` (with ${memberName(g, h.guestHostId)})` : ""}` : "",
    `Who sees it: ${VISIBILITY_LABEL[effectiveVisibility(h, profile.logbookPrivacy)]}${h.visibility ? "" : " (default)"}`,
  ].filter(Boolean);
  if (!lines.length) return null;
  return (
    <View style={{ marginTop: 6 }}>
      {lines.map((l) => (
        <Text key={l} style={type.caption}>
          {l}
        </Text>
      ))}
    </View>
  );
}

/** Big round (−) n (+) — the shared design-system Counter. */
function Stepper({ n, name, onBump }: { n: number; name: string; onBump: (d: number) => void }) {
  return <Counter value={n} label={name} onChange={(v) => onBump(v - n)} />;
}

function PrivacyLine() {
  return (
    <View style={styles.privacyLine}>
      <Ionicons name="lock-closed" size={12} color={colors.inkFaint} />
      <Text style={[type.caption, { fontSize: 12 }]}>{PRIVACY_LINE}</Text>
    </View>
  );
}

/** Add / replace / remove a hunt photo. `onDiscard` gets the file being replaced or removed. */
function PhotoControls({
  photo,
  onChange,
  onNotice,
  onDiscard,
  dashed,
}: {
  photo?: string;
  onChange: (photo: string | undefined) => void;
  onNotice: (s: string) => void;
  onDiscard?: (old: string) => void;
  /** Log form: an empty photo is a dashed "Add photo (optional)" box. */
  dashed?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const uri = photoUri(photo);

  async function pick(source: PhotoSource) {
    setBusy(true);
    const res = await pickHuntPhoto(source);
    setBusy(false);
    if (res.status === "ok") {
      if (photo) onDiscard?.(photo);
      onChange(res.photo);
    } else if (res.status === "denied") {
      explainDenied(res.source);
    } else if (res.status === "error") {
      onNotice(`Couldn't add the photo: ${res.message}`);
    }
  }

  if (dashed && !uri) {
    return (
      <View style={styles.photoDashed}>
        <Ionicons name="camera-outline" size={30} color={colors.tan} />
        <Text style={[type.title, { color: colors.inkMuted }]}>Add photo (optional)</Text>
        <View style={[styles.photoBtns, { alignSelf: "stretch" }]}>
          <Button label="Camera" icon="camera" variant="ghost" onPress={() => pick("camera")} disabled={busy} style={styles.flex} />
          <Button label="Library" icon="images" variant="ghost" onPress={() => pick("library")} disabled={busy} style={styles.flex} />
        </View>
        <Text style={type.caption}>Stays on this phone — never uploaded.</Text>
      </View>
    );
  }

  return (
    <View>
      {uri ? <Image source={{ uri }} style={styles.photo} resizeMode="cover" accessibilityLabel="Photo" /> : null}
      <View style={styles.photoBtns}>
        <Button label={uri ? "Retake" : "Camera"} icon="camera" variant="ghost" onPress={() => pick("camera")} disabled={busy} style={styles.flex} />
        <Button label={uri ? "Replace" : "Library"} icon="images" variant="ghost" onPress={() => pick("library")} disabled={busy} style={styles.flex} />
      </View>
      {uri ? (
        <Button
          label="Remove photo"
          icon="trash"
          variant="danger"
          onPress={async () => {
            if (!(await confirm("Remove this photo?", "It's only stored on this phone.", "Remove"))) return;
            if (photo) onDiscard?.(photo);
            onChange(undefined);
          }}
          style={{ marginTop: spacing.sm }}
        />
      ) : (
        <Text style={[type.caption, { marginTop: spacing.sm }]}>Optional. Stays on this phone — never uploaded with team sync.</Text>
      )}
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  keyboard,
  autoCapitalize,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  keyboard?: "numeric" | "decimal";
  autoCapitalize?: "characters" | "words";
  maxLength?: number;
}) {
  return (
    <View style={[styles.field, styles.flex]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        keyboardType={keyboard === "numeric" ? "numeric" : keyboard === "decimal" ? "decimal-pad" : "default"}
        autoCapitalize={autoCapitalize ?? "sentences"}
        maxLength={maxLength}
        style={styles.input}
      />
    </View>
  );
}

/** Optional positive decimal ("2.5"). Keeps the typed text so "2." isn't eaten mid-entry. */
function DecimalField({ label, value, onChange }: { label: string; value: number | undefined; onChange: (n: number | undefined) => void }) {
  const parse = (t: string) => {
    const n = Number(t.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const [text, setText] = useState(value ? String(value) : "");
  // Follow outside changes (edit another entry), not our own keystrokes.
  useEffect(() => {
    if (parse(text) !== value) setText(value ? String(value) : "");
  }, [value]);
  return (
    <Field
      label={label}
      value={text}
      onChange={(v) => {
        const t = v.replace(/[^0-9.,]/g, "").slice(0, 6);
        setText(t);
        onChange(parse(t));
      }}
      placeholder="optional"
      keyboard="decimal"
    />
  );
}

// ── Logbook ───────────────────────────────────────────────────────────────

type ActivityFilter = "ALL" | Activity;

/** All / Hunt / Fish / Camp filter chips, with counts. */
function ActivityChips({ value, onChange, counts }: { value: ActivityFilter; onChange: (v: ActivityFilter) => void; counts: Record<ActivityFilter, number> }) {
  return (
    <View style={styles.chipRow}>
      <Chip label={`All (${counts.ALL})`} active={value === "ALL"} onPress={() => onChange("ALL")} />
      {ACTIVITIES.map((a) => (
        <Chip key={a.id} label={`${a.label} (${counts[a.id]})`} icon={a.icon} active={value === a.id} onPress={() => onChange(a.id)} />
      ))}
    </View>
  );
}

function Logbook({
  hunts,
  teamCode,
  editingId,
  onClearSamples,
  onRestoreSamples,
  onEdit,
  onPhoto,
  onNotice,
  onDelete,
  onPull,
  accountEmail,
  onSignIn,
  onSignOut,
  typesText,
  onEditTypes,
}: {
  typesText: string;
  onEditTypes: () => void;
  hunts: HuntLog[];
  teamCode: string;
  editingId: string | null;
  onClearSamples: () => void;
  onRestoreSamples: () => void;
  onEdit: (h: HuntLog) => void;
  onPhoto: (h: HuntLog, photo: string | undefined) => void;
  onNotice: (s: string) => void;
  onDelete: (h: HuntLog) => void;
  onPull: (code: string) => void;
  accountEmail: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  const [picked, setFilter] = useState<string>("ALL");
  const [act, setAct] = useState<ActivityFilter>("ALL");
  const [open, setOpen] = useState<string | null>(null);
  const mix = activityMix(hunts);
  const ofAct = hunts.filter((h) => act === "ALL" || activityOf(h) === act);
  // Team chips only mean something for hunts.
  const codes = act === "ALL" || act === "hunt" ? uniqueTeams(onlyHunts(hunts).map((h) => h.teamCode)) : [];
  // A team chip can vanish (e.g. after clearing sample hunts) — fall back to All.
  const filter = picked === "ALL" || codes.some((c) => sameTeam(c, picked)) ? picked : "ALL";
  const list = ofAct.filter((h) => filter === "ALL" || sameTeam(h.teamCode, filter));
  const seedCount = hunts.filter(isSeedHunt).length;

  return (
    <View>
      <PrivacyLine />
      <ActivityChips value={act} onChange={setAct} counts={{ ALL: hunts.length, ...mix }} />
      {codes.length ? (
        <View style={styles.chipRow}>
          <Chip label="Every crew" active={filter === "ALL"} onPress={() => setFilter("ALL")} />
          {codes.map((c) => (
            <Chip key={teamKey(c)} label={c} icon="people" active={filter !== "ALL" && sameTeam(filter, c)} onPress={() => setFilter(c)} />
          ))}
        </View>
      ) : null}
      <Card>
        <Pressable onPress={onEditTypes} style={styles.accountRow} accessibilityLabel="Edit how I hunt">
          <Ionicons name="compass-outline" size={18} color={colors.accent} />
          <Text style={[type.body, styles.flex]} numberOfLines={1}>
            How I hunt: <Text style={{ color: colors.accent }}>{typesText}</Text>
          </Text>
          <Ionicons name="create-outline" size={16} color={colors.inkMuted} />
        </Pressable>
        <View style={styles.hair} />
        <Text style={type.eyebrow}>Account</Text>
        {!isSupabaseConfigured ? (
          <Text style={[type.body, { color: colors.inkMuted, marginTop: 4 }]}>{SYNC_OFF_LINE}</Text>
        ) : accountEmail ? (
          <>
            <View style={styles.accountRow}>
              <Ionicons name="person-circle" size={22} color={colors.good} />
              <Text style={[type.body, styles.flex]} numberOfLines={1}>
                {accountEmail}
              </Text>
            </View>
            <Button label="Sync my hunts" icon="cloud-download" onPress={() => onPull(filter === "ALL" ? teamCode : filter)} style={{ marginTop: spacing.sm }} />
            <Button label="Sign out" icon="log-out" variant="ghost" onPress={onSignOut} style={{ marginTop: spacing.sm }} />
          </>
        ) : (
          <>
            <Text style={[type.body, { color: colors.inkMuted, marginTop: 4 }]}>{SYNC_LINE}</Text>
            <Button label="Sign in to sync" icon="log-in" onPress={onSignIn} style={{ marginTop: spacing.sm }} />
          </>
        )}
      </Card>
      {seedCount > 0 ? (
        <Button
          label={`Clear ${seedCount} sample hunts`}
          icon="trash-bin"
          variant="ghost"
          onPress={onClearSamples}
          style={{ marginBottom: spacing.md }}
        />
      ) : null}
      {list.length === 0 ? (
        <Card>
          <Text style={type.h3}>
            {hunts.length === 0
              ? "Nothing logged yet"
              : filter !== "ALL"
                ? `No ${filter} hunts yet`
                : act === "fish"
                  ? "No fishing logged yet"
                  : act === "camp"
                    ? "No camping logged yet"
                    : "No hunts logged yet"}
          </Text>
          <Text style={[type.body, { marginTop: 6, color: colors.inkMuted }]}>
            {filter !== "ALL"
              ? "Sync your blind group or log a hunt with this team name."
              : "Tap Log, pick Hunt, Fish or Camp — it saves on this phone first, even with zero bars."}
          </Text>
        </Card>
      ) : null}
      {list.map((h) => {
        const a = activityOf(h);
        const tally = entryTally(h);
        const isOpen = open === h.id;
        const present = SPECIES.filter((s) => speciesCount(h.counts, s.id) > 0);
        const top = present.map((s) => `${speciesCount(h.counts, s.id)} ${s.chartName}`);
        const uri = photoUri(h.photo);
        return (
          <Pressable key={h.id} onPress={() => setOpen(isOpen ? null : h.id)}>
            <Card style={editingId === h.id ? { borderColor: colors.accent } : undefined}>
              <View style={styles.logHead}>
                <View style={styles.actIcon} accessibilityLabel={ACTIVITY_BY_ID[a].label}>
                  <Ionicons name={ACTIVITY_BY_ID[a].icon} size={20} color={colors.primaryDark} />
                </View>
                <View style={styles.flex}>
                  <Text style={type.caption}>
                    {new Date(`${h.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" })}
                    {a === "hunt" ? ` · ${seasonOf(h.date)}` : ` · ${ACTIVITY_BY_ID[a].label}`}
                  </Text>
                  <Text style={type.h3}>
                    {locationLabel(h)}
                    {h.blind ? ` · ${h.blind}` : ""}
                  </Text>
                </View>
                {uri && !isOpen ? <Image source={{ uri }} style={styles.thumb} /> : null}
                <View style={styles.logBirds}>
                  <Text style={styles.logBirdsN}>{tally.n}</Text>
                  <Text style={type.caption}>{tally.unit}</Text>
                </View>
              </View>
              <View style={styles.logMeta}>
                {isSeedHunt(h) ? (
                  <View style={styles.demoBadge}>
                    <Text style={styles.demoBadgeText}>DEMO</Text>
                  </View>
                ) : null}
                {h.teamCode ? (
                  <View style={styles.teamBadge}>
                    <Text style={styles.teamBadgeText}>{h.teamCode}</Text>
                  </View>
                ) : null}
                <Text style={type.caption}>
                  {[h.party.join(", "), h.sky, h.windMph ? `${h.windMph} mph ${cardinal(h.windDir)}` : "", h.tempF ? `${h.tempF}°F` : ""].filter(Boolean).join(" · ")}
                  {h.synced ? " · ☁︎" : ""}
                </Text>
              </View>
              <Text style={[type.body, { fontSize: 14, color: colors.inkMuted }]} numberOfLines={isOpen ? undefined : 1}>
                {a === "fish"
                  ? [fishSummary(h.fish) || "No fish", FISH_METHODS.find((m) => m.id === h.fishMethod)?.label].filter(Boolean).join(" · ")
                  : a === "camp"
                    ? `${nightsOf(h)} night${nightsOf(h) === 1 ? "" : "s"}${h.county ? ` · ${h.county} County` : ""}`
                    : top.join(" · ") || "No birds"}
              </Text>
              {isOpen ? (
                <View style={{ marginTop: spacing.sm }}>
                  {a === "hunt" ? (
                    <Text style={type.caption}>
                      {h.start}–{h.end}
                      {h.locationKind !== "refuge" ? ` · ${h.locationKind === "club" ? "Club" : "Free roam"}` : ""}
                    </Text>
                  ) : null}
                  {present.some((s) => isSexed(s.id)) ? (
                    <View style={{ marginTop: 6 }}>
                      {present.map((s) => {
                        const d = h.counts[countKey(s.id, "drake")] ?? 0;
                        const hen = h.counts[countKey(s.id, "hen")] ?? 0;
                        const un = h.counts[s.id] ?? 0;
                        const parts = isSexed(s.id)
                          ? [d ? `${d} drake${d === 1 ? "" : "s"}` : "", hen ? `${hen} hen${hen === 1 ? "" : "s"}` : "", un ? `${un} unsexed` : ""].filter(Boolean)
                          : [];
                        return (
                          <Text key={s.id} style={type.caption}>
                            {s.name}: {speciesCount(h.counts, s.id)}
                            {parts.length ? ` (${parts.join(", ")})` : ""}
                          </Text>
                        );
                      })}
                    </View>
                  ) : null}
                  <HuntExtras h={h} />
                  {h.notes ? <Text style={[type.body, { marginTop: 6 }]}>{h.notes}</Text> : null}
                  <View style={{ marginTop: spacing.md }}>
                    <PhotoControls photo={h.photo} onChange={(p) => onPhoto(h, p)} onNotice={onNotice} />
                  </View>
                  {a === "hunt" ? (
                    <Button
                      label="Share hunt card"
                      icon="share-social"
                      variant="ghost"
                      onPress={() => void Share.share({ message: huntShareText(h) }).catch(() => undefined)}
                      style={{ marginTop: spacing.md }}
                    />
                  ) : null}
                  <Button
                    label={editingId === h.id ? "Continue editing" : "Edit"}
                    icon="create"
                    onPress={() => onEdit(h)}
                    style={{ marginTop: spacing.md }}
                  />
                  {isSeedHunt(h) ? (
                    <Text style={[type.caption, { marginTop: 4 }]}>Sample hunt — edits stay on this phone and never sync.</Text>
                  ) : null}
                  <Button label="Delete" icon="trash" variant="danger" onPress={() => onDelete(h)} style={{ marginTop: spacing.sm }} />
                </View>
              ) : null}
            </Card>
          </Pressable>
        );
      })}
      {seedCount === 0 ? (
        <Button
          label={`Restore ${seedLogs().length} sample hunts`}
          icon="refresh"
          variant="ghost"
          onPress={onRestoreSamples}
          style={{ marginTop: spacing.sm }}
        />
      ) : null}
    </View>
  );
}

// ── Season analytics ─────────────────────────────────────────────────────

function Stats({ hunts: logs, onClearSamples }: { hunts: HuntLog[]; onClearSamples: () => void }) {
  const [act, setAct] = useState<ActivityFilter>("hunt");
  const hunts = useMemo(() => onlyHunts(logs), [logs]);
  const seedCount = hunts.filter(isSeedHunt).length;
  const realCount = hunts.length - seedCount;
  // null = follow the default: show samples until the first real hunt is logged.
  const [samplesChoice, setSamplesChoice] = useState<boolean | null>(null);
  const includeSamples = samplesChoice ?? realCount === 0;
  const base = useMemo(() => (includeSamples ? hunts : hunts.filter((h) => !isSeedHunt(h))), [hunts, includeSamples]);

  const seasons = [...new Set(base.map((h) => seasonOf(h.date)))].sort().reverse();
  const [pickedSeason, setSeason] = useState<string | null>(null);
  // Fish / camp: every entry is real (no samples). Same season picker.
  const otherSeasons = [...new Set(logs.filter((h) => activityOf(h) !== "hunt").map((h) => seasonOf(h.date)))];
  const allSeasons = [...new Set([...seasons, ...otherSeasons])].sort().reverse();
  const known = act === "hunt" ? seasons : allSeasons;
  const season = pickedSeason === "ALL" || (pickedSeason && known.includes(pickedSeason)) ? pickedSeason : known[0] ?? "ALL";
  const [pickedTeam, setTeam] = useState<string>("ALL");
  const teams = uniqueTeams(base.map((h) => h.teamCode));
  const team = pickedTeam === "ALL" || teams.some((t) => sameTeam(t, pickedTeam)) ? pickedTeam : "ALL";
  const scoped = useMemo(
    () => base.filter((h) => (season === "ALL" || seasonOf(h.date) === season) && (team === "ALL" || sameTeam(h.teamCode, team))),
    [base, season, team],
  );
  const s = useMemo(() => seasonStats(scoped), [scoped]);
  const allTeams = useMemo(() => seasonStats(base.filter((h) => season === "ALL" || seasonOf(h.date) === season)).teams, [base, season]);

  const inSeason = (h: HuntLog) => season === "ALL" || seasonOf(h.date) === season;
  const realLogs = useMemo(() => logs.filter((h) => !isSeedHunt(h) || includeSamples), [logs, includeSamples]);
  const mix = activityMix(realLogs.filter(inSeason));
  const head = (
    <>
      <ActivityChips value={act} onChange={setAct} counts={{ ALL: mix.hunt + mix.fish + mix.camp, ...mix }} />
      {act !== "hunt" ? (
        <View style={styles.chipRow}>
          {allSeasons.map((x) => (
            <Chip key={x} label={x} active={season === x} onPress={() => setSeason(x)} />
          ))}
          <Chip label="All seasons" active={season === "ALL"} onPress={() => setSeason("ALL")} />
        </View>
      ) : null}
    </>
  );

  if (act === "ALL") {
    const scopedAll = realLogs.filter(inSeason);
    const birds = onlyHunts(scopedAll).reduce((a, h) => a + total(h.counts), 0);
    const f = fishStats(scopedAll);
    const c = campStats(scopedAll);
    return (
      <View>
        {head}
        <View style={styles.tileRow}>
          <StatTile icon="locate-outline" label="Hunts" value={String(mix.hunt)} sub={`${birds} birds`} />
          <StatTile icon="fish-outline" label="Fishing" value={String(f.trips)} sub={`${f.fish} fish`} />
          <StatTile icon="bonfire-outline" label="Camping" value={String(c.trips)} sub={`${c.nights} night${c.nights === 1 ? "" : "s"}`} />
        </View>
        {scopedAll.length === 0 ? <Card><Text style={type.body}>Nothing logged in this view yet.</Text></Card> : null}
      </View>
    );
  }

  if (act === "fish") {
    const f = fishStats(realLogs.filter(inSeason));
    return (
      <View>
        {head}
        <View style={styles.tileRow}>
          <StatTile icon="fish-outline" label="Fish" value={String(f.fish)} />
          <StatTile label="Trips" value={String(f.trips)} />
          <StatTile label="Avg / trip" value={f.fish ? f.avgPerTrip.toFixed(1) : "0"} />
        </View>
        {f.trips === 0 ? (
          <Card>
            <Text style={type.body}>No fishing logged in this view yet. Tap Log, then Fish.</Text>
          </Card>
        ) : (
          <>
            {f.biggest ? (
              <Card tone="warm">
                <Text style={type.label}>Biggest logged</Text>
                <Text style={type.h3}>
                  {f.biggest.lengthIn} in {f.biggest.species}
                </Text>
                <Text style={type.caption}>{f.biggest.date}</Text>
              </Card>
            ) : null}
            <SectionLabel>Top species</SectionLabel>
            <Card>
              {f.species.length === 0 ? <Text style={type.body}>No fish in this view yet.</Text> : null}
              <HBars rows={f.species.slice(0, 10).map((x) => ({ label: x.name, value: x.count, display: String(x.count) }))} />
            </Card>
            {f.methods.length ? (
              <>
                <SectionLabel>Method · fish caught</SectionLabel>
                <Card>
                  <HBars rows={f.methods.map((x) => ({ label: x.name, value: x.fish, display: `${x.fish} · ${x.trips}×` }))} highlightFirst />
                </Card>
              </>
            ) : null}
            <SectionLabel>Your waters</SectionLabel>
            <Card>
              <HBars rows={f.places.slice(0, 10).map((x) => ({ label: x.name, value: x.fish, display: `${x.fish} · ${x.trips}×` }))} highlightFirst />
            </Card>
          </>
        )}
      </View>
    );
  }

  if (act === "camp") {
    const c = campStats(realLogs.filter(inSeason));
    return (
      <View>
        {head}
        <View style={styles.tileRow}>
          <StatTile icon="moon-outline" label="Nights" value={String(c.nights)} />
          <StatTile label="Trips" value={String(c.trips)} />
          <StatTile label="Avg nights" value={c.avgNights.toFixed(1)} />
        </View>
        {c.trips === 0 ? (
          <Card>
            <Text style={type.body}>No camping logged in this view yet. Tap Log, then Camp.</Text>
          </Card>
        ) : (
          <>
            <SectionLabel>Where you camp · nights</SectionLabel>
            <Card>
              <HBars rows={c.places.slice(0, 10).map((x) => ({ label: x.name, value: x.nights, display: `${x.nights} · ${x.trips}×` }))} highlightFirst />
            </Card>
          </>
        )}
      </View>
    );
  }

  return (
    <View>
      {head}
      {seedCount > 0 ? (
        <View style={styles.chipRow}>
          <Chip label="Include sample hunts" active={includeSamples} onPress={() => setSamplesChoice(true)} />
          <Chip label="My real hunts only" active={!includeSamples} onPress={() => setSamplesChoice(false)} />
          <Chip label={`Clear ${seedCount} sample hunts`} icon="close-circle" onPress={onClearSamples} />
        </View>
      ) : null}
      <View style={styles.chipRow}>
        {seasons.map((x) => (
          <Chip key={x} label={x} active={season === x} onPress={() => setSeason(x)} />
        ))}
        <Chip label="All seasons" active={season === "ALL"} onPress={() => setSeason("ALL")} />
      </View>
      <View style={styles.chipRow}>
        <Chip label="Everyone" active={team === "ALL"} onPress={() => setTeam("ALL")} />
        {teams.map((t) => (
          <Chip key={teamKey(t)} label={t} icon="people" active={team !== "ALL" && sameTeam(team, t)} onPress={() => setTeam(t)} />
        ))}
      </View>

      <Card>
        <View style={styles.statsRow}>
          <Stat label="Birds" value={String(s.birds)} valueStyle={{ color: colors.accent, fontSize: 30 }} />
          <Stat label="Hunts" value={String(s.hunts)} valueStyle={{ fontSize: 30 }} />
          <Stat label="Avg / hunt" value={s.avgPerHunt.toFixed(1)} valueStyle={{ fontSize: 30 }} />
          <Stat label="Avg / hunter" value={s.avgPerHunter.toFixed(1)} valueStyle={{ fontSize: 30 }} />
        </View>
      </Card>

      {s.hunts === 0 ? (
        <Card>
          <Text style={type.body}>No hunts in this view yet.</Text>
        </Card>
      ) : (
        <>
          <SectionLabel>Top species</SectionLabel>
          <Card>
            {s.species.length === 0 ? <Text style={type.body}>No birds in this view yet.</Text> : null}
            <HBars rows={s.species.slice(0, 10).map((x) => ({ label: x.name, value: x.count, display: String(x.count) }))} />
          </Card>

          <SectionLabel>Best refuge · birds per hunter</SectionLabel>
          <Card>
            <HBars rows={s.refuges.map((x) => ({ label: x.name, value: x.perHunter, display: `${x.perHunter.toFixed(1)} · ${x.hunts}×` }))} highlightFirst />
          </Card>

          <SectionLabel>Wind direction vs. birds per hunter</SectionLabel>
          <Card>
            <HBars rows={s.winds.map((x) => ({ label: x.dir === "Calm" ? "Calm" : `From ${x.dir}`, value: x.perHunter, display: `${x.perHunter.toFixed(1)} · ${x.hunts}×` }))} highlightFirst />
            {s.winds[0]?.perHunter ? (
              <Text style={[type.caption, { marginTop: spacing.sm }]}>
                Your best mornings came on a {s.winds[0].dir === "Calm" ? "calm" : `${s.winds[0].dir} wind`} — {s.winds[0].perHunter.toFixed(1)} birds per hunter.
              </Text>
            ) : null}
          </Card>
        </>
      )}

      <SectionLabel>Team / blind group leaderboard</SectionLabel>
      <Card>
        {allTeams.length === 0 ? <Text style={type.body}>Log a hunt with a team code to start a leaderboard.</Text> : null}
        {allTeams.map((t, i) => (
          <View key={t.code} style={styles.leadRow}>
            <Text style={[styles.leadRank, i === 0 && { color: colors.accent }]}>{i + 1}</Text>
            <View style={styles.flex}>
              <Text style={type.h3}>{t.code}</Text>
              <Text style={type.caption}>
                {t.members} hunters · {t.hunts} hunts · {t.birds} birds
              </Text>
            </View>
            <Text style={styles.leadVal}>{t.perHunter.toFixed(1)}</Text>
            <Text style={[type.caption, { width: 44 }]}>/hunter</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

/** Single-series horizontal bars: one hue, value in ink, label on the left. */
function HBars({ rows, highlightFirst }: { rows: { label: string; value: number; display: string }[]; highlightFirst?: boolean }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <View style={{ gap: 8 }}>
      {rows.map((r, i) => (
        <View key={r.label} style={styles.hbarRow} accessible accessibilityLabel={`${r.label}: ${r.display}`}>
          <Text style={styles.hbarLabel} numberOfLines={1}>
            {r.label}
          </Text>
          <View style={styles.hbarTrack}>
            <View
              style={[
                styles.hbarFill,
                { width: `${(r.value / max) * 100}%`, backgroundColor: highlightFirst && i > 0 ? colors.accentDeep : colors.accent },
                highlightFirst && i > 0 && { opacity: 0.55 },
              ]}
            />
          </View>
          <Text style={styles.hbarVal}>{r.display}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  segment: { flexDirection: "row", flexWrap: "wrap", backgroundColor: colors.bgSunken, borderRadius: radius.lg, padding: 4, gap: 4, marginBottom: spacing.md },
  segBtn: { flex: 1, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center", minHeight: 44, paddingVertical: 9, paddingHorizontal: 6, borderRadius: radius.md },
  segBtnOn: { backgroundColor: colors.accent },
  segBtnEmph: { backgroundColor: colors.surface },
  typesBtn: { flexDirection: "row", alignItems: "center", gap: 4, maxWidth: 170, paddingHorizontal: 10, paddingVertical: 7, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border },
  typesBtnText: { color: colors.ink, ...font.semibold, fontSize: 13, letterSpacing: 0.2, flexShrink: 1 },
  hair: { height: StyleSheet.hairlineWidth, backgroundColor: colors.hairline, marginVertical: spacing.sm },
  segText: { color: colors.inkMuted, ...font.semibold, fontSize: 14, letterSpacing: 0.2 },
  notice: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: colors.accentSoft,
    marginBottom: spacing.md,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginBottom: spacing.sm },
  twoCol: { flexDirection: "row", gap: spacing.sm },
  field: { marginBottom: spacing.sm },
  fieldLabel: { ...type.caption, letterSpacing: 0.2, fontSize: 12, marginBottom: 4 },
  input: {
    backgroundColor: colors.bgSunken,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    color: colors.ink,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
  },
  addRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  bandRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 4 },
  birdTotal: { ...type.numeral, color: colors.accent, fontSize: 18 },
  groupLabel: { ...type.eyebrow, color: colors.inkMuted, fontSize: 13, marginTop: spacing.sm, marginBottom: 2 },
  counterRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  counterName: { flex: 1, color: colors.inkMuted, fontSize: 15 },
  duckBlock: { paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  duckHead: { flexDirection: "row", alignItems: "center", marginBottom: 4 },
  duckTotal: { ...type.numeral, fontSize: 16, color: colors.accent },
  sexLabel: { ...type.body, color: colors.inkMuted, width: 60 },
  editBanner: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  accountRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.xs },
  privacyLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, marginVertical: spacing.sm },
  photo: { width: "100%", aspectRatio: 4 / 3, borderRadius: radius.md, backgroundColor: colors.bgSunken, marginBottom: spacing.sm },
  photoBtns: { flexDirection: "row", gap: spacing.sm },
  photoDashed: {
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  activityPicker: { marginBottom: spacing.lg, padding: 5 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md, marginBottom: spacing.sm },
  stepNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  stepNumText: { color: colors.onPrimary, ...font.bold, fontSize: 15 },
  wherePillRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  wherePill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm + 2,
  },
  wherePillText: { ...type.title, color: colors.primaryDark },
  changeLink: { ...type.label, color: colors.primary, fontSize: 16, textDecorationLine: "underline" },
  weatherCard: { marginTop: spacing.md },
  weatherRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  weatherBtns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.sm },
  sexLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4, paddingLeft: spacing.md },
  actIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.primarySoft },
  thumb: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.bgSunken },
  limitRow: { marginTop: spacing.md },
  limitHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  limitLabel: { flex: 1, color: colors.ink, fontSize: 14 },
  limitCount: { ...type.numeral, fontSize: 16 },
  limitNote: { ...type.caption, marginTop: 3 },
  logHead: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  logBirds: { alignItems: "center" },
  logBirdsN: { ...type.numeral, fontSize: 30, lineHeight: 32, color: colors.accent },
  logMeta: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexWrap: "wrap", marginVertical: 6 },
  teamBadge: { borderWidth: 1, borderColor: colors.accentDeep, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
  demoBadge: { borderWidth: 1, borderColor: colors.warn, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
  demoBadgeText: { color: colors.warn, ...font.semibold, fontSize: 12, letterSpacing: 0.2 },
  teamBadgeText: { color: colors.accent, ...font.semibold, fontSize: 12, letterSpacing: 0.2 },
  statsRow: { flexDirection: "row", gap: spacing.sm },
  tileRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.md },
  hbarRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  hbarLabel: { width: 112, color: colors.ink, fontSize: 13 },
  hbarTrack: { flex: 1, height: 12, justifyContent: "center" },
  hbarFill: { height: 12, borderTopRightRadius: 4, borderBottomRightRadius: 4, minWidth: 2 },
  hbarVal: { width: 70, color: colors.inkMuted, fontSize: 12, textAlign: "right", fontVariant: ["tabular-nums"] },
  leadRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.hairline },
  leadRank: { ...type.numeral, fontSize: 24, width: 22, color: colors.inkMuted },
  leadVal: { ...type.numeral, fontSize: 24, color: colors.inkStrong },
});
