import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { KEYS, readJSON, writeJSON } from "./storage";
import { getSupabase, isSupabaseConfigured } from "./supabase";
import { bootProfile, getMyProfile } from "./profile";
import * as core from "./tripsCore";
import { Invitee, isUuid, LOCAL_ME, NewPin, NewTrip, Rsvp, Trip, TripEdit, TripPreview, TripResult, TripView } from "./tripsCore";

export * from "./tripsCore";

// Trips (Build 8): the on-device store + optional Supabase sync around the
// pure rules in lib/tripsCore.ts.
//
// OFFLINE FIRST. Every change lands in AsyncStorage (nch.trips.v1) right away,
// together with a queue of server operations. syncTrips() replays the queue
// and then pulls every trip you're a member of — but only when
//   1. Supabase is configured,
//   2. you're signed in, and
//   3. the trips tables exist on the server.
// The live NorCalHunt DB does NOT have them yet (20261209_trips.sql isn't
// applied). The first "table / function not found" answer (42P01, PGRST205,
// PGRST202, HTTP 404) is remembered for the rest of the session and every
// later sync returns immediately — no retries, no error spam, the app stays
// fully local and the queue waits for the day the tables are there.
//
// Before sign-in you are LOCAL_ME ("me"); the first signed-in sync swaps that
// for your account id across trips and the queue.

// ── persisted blob ───────────────────────────────────────────────────────

type Op =
  | { k: "upsert"; table: string; row: Record<string, unknown>; onConflict: string; ignoreDuplicates?: boolean }
  | { k: "update"; table: string; set: Record<string, unknown>; match: Record<string, string>; whereNull?: string }
  | { k: "delete"; table: string; match: Record<string, string> };

type Stored = {
  v: 1;
  trips: Trip[];
  /** Server operations not yet sent, oldest first. */
  queue: Op[];
  /** Trip ids the server has confirmed. A synced trip that later disappears from a pull was deleted or you were removed. */
  syncedIds: string[];
};

const EMPTY: Stored = { v: 1, trips: [], queue: [], syncedIds: [] };

export type TripsServer = "off" | "signed_out" | "missing_tables" | "ready" | "unknown";

type State = { trips: Trip[]; me: string; loaded: boolean; server: TripsServer; syncing: boolean };

let stored: Stored = EMPTY;
let state: State = { trips: [], me: LOCAL_ME, loaded: false, server: isSupabaseConfigured ? "unknown" : "off", syncing: false };
const listeners = new Set<(s: State) => void>();
let booting: Promise<void> | null = null;

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
}

async function persist() {
  await writeJSON(KEYS.trips, stored);
}

function load(raw: unknown): Stored {
  if (!raw || typeof raw !== "object" || (raw as Stored).v !== 1) return { ...EMPTY };
  const r = raw as Stored;
  return {
    v: 1,
    trips: (Array.isArray(r.trips) ? r.trips : []).map(core.migrateTrip).filter((t): t is Trip => !!t),
    queue: Array.isArray(r.queue) ? r.queue : [],
    syncedIds: Array.isArray(r.syncedIds) ? r.syncedIds : [],
  };
}

export function bootTrips(): Promise<void> {
  if (!booting) {
    booting = (async () => {
      stored = load(await readJSON<unknown>(KEYS.trips, null));
      const uid = await sessionUserId();
      if (uid) adopt(uid);
      set({ trips: stored.trips, me: uid ?? LOCAL_ME, loaded: true });
      if (uid) {
        await persist();
        scheduleSync();
      }
    })().catch(() => set({ loaded: true }));
  }
  return booting;
}

/** For tests: forget the in-memory copy and the "tables missing" memo. */
export function __resetTripsForTests() {
  booting = null;
  stored = { ...EMPTY };
  tablesMissing = false;
  state = { trips: [], me: LOCAL_ME, loaded: false, server: isSupabaseConfigured ? "unknown" : "off", syncing: false };
}

/** Account deleted: forget every trip and queued change in memory (storage is cleared by lib/localData.ts). */
export function resetTripsStore() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = null;
  stored = { ...EMPTY };
  booting = null;
  set({ trips: [], me: LOCAL_ME, loaded: false, server: isSupabaseConfigured ? "signed_out" : "off", syncing: false });
}

export const getTripsState = () => state;
export const getTrip = (id: string) => state.trips.find((t) => t.id === id);

/** What the current user may see of a trip (null = nothing). */
export function viewTrip(id: string, code?: string): TripView | null {
  const t = getTrip(id);
  return t ? core.viewTripAs(t, { userId: state.me, code }) : null;
}

// ── identity ─────────────────────────────────────────────────────────────

async function sessionUserId(): Promise<string | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

function swapDeep<T>(v: T, from: string, to: string): T {
  if (v === from) return to as unknown as T;
  if (Array.isArray(v)) return v.map((x) => swapDeep(x, from, to)) as unknown as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swapDeep(x, from, to)])) as T;
  return v;
}

/** First signed-in moment: everything this phone did as LOCAL_ME becomes the account's. */
function adopt(uid: string) {
  if (!stored.trips.some((t) => t.members.some((m) => m.userId === LOCAL_ME)) && !JSON.stringify(stored.queue).includes(`"${LOCAL_ME}"`)) return;
  stored = { ...stored, trips: stored.trips.map((t) => core.reassignUser(t, LOCAL_ME, uid)), queue: swapDeep(stored.queue, LOCAL_ME, uid) };
}

function myPerson(): core.Person {
  const p = getMyProfile();
  return { userId: state.me, name: p.displayName || (p.handle ? `@${p.handle}` : "Me"), ...(p.handle ? { handle: p.handle } : null) };
}

// ── server row shapes ────────────────────────────────────────────────────

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : Date.now());
const iso = (n: number) => new Date(n).toISOString();

const tripRow = (t: Trip) => ({
  id: t.id,
  name: t.name,
  trip_type: t.type,
  start_at: t.startAt,
  end_at: t.endAt ?? null,
  meet_label: t.meetPoint.label,
  meet_lat: t.meetPoint.lat ?? null,
  meet_lng: t.meetPoint.lng ?? null,
  notes: t.notes,
  owner_id: t.ownerId,
  created_at: iso(t.createdAt),
});
const memberRow = (tripId: string, m: core.TripMember) => ({
  trip_id: tripId,
  user_id: m.userId,
  role: m.role,
  rsvp: m.rsvp,
  display_name: m.name.slice(0, 40),
  handle: m.handle ?? null,
  via: m.via,
});
const itemRow = (tripId: string, i: core.TripItem) => ({
  id: i.id,
  trip_id: tripId,
  label: i.label,
  added_by: i.addedBy,
  claimed_by: i.claimedBy ?? null,
  done: i.done,
  created_at: iso(i.createdAt),
});
const updateRow = (tripId: string, u: core.TripUpdate) => ({ id: u.id, trip_id: tripId, author: u.author, body: u.text, created_at: iso(u.at) });
const pinRow = (tripId: string, p: core.TripPin) => ({
  id: p.id,
  trip_id: tripId,
  label: p.label,
  lat: p.lat,
  lng: p.lng,
  kind: p.kind,
  added_by: p.addedBy,
  sort_order: p.order,
});

type TripRowIn = ReturnType<typeof tripRow>;
type MemberRowIn = ReturnType<typeof memberRow> & { joined_at?: string };
type ItemRowIn = ReturnType<typeof itemRow>;
type UpdateRowIn = ReturnType<typeof updateRow>;
type PinRowIn = ReturnType<typeof pinRow>;

const insertOnce = (table: string, row: Record<string, unknown>, onConflict = "id"): Op => ({ k: "upsert", table, row, onConflict, ignoreDuplicates: true });
// Roster-only members ("roster:<id>", no account) never leave the phone.
const syncableMember = (m: core.TripMember) => isUuid(m.userId) || m.userId === LOCAL_ME;

// ── mutations ────────────────────────────────────────────────────────────

let saveChain: Promise<void> = Promise.resolve();

/** Apply a core result: swap the trip in, queue its server ops, persist, nudge sync. */
async function commit(r: TripResult, ops: (before: Trip | undefined, after: Trip) => Op[], remove = false): Promise<TripResult> {
  if (!r.ok) return r;
  const before = stored.trips.find((t) => t.id === r.trip.id);
  const trips = remove ? stored.trips.filter((t) => t.id !== r.trip.id) : before ? stored.trips.map((t) => (t.id === r.trip.id ? r.trip : t)) : [r.trip, ...stored.trips];
  stored = { ...stored, trips, queue: [...stored.queue, ...ops(before, r.trip)] };
  set({ trips });
  saveChain = saveChain.then(persist);
  await saveChain;
  scheduleSync();
  return r;
}

async function withTrip(id: string, fn: (t: Trip, me: string) => TripResult, ops: (before: Trip, after: Trip) => Op[]): Promise<TripResult> {
  await bootTrips();
  const t = getTrip(id);
  if (!t) return { ok: false, error: "That trip isn't on this phone." };
  return commit(fn(t, state.me), (b, a) => ops(b ?? t, a));
}

const newest = <T extends { id: string }>(before: T[], after: T[]) => after.filter((x) => !before.some((y) => y.id === x.id));

export async function planTrip(input: NewTrip): Promise<TripResult> {
  await Promise.all([bootTrips(), bootProfile()]);
  let code = core.makeTripCode();
  while (stored.trips.some((t) => t.code === code)) code = core.makeTripCode();
  const r = core.createTrip(input, myPerson(), Date.now(), code);
  return commit(r, (_b, t) => [
    // The server's trigger adds the organizer as a member when the trip row lands.
    insertOnce("nch_trips", tripRow(t)),
    insertOnce("nch_trip_invites", { code: t.code, trip_id: t.id }, "code"),
    ...t.items.map((i) => insertOnce("nch_trip_items", itemRow(t.id, i))),
  ]);
}

// A plain UPDATE of the editable columns: an upsert would need UPDATE on id /
// owner_id / created_at, which the organizer deliberately doesn't have.
export const saveTripEdits = (id: string, edit: TripEdit) =>
  withTrip(id, (t, me) => core.editTrip(t, me, edit), (_b, t) => {
    const { id: _id, owner_id: _o, created_at: _c, ...editable } = tripRow(t);
    return [{ k: "update", table: "nch_trips", set: editable, match: { id } }];
  });

/** Organizer only. Gone for everyone once synced. */
export async function deleteTrip(id: string): Promise<TripResult> {
  await bootTrips();
  const t = getTrip(id);
  if (!t) return { ok: false, error: "That trip isn't on this phone." };
  if (!core.isOwner(t, state.me)) return { ok: false, error: "Only the trip's organizer can do that." };
  return commit({ ok: true, trip: t }, () => [{ k: "delete", table: "nch_trips", match: { id } }], true);
}

export const addTripItem = (id: string, label: string) =>
  withTrip(id, (t, me) => core.addItem(t, me, label), (b, a) => newest(b.items, a.items).map((i) => insertOnce("nch_trip_items", itemRow(id, i))));

export const removeTripItem = (id: string, itemId: string) =>
  withTrip(id, (t, me) => core.removeItem(t, me, itemId), () => [{ k: "delete", table: "nch_trip_items", match: { id: itemId } }]);

// Claim only if nobody has it on the server either — a lost race leaves the other person's claim.
export const claimTripItem = (id: string, itemId: string) =>
  withTrip(id, (t, me) => core.claimItem(t, me, itemId), () => [
    { k: "update", table: "nch_trip_items", set: { claimed_by: state.me }, match: { id: itemId }, whereNull: "claimed_by" },
  ]);

export const unclaimTripItem = (id: string, itemId: string) =>
  withTrip(id, (t, me) => core.unclaimItem(t, me, itemId), () => [{ k: "update", table: "nch_trip_items", set: { claimed_by: null }, match: { id: itemId } }]);

export const toggleTripItem = (id: string, itemId: string) =>
  withTrip(id, (t, me) => core.toggleDone(t, me, itemId), (_b, a) => [
    { k: "update", table: "nch_trip_items", set: { done: !!a.items.find((i) => i.id === itemId)?.done }, match: { id: itemId } },
  ]);

export const rsvpTrip = (id: string, value: Rsvp) =>
  withTrip(id, (t, me) => core.rsvp(t, me, value), () => [{ k: "update", table: "nch_trip_members", set: { rsvp: value }, match: { trip_id: id, user_id: state.me } }]);

export const postTripUpdate = (id: string, text: string) =>
  withTrip(id, (t, me) => core.addUpdate(t, me, text), (b, a) => newest(b.updates, a.updates).map((u) => insertOnce("nch_trip_updates", updateRow(id, u))));

export const removeTripUpdate = (id: string, updateId: string) =>
  withTrip(id, (t, me) => core.removeUpdate(t, me, updateId), () => [{ k: "delete", table: "nch_trip_updates", match: { id: updateId } }]);

export const addTripPin = (id: string, pin: NewPin) =>
  withTrip(id, (t, me) => core.addPin(t, me, pin), (b, a) => newest(b.pins, a.pins).map((p) => insertOnce("nch_trip_pins", pinRow(id, p))));

export const removeTripPin = (id: string, pinId: string) =>
  withTrip(id, (t, me) => core.removePin(t, me, pinId), () => [{ k: "delete", table: "nch_trip_pins", match: { id: pinId } }]);

const memberOps = (b: Trip, a: Trip): Op[] =>
  a.members.filter((m) => !b.members.some((x) => x.userId === m.userId) && syncableMember(m)).map((m) => insertOnce("nch_trip_members", memberRow(a.id, m), "trip_id,user_id"));

/** Organizer invites friends (Connect friends: server user ids + handles). */
export const inviteFriendsToTrip = (id: string, friends: Invitee[]) => withTrip(id, (t, me) => core.inviteFriends(t, me, friends), memberOps);

/** Organizer invites a whole group from lib/groupStore. Roster entries without an account stay on this phone. */
export const inviteGroupToTrip = (id: string, group: Parameters<typeof core.inviteGroup>[2]) => withTrip(id, (t, me) => core.inviteGroup(t, me, group), memberOps);

export const leaveTripById = (id: string) =>
  withTrip(id, (t, me) => core.leaveTrip(t, me), () => [{ k: "delete", table: "nch_trip_members", match: { trip_id: id, user_id: state.me } }]);

export const removeTripMember = (id: string, userId: string) =>
  withTrip(id, (t, me) => core.removeMember(t, me, userId), () => (isUuid(userId) ? [{ k: "delete", table: "nch_trip_members", match: { trip_id: id, user_id: userId } }] : []));

// ── server: missing-table detection ──────────────────────────────────────

type ErrLike = { code?: string; message?: string; status?: number } | null | undefined;

let tablesMissing = false;

/** "This table / function isn't on the server" — the trips migration hasn't been applied. */
export function isMissingTableError(e: ErrLike, status?: number): boolean {
  if (!e && status !== 404) return false;
  const code = e?.code ?? "";
  if (code === "42P01" || code === "PGRST205" || code === "PGRST202" || code === "42883") return true;
  if (status === 404 || e?.status === 404) return true;
  return /relation .* does not exist|could not find the (table|function)/i.test(e?.message ?? "");
}

function markMissing() {
  tablesMissing = true;
  set({ server: "missing_tables" });
}

// ── sync ─────────────────────────────────────────────────────────────────

export type SyncResult = { ok: true; pushed: number; dropped: number; trips: number } | { ok: false; reason: "off" | "signed_out" | "missing_tables" | "busy" | "error"; message: string };

const LOCAL_ONLY = "Trips are saved on this phone. Sharing them with friends turns on once the Local Hunts server has trips.";
export const TRIPS_LOCAL_LINE = LOCAL_ONLY;

let syncTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSync() {
  if (!isSupabaseConfigured || tablesMissing || state.me === LOCAL_ME) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void syncTrips();
  }, 1500);
}

async function runOp(sb: SupabaseClient, op: Op): Promise<{ error: ErrLike; status?: number }> {
  if (op.k === "upsert") return sb.from(op.table).upsert(op.row, { onConflict: op.onConflict, ignoreDuplicates: !!op.ignoreDuplicates });
  if (op.k === "update") {
    let q = sb.from(op.table).update(op.set);
    for (const [c, v] of Object.entries(op.match)) q = q.eq(c, v);
    if (op.whereNull) q = q.is(op.whereNull, null);
    return q;
  }
  let q = sb.from(op.table).delete();
  for (const [c, v] of Object.entries(op.match)) q = q.eq(c, v);
  return q;
}

/**
 * Push the queue, then pull every trip you're on. Never throws. A queued op
 * the server rejects (lost claim race, removed from the trip…) is dropped —
 * the pull that follows shows the server's truth. A network failure keeps the
 * rest of the queue for next time.
 */
export async function syncTrips(): Promise<SyncResult> {
  if (!isSupabaseConfigured) return { ok: false, reason: "off", message: LOCAL_ONLY };
  if (tablesMissing) return { ok: false, reason: "missing_tables", message: LOCAL_ONLY };
  if (state.syncing) return { ok: false, reason: "busy", message: "Already syncing." };
  await bootTrips();
  set({ syncing: true });
  try {
    const uid = await sessionUserId();
    if (!uid) {
      set({ server: "signed_out" });
      return { ok: false, reason: "signed_out", message: "Sign in to share trips with friends." };
    }
    if (state.me !== uid) {
      adopt(uid);
      set({ me: uid, trips: stored.trips });
      await persist();
    }
    const sb = getSupabase();

    let pushed = 0;
    let dropped = 0;
    while (stored.queue.length) {
      const op = stored.queue[0];
      let res: { error: ErrLike; status?: number };
      try {
        res = await runOp(sb, op);
      } catch (e) {
        await persist();
        return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
      }
      if (res.error && isMissingTableError(res.error, res.status)) {
        markMissing();
        await persist();
        return { ok: false, reason: "missing_tables", message: LOCAL_ONLY };
      }
      if (res.error) dropped++;
      else pushed++;
      stored = { ...stored, queue: stored.queue.slice(1) };
    }
    await persist();

    const pulled = await pullTrips(sb, uid);
    if (!pulled.ok) return pulled;
    set({ server: "ready" });
    return { ok: true, pushed, dropped, trips: pulled.count };
  } catch (e) {
    return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  } finally {
    set({ syncing: false });
  }
}

async function pullTrips(sb: SupabaseClient, uid: string): Promise<{ ok: true; count: number } | Extract<SyncResult, { ok: false }>> {
  const mine = await sb.from("nch_trip_members").select("trip_id").eq("user_id", uid).limit(500);
  if (mine.error) {
    if (isMissingTableError(mine.error, mine.status)) {
      markMissing();
      return { ok: false, reason: "missing_tables", message: LOCAL_ONLY };
    }
    return { ok: false, reason: "error", message: mine.error.message };
  }
  const ids = [...new Set((mine.data ?? []).map((r: { trip_id: string }) => r.trip_id))];
  const server: Trip[] = [];
  if (ids.length) {
    const [trips, invites, members, items, updates, pins] = await Promise.all([
      sb.from("nch_trips").select("*").in("id", ids),
      sb.from("nch_trip_invites").select("code, trip_id").in("trip_id", ids).is("revoked_at", null),
      sb.from("nch_trip_members").select("*").in("trip_id", ids),
      sb.from("nch_trip_items").select("*").in("trip_id", ids),
      sb.from("nch_trip_updates").select("*").in("trip_id", ids),
      sb.from("nch_trip_pins").select("*").in("trip_id", ids),
    ]);
    for (const r of [trips, invites, members, items, updates, pins]) {
      if (r.error) {
        if (isMissingTableError(r.error, r.status)) {
          markMissing();
          return { ok: false, reason: "missing_tables", message: LOCAL_ONLY };
        }
        return { ok: false, reason: "error", message: r.error.message };
      }
    }
    const by = <T extends { trip_id: string }>(rows: T[] | null, id: string) => (rows ?? []).filter((r) => r.trip_id === id);
    for (const t of (trips.data ?? []) as (TripRowIn & { updated_at?: string })[]) {
      const local = stored.trips.find((x) => x.id === t.id);
      const trip = core.migrateTrip({
        id: t.id,
        code: by(invites.data as { code: string; trip_id: string }[], t.id)[0]?.code ?? local?.code,
        type: t.trip_type,
        name: t.name,
        startAt: t.start_at,
        ...(t.end_at ? { endAt: t.end_at } : null),
        meetPoint: { label: t.meet_label ?? "", ...(t.meet_lat != null && t.meet_lng != null ? { lat: t.meet_lat, lng: t.meet_lng } : null) },
        notes: t.notes ?? "",
        ownerId: t.owner_id,
        createdAt: ms(t.created_at),
        updatedAt: ms(t.updated_at ?? t.created_at),
        members: [
          ...by(members.data as MemberRowIn[], t.id).map((m) => ({
            userId: m.user_id,
            name: m.display_name || (m.handle ? `@${m.handle}` : "Member"),
            ...(m.handle ? { handle: m.handle } : null),
            role: m.role,
            rsvp: m.rsvp,
            via: m.via ?? "link",
            joinedAt: ms(m.joined_at),
          })),
          // Roster-only people the organizer added on this phone.
          ...(local && t.owner_id === uid ? local.members.filter((m) => m.userId.startsWith("roster:")) : []),
        ],
        items: by(items.data as ItemRowIn[], t.id).map((i) => ({ id: i.id, label: i.label, addedBy: i.added_by, claimedBy: i.claimed_by, done: !!i.done, createdAt: ms(i.created_at) })),
        updates: by(updates.data as UpdateRowIn[], t.id).map((u) => ({ id: u.id, author: u.author, text: u.body, at: ms(u.created_at) })),
        pins: by(pins.data as PinRowIn[], t.id).map((p) => ({ id: p.id, label: p.label, lat: p.lat, lng: p.lng, kind: p.kind, addedBy: p.added_by, order: p.sort_order })),
      });
      if (trip) server.push(trip);
    }
  }
  const serverIds = new Set(server.map((t) => t.id));
  const wasSynced = new Set(stored.syncedIds);
  // Keep local trips the server hasn't seen yet; drop ones it had and no longer shows you.
  const localOnly = stored.trips.filter((t) => !serverIds.has(t.id) && !wasSynced.has(t.id));
  const trips = [...server, ...localOnly];
  stored = { ...stored, trips, syncedIds: [...serverIds] };
  set({ trips });
  await persist();
  return { ok: true, count: server.length };
}

// ── invite links ─────────────────────────────────────────────────────────

export type CodeResult<T> = { ok: true; data: T } | { ok: false; reason: "local" | "signed_out" | "error"; message: string };

/**
 * What an invite link shows before you join: name, type, start date, head
 * count. From the server when it has trips; otherwise only for a trip that's
 * already on this phone.
 */
export async function previewTripCode(input: string): Promise<CodeResult<TripPreview | null>> {
  const code = core.parseTripInput(input);
  if (!code) return { ok: false, reason: "error", message: "That isn't a trip code." };
  await bootTrips();
  const local = stored.trips.find((t) => t.code === code);
  if (local) return { ok: true, data: core.tripPreview(local) };
  if (!isSupabaseConfigured || tablesMissing) return { ok: false, reason: "local", message: LOCAL_ONLY };
  const uid = await sessionUserId();
  if (!uid) return { ok: false, reason: "signed_out", message: "Sign in to see this trip." };
  try {
    const { data, error, status } = await getSupabase().rpc("peek_trip_invite", { p_code: code });
    if (error) {
      if (isMissingTableError(error, status)) {
        markMissing();
        return { ok: false, reason: "local", message: LOCAL_ONLY };
      }
      return { ok: false, reason: "error", message: error.message };
    }
    const r = (Array.isArray(data) ? data[0] : data) as { name: string; trip_type: core.TripType; start_at: string; member_count: number } | null;
    return { ok: true, data: r ? { code, name: r.name, type: r.trip_type, startAt: r.start_at, memberCount: Number(r.member_count) || 0 } : null };
  } catch (e) {
    return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

/** Join from a link / typed code, optionally with an RSVP. Joining twice is harmless. */
export async function joinTripByCode(input: string, rsvpValue: Rsvp = "pending"): Promise<CodeResult<{ tripId: string; alreadyMember: boolean }>> {
  const code = core.parseTripInput(input);
  if (!code) return { ok: false, reason: "error", message: "That isn't a trip code." };
  await Promise.all([bootTrips(), bootProfile()]);
  const local = stored.trips.find((t) => t.code === code);
  if (local && core.isMember(local, state.me)) {
    if (rsvpValue !== "pending") await rsvpTrip(local.id, rsvpValue);
    return { ok: true, data: { tripId: local.id, alreadyMember: true } };
  }
  if (!isSupabaseConfigured || tablesMissing) return { ok: false, reason: "local", message: LOCAL_ONLY };
  const uid = await sessionUserId();
  if (!uid) return { ok: false, reason: "signed_out", message: "Sign in to join this trip." };
  try {
    const { data, error, status } = await getSupabase().rpc("accept_trip_invite", { p_code: code });
    if (error) {
      if (isMissingTableError(error, status)) {
        markMissing();
        return { ok: false, reason: "local", message: LOCAL_ONLY };
      }
      return { ok: false, reason: "error", message: error.message };
    }
    const r = (Array.isArray(data) ? data[0] : data) as { trip_id: string; already_member: boolean } | null;
    if (!r) return { ok: false, reason: "error", message: "Couldn't join with that code." };
    if (state.me !== uid) {
      adopt(uid);
      set({ me: uid });
    }
    await pullTrips(getSupabase(), uid);
    if (rsvpValue !== "pending" && getTrip(r.trip_id)) await rsvpTrip(r.trip_id, rsvpValue);
    return { ok: true, data: { tripId: r.trip_id, alreadyMember: !!r.already_member } };
  } catch (e) {
    return { ok: false, reason: "error", message: e instanceof Error ? e.message : String(e) };
  }
}

// ── hook ─────────────────────────────────────────────────────────────────

export function useTrips() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    void bootTrips();
    return () => {
      listeners.delete(setS);
    };
  }, []);
  return s;
}
