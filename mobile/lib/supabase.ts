import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, PostgrestError, Session, SupabaseClient } from "@supabase/supabase-js";
import Constants from "expo-constants";
import { HuntLog, isSeedHunt, migrateHunt, teamKey, teamSyncable } from "./huntLog";
import { bootGroupStore, groupStore } from "./groupStore";
import { shareFields } from "./privacy";
import { bootProfile, getMyProfile, Visibility } from "./profile";

// Optional cloud sync for the logbook. The app is offline-first: every hunt is
// written to AsyncStorage before anything here runs, and with no Supabase env
// the sync calls are no-ops. Sync needs a signed-in account (lib/auth.tsx).
// Schema: supabase/schema.sql, then supabase/migrations/20261106_hunt_logs_auth.sql
// for per-user rows + RLS.

// NorCalHunt's own Supabase project. The URL + publishable client key
// (sb_publishable_…, the successor to the anon JWT; public by design, RLS does
// the protecting) ship in app.json `extra` and the eas.json build env, and can
// be overridden with EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_KEY (see
// .env.example). EXPO_PUBLIC_SUPABASE_ANON_KEY / extra.supabaseAnonKey are
// still read for older .env files. With both blank, isSupabaseConfigured is
// false, getSupabase() is never called and everything stays in AsyncStorage.
// Never put an sb_secret_ / service_role key here — this ships in the app.

const extra = (Constants.expoConfig?.extra ?? {}) as {
  supabaseUrl?: string;
  supabaseKey?: string;
  supabaseAnonKey?: string;
};

const url = (process.env.EXPO_PUBLIC_SUPABASE_URL || extra.supabaseUrl || "").trim();
const anonKey = (
  process.env.EXPO_PUBLIC_SUPABASE_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  extra.supabaseKey ||
  extra.supabaseAnonKey ||
  ""
).trim();

export const isSupabaseConfigured = url.length > 0 && anonKey.length > 0;

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(
      "Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_KEY in .env, then restart the dev server.",
    );
  }
  if (!client) {
    client = createClient(url, anonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

/** Shown wherever a sync / account CTA would be, while no project is configured. */
export const SYNC_OFF_LINE =
  "Everything saves on this phone. Sync turns on once the Local Hunts database is set up and you sign in.";

export const SIGN_IN_TO_SYNC = "Sign in to sync — your hunts are safe on this phone.";

type Row = {
  id: string;
  team_code: string | null;
  hunt_date: string;
  payload: HuntLog;
  user_id?: string;
  /** Build 7 (20261113_social.sql). Resolved: the entry's override or the hunter's default. */
  visibility?: Visibility;
};

/** What leaves the phone: everything but local-only fields (the photo path). */
function toPayload(h: HuntLog): HuntLog {
  const { photo: _photo, ...rest } = h;
  return { ...rest, synced: true };
}

async function requireSession(): Promise<Session> {
  const { data } = await getSupabase().auth.getSession();
  if (!data.session) throw new Error(SIGN_IN_TO_SYNC);
  return data.session;
}

// Until the auth migration is applied there's no user_id column. Fall back to
// the starter team_code model so TestFlight sync keeps working in the meantime.
let legacySchema = false;
/** True once the live DB has shown it has no hunt_logs.user_id column yet. */
export const onLegacySchema = () => legacySchema;
export const LEGACY_NEEDS_TEAM =
  "Per-account sync isn't switched on at the server yet, so hunts sync by team name for now — pick a team chip (or log a hunt with a team name) and sync again.";
const missingUserId = (e: PostgrestError) =>
  e.code === "PGRST204" || e.code === "42703" || (/user_id/.test(e.message) && /column/i.test(e.message));
// Same idea for Build 7's hunt_logs.visibility: until 20261113 is applied,
// sync without it rather than failing every push.
let noVisibilityColumn = false;
const missingVisibility = (e: PostgrestError) => /visibility/.test(e.message) && (e.code === "PGRST204" || e.code === "42703" || /column/i.test(e.message));

/**
 * Push real logbook entries (never the sample seed hunts) to the signed-in account.
 * Build 8: fish and camp entries ride in the same hunt_logs row — activity,
 * catch, nights and county live in `payload` (jsonb), so no column is needed.
 * The camp site sits in payload.blind and the water / campground in
 * payload.locationName, which the server's nch_redact_hunt_payload() already
 * strips for friends and the public. 20261209_trips.sql (not applied) only
 * adds a generated `activity` column for server-side filtering.
 * Upserts on id, so an edited hunt updates its row instead of duplicating it.
 * team_code is the normalized key; the payload keeps the name as typed.
 * Returns the ids that made it up.
 */
export async function pushHunts(hunts: HuntLog[]): Promise<string[]> {
  if (!isSupabaseConfigured) return [];
  const session = await requireSession();
  const real = hunts.filter((h) => !isSeedHunt(h));
  await Promise.all([bootProfile(), bootGroupStore()]);
  const defaultVis = getMyProfile().logbookPrivacy;
  const blinds = groupStore.get().blinds;
  const build = (): Row[] =>
    legacySchema
      ? real
          .filter((h) => teamSyncable(h.teamCode))
          .map((h) => ({ id: h.id, team_code: teamKey(h.teamCode), hunt_date: h.date, payload: toPayload(h) }))
      : real.map((h) => {
          const share = shareFields(h, defaultVis, blinds);
          return {
            id: h.id,
            team_code: teamSyncable(h.teamCode) ? teamKey(h.teamCode) : null,
            hunt_date: h.date,
            payload: { ...toPayload(h), coarseArea: share.coarseArea },
            // The migration defaults this to auth.uid(); sent anyway so it's explicit.
            user_id: session.user.id,
            ...(noVisibilityColumn ? null : { visibility: share.visibility }),
          };
        });
  let rows = build();
  if (!rows.length) return [];
  let { error } = await getSupabase().from("hunt_logs").upsert(rows, { onConflict: "id" });
  if (error && !legacySchema && !noVisibilityColumn && missingVisibility(error)) {
    noVisibilityColumn = true;
    rows = build();
    ({ error } = await getSupabase().from("hunt_logs").upsert(rows, { onConflict: "id" }));
  }
  if (error && !legacySchema && missingUserId(error)) {
    legacySchema = true;
    rows = build();
    if (!rows.length) return [];
    ({ error } = await getSupabase().from("hunt_logs").upsert(rows, { onConflict: "id" }));
  }
  if (error) throw new Error(error.message);
  return rows.map((r) => r.id);
}

async function selectHunts(filter: { column: "user_id" | "team_code"; value: string }) {
  return getSupabase()
    .from("hunt_logs")
    .select("payload")
    .eq(filter.column, filter.value)
    .order("hunt_date", { ascending: false })
    .limit(500);
}

/**
 * Pull the signed-in hunter's hunts. On the pre-migration schema this falls
 * back to the team_code pull (pass the team to use for that).
 */
export async function pullMyHunts(legacyTeamCode?: string): Promise<HuntLog[]> {
  if (!isSupabaseConfigured) return [];
  const session = await requireSession();
  let res = legacySchema ? null : await selectHunts({ column: "user_id", value: session.user.id });
  if (!res || (res.error && missingUserId(res.error))) {
    legacySchema = true;
    if (!legacyTeamCode || !teamSyncable(legacyTeamCode)) throw new Error(LEGACY_NEEDS_TEAM);
    res = await selectHunts({ column: "team_code", value: teamKey(legacyTeamCode) });
  }
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []).map((r: { payload: HuntLog }) => migrateHunt({ ...toPayload(r.payload), synced: true }));
}
