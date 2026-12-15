import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import { isAuthSessionMissingError, type Session, type User } from "@supabase/supabase-js";
import { getSupabase, isSupabaseConfigured, SYNC_OFF_LINE } from "./supabase";
import { wipeLocalData } from "./localData";
import { deleteMyAccount } from "./moderation";

// Supabase Auth, email one-time code (plus password sign-in for existing
// accounts that have one — the App Review account). The session persists in AsyncStorage
// (see getSupabase), so a hunter signs in once per phone. Signed out, the
// logbook still works — it just stays on the phone.

type Auth = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  /** Emails a 6-digit code. Creates the account on first use. */
  signInWithEmail: (email: string) => Promise<void>;
  verifyOtp: (email: string, token: string) => Promise<void>;
  /** Existing accounts that have a password (e.g. the App Review account). No sign-up. */
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** Deletes the account on the server, then signs out and wipes this phone's data. */
  deleteAccount: () => Promise<void>;
};

const OFF = SYNC_OFF_LINE;

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const sb = getSupabase();
    let live = true;
    sb.auth
      .getSession()
      .then(({ data }) => live && setSession(data.session))
      // Unreadable stored session: treat as signed out instead of an unhandled rejection.
      .catch(() => live && setSession(null))
      .finally(() => live && setLoading(false));
    const { data: sub } = sb.auth.onAuthStateChange((_event, s) => setSession(s));
    // Token refresh only while the app is in front (Supabase's RN guidance).
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") sb.auth.startAutoRefresh();
      else sb.auth.stopAutoRefresh();
    });
    return () => {
      live = false;
      sub.subscription.unsubscribe();
      app.remove();
    };
  }, []);

  const value = useMemo<Auth>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      async signInWithEmail(email) {
        if (!isSupabaseConfigured) throw new Error(OFF);
        const { error } = await getSupabase().auth.signInWithOtp({
          email: email.trim(),
          options: { shouldCreateUser: true },
        });
        if (error) throw new Error(error.message);
      },
      async verifyOtp(email, token) {
        if (!isSupabaseConfigured) throw new Error(OFF);
        const { error } = await getSupabase().auth.verifyOtp({ email: email.trim(), token: token.trim(), type: "email" });
        if (error) throw new Error(error.message);
      },
      async signInWithPassword(email, password) {
        if (!isSupabaseConfigured) throw new Error(OFF);
        const { error } = await getSupabase().auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(/invalid login credentials/i.test(error.message) ? "Wrong email or password." : error.message);
      },
      async deleteAccount() {
        if (!isSupabaseConfigured) throw new Error(OFF);
        const r = await deleteMyAccount();
        if (!r.ok) throw new Error(r.message);
        // The login is gone server-side; drop the local session (refresh token is dead anyway).
        await getSupabase()
          .auth.signOut({ scope: "local" })
          .catch(() => {});
        await wipeLocalData();
        setSession(null);
      },
      async signOut() {
        if (!isSupabaseConfigured) return;
        const sb = getSupabase();
        const { error } = await sb.auth.signOut();
        if (!error) return;
        // Session already gone (expired, revoked, signed out elsewhere): that's
        // the state we wanted — don't block the hunter on it.
        if (isAuthSessionMissingError(error) || /session (not found|missing)/i.test(error.message)) {
          await sb.auth.signOut({ scope: "local" });
          return;
        }
        // Server unreachable or refused: still clear this phone's session so
        // sign-out never sticks, but tell the hunter what happened.
        const local = await sb.auth.signOut({ scope: "local" });
        if (local.error) throw new Error(local.error.message);
        throw new Error(`signed out on this phone, but the server didn't confirm (${error.message})`);
      },
    }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
