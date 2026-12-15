import { getSupabase, isSupabaseConfigured } from "./supabase";
import { cleanTypes } from "./userTypes";
import type { HunterProfile } from "./social";

// Report, block, and delete-my-account (20261215_app_store_readiness.sql).
//
// Block: nch_block_user(target) adds the row and drops follows both ways. A
// blocked pair can't follow each other, doesn't show up in each other's
// search, and doesn't see each other's entries. Unblock = delete my row.
// Report: insert-only; nobody can read reports from the app.

export type ModResult<T = null> = { ok: true; data: T } | { ok: false; message: string };

export const REPORT_REASONS = [
  { id: "spam", label: "Spam" },
  { id: "harassment", label: "Harassment or bullying" },
  { id: "inappropriate", label: "Inappropriate content" },
  { id: "other", label: "Something else" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["id"];
export type ReportTarget = "profile" | "hunt" | "trip";
export const REPORT_DETAILS_MAX = 1000;

const OFF: ModResult<never> = { ok: false, message: "Needs the Local Hunts server." };

async function signedIn<T>(fn: (uid: string) => Promise<ModResult<T>>): Promise<ModResult<T>> {
  if (!isSupabaseConfigured) return OFF;
  try {
    const { data } = await getSupabase().auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) return { ok: false, message: "Sign in first." };
    return await fn(uid);
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : String(e) };
  }
}

export function reportContent(target: ReportTarget, targetId: string, reason: ReportReason, details: string): Promise<ModResult> {
  return signedIn(async () => {
    const note = details.trim().slice(0, REPORT_DETAILS_MAX);
    // No .select(): reporters can't read reports back.
    const { error } = await getSupabase()
      .from("nch_reports")
      .insert({ target_type: target, target_id: targetId, reason, details: note || null });
    return error ? { ok: false, message: error.message } : { ok: true, data: null };
  });
}

export function blockUser(userId: string): Promise<ModResult> {
  return signedIn(async () => {
    const { error } = await getSupabase().rpc("nch_block_user", { target: userId });
    return error ? { ok: false, message: error.message } : { ok: true, data: null };
  });
}

export function unblockUser(userId: string): Promise<ModResult> {
  return signedIn(async (uid) => {
    const { error } = await getSupabase().from("nch_blocks").delete().eq("blocker_id", uid).eq("blocked_id", userId);
    return error ? { ok: false, message: error.message } : { ok: true, data: null };
  });
}

/** Have I blocked this hunter? */
export function isBlockedByMe(userId: string): Promise<ModResult<boolean>> {
  return signedIn(async (uid) => {
    const { count, error } = await getSupabase()
      .from("nch_blocks")
      .select("blocked_id", { count: "exact", head: true })
      .eq("blocker_id", uid)
      .eq("blocked_id", userId);
    return error ? { ok: false, message: error.message } : { ok: true, data: (count ?? 0) > 0 };
  });
}

export type BlockedHunter = Pick<HunterProfile, "userId" | "handle" | "displayName" | "homeArea" | "userTypes">;

export function listBlocked(): Promise<ModResult<BlockedHunter[]>> {
  return signedIn(async (uid) => {
    const sb = getSupabase();
    const { data, error } = await sb.from("nch_blocks").select("blocked_id, created_at").eq("blocker_id", uid).order("created_at", { ascending: false });
    if (error) return { ok: false, message: error.message };
    const ids = (data ?? []).map((r: { blocked_id: string }) => r.blocked_id);
    if (!ids.length) return { ok: true, data: [] };
    const { data: profs, error: pErr } = await sb.from("nch_profiles").select("user_id, handle, display_name, home_area, user_types").in("user_id", ids);
    if (pErr) return { ok: false, message: pErr.message };
    type Row = { user_id: string; handle: string | null; display_name: string | null; home_area: string | null; user_types: string[] | null };
    const byId = new Map((profs ?? []).map((p: Row) => [p.user_id, p]));
    return {
      ok: true,
      data: ids.map((id) => {
        const p = byId.get(id);
        return { userId: id, handle: p?.handle ?? "", displayName: p?.display_name ?? "", homeArea: p?.home_area ?? "", userTypes: cleanTypes(p?.user_types ?? []) };
      }),
    };
  });
}

/** Server side: profile, logs, follows, blocks, trips you organized, groups you own, then the login. */
export function deleteMyAccount(): Promise<ModResult> {
  return signedIn(async () => {
    const { error } = await getSupabase().rpc("nch_delete_my_account");
    return error ? { ok: false, message: error.message } : { ok: true, data: null };
  });
}
