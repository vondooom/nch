#!/usr/bin/env node
// People search checks, no device and no server needed:  npm run check:search
//
// 1. Migration 20261214_people_search.sql: authenticated-only (REVOKE public /
//    anon, GRANT EXECUTE to authenticated, nothing granted to anon), public
//    columns only (no email / phone / auth.users), LIKE wildcards escaped,
//    limit capped at 20, caller excluded, fixed search_path, idempotent.
// 2. lib/social.ts searchPeople(): runs the real TypeScript (via sucrase) against
//    a fake supabase client. Covers the min length, nch_people_search as the
//    only RPC (no fallback to nch_search_hunters), "unavailable" when it isn't
//    deployed, "offline" on network errors, the caller and non-public columns
//    dropped, and follow state.
// 4. Migration 20261215_security_lockdown.sql: nch_search_hunters narrowed to
//    the same four public columns, authenticated-only, wrapper over
//    nch_people_search; guard triggers; anon revokes.
// 3. UI: debounce present, no request while offline, offline / unavailable
//    messages, Friends tab wiring.
// Never connects anywhere and never reads keys.

const Module = require("module");
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");
const { transform } = require("sucrase");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

let failures = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failures++;
    console.log(`  FAIL ${name}\n       ${e && e.message}`);
  }
}

// ── fake supabase client (configurable per test) ─────────────────────────
const ME = "00000000-0000-0000-0000-00000000000a";
const A = "00000000-0000-0000-0000-00000000000b";
const B = "00000000-0000-0000-0000-00000000000c";
let fake = { session: ME, rpc: async () => ({ data: [], error: null }), follows: [], followsError: null };
const rpcCalls = [];
let followFilter = "";
const client = {
  auth: { getSession: async () => ({ data: { session: fake.session ? { user: { id: fake.session } } : null } }) },
  rpc: async (fn, args) => {
    rpcCalls.push({ fn, args });
    return fake.rpc(fn, args);
  },
  from: (table) => {
    assert.equal(table, "nch_follows");
    const q = {
      select: () => q,
      or: (f) => {
        followFilter = f;
        return Promise.resolve({ data: fake.follows, error: fake.followsError });
      },
    };
    return q;
  },
};

const STUBS = {
  "@supabase/supabase-js": { __esModule: true, createClient: () => client },
  react: { __esModule: true, useEffect: () => {}, useState: (v) => [v, () => {}], useCallback: (f) => f },
  "@expo/vector-icons": { __esModule: true, Ionicons: { glyphMap: {} } },
  "@react-native-async-storage/async-storage": { __esModule: true, default: { getItem: async () => null, setItem: async () => {} } },
};
const supabasePath = path.join(root, "lib", "supabase.ts");
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request in STUBS) return `stub:${request}`;
  const r = resolve.call(this, request, ...rest);
  return r === supabasePath ? "stub:supabase" : r;
};
const stub = (name, exports) => {
  const m = new Module(`stub:${name}`);
  m.exports = exports;
  m.loaded = true;
  require.cache[`stub:${name}`] = m;
};
for (const [name, exports] of Object.entries(STUBS)) stub(name, exports);
stub("supabase", { __esModule: true, isSupabaseConfigured: true, getSupabase: () => client });
require.extensions[".ts"] = (module, filename) => {
  module._compile(transform(fs.readFileSync(filename, "utf8"), { transforms: ["typescript", "imports"], filePath: filename }).code, filename);
};

(async () => {
  // ── 1. migration ──────────────────────────────────────────────────────
  console.log("Migration 20261214_people_search.sql");
  const raw = read("supabase/migrations/20261214_people_search.sql");
  const sql = raw.replace(/--[^\n]*/g, ""); // code only, comments stripped
  const fnDecl = "public.nch_people_search(text, integer)";

  await check("header marks it APPLIED to the NorCalHunt project only", () => {
    assert.match(raw, /^-- APPLIED to NorCalHunt project buphicdjkmmswuifmkyo \(2026-12-14\)\. Any further change needs Chris OK\./m);
    assert.match(raw, /For the dedicated NorCalHunt Supabase project ONLY/);
    assert.doesNotMatch(raw, /NOT APPLIED/);
  });
  await check("REVOKE ALL from public and anon", () =>
    assert.match(sql, new RegExp(`revoke all on function ${fnDecl.replace(/[().]/g, "\\$&")} from public, anon;`)));
  await check("GRANT EXECUTE to authenticated only", () => {
    const grants = [...sql.matchAll(/grant\s+[^;]+;/gi)].map((m) => m[0]);
    assert.ok(grants.some((g) => /grant execute on function public\.nch_people_search\(text, integer\) to authenticated;/.test(g)), "no authenticated grant");
    for (const g of grants) assert.ok(!/\b(anon|public)\s*;/.test(g.replace(/on function public\./, "")), `grant reaches anon/public: ${g}`);
    assert.ok(!/to\s+anon\b/i.test(sql), "something is granted to anon");
  });
  await check("returns public columns only (no email / phone / private fields)", () => {
    const ret = sql.match(/returns table \(([^)]*)\)/i);
    assert.ok(ret, "no returns table (...)");
    const cols = ret[1].split(",").map((c) => c.trim().split(/\s+/)[0]);
    assert.deepEqual(cols, ["user_id", "handle", "display_name", "home_area"]);
    assert.match(sql, /select p\.user_id, p\.handle, p\.display_name, p\.home_area\s+from/);
    assert.ok(!/\b(email|phone|logbook_privacy|user_types)\b|auth\.users|p\.\*/i.test(sql), "private column referenced");
  });
  await check("LIKE wildcards escaped (\\ first, then % and _) with an explicit ESCAPE", () => {
    assert.ok(sql.includes(String.raw`replace(replace(replace(s, '\', '\\'), '%', '\%'), '_', '\_')`), "escape chain missing");
    assert.ok((sql.match(/escape '\\'/g) || []).length >= 2, "LIKE without ESCAPE");
  });
  await check("min 2 chars, query capped at 40, limit capped at 20", () => {
    assert.match(sql, /char_length\(e\.s\) >= 2/);
    assert.match(sql, /left\([^;]*, 40\)/);
    assert.match(sql, /limit least\(greatest\(coalesce\(lim, 20\), 1\), 20\)/);
  });
  await check("signed-in only and excludes the caller", () => {
    assert.match(sql, /me\.uid is not null/);
    assert.match(sql, /p\.user_id <> me\.uid/);
  });
  await check("fixed search_path; security invoker (profile RLS already allows authenticated reads)", () => {
    assert.match(sql, /security invoker set search_path = ''/);
    assert.match(read("supabase/migrations/20261113_social.sql"), /create policy "signed-in hunters read profiles"\s+on public\.nch_profiles for select to authenticated/);
  });
  await check("idempotent: if not exists / create or replace", () => {
    assert.match(sql, /create extension if not exists pg_trgm/);
    for (const m of sql.matchAll(/create (unique )?index (\w+ )?/gi)) assert.match(m[0] + sql.slice(m.index + m[0].length, m.index + m[0].length + 14), /if not exists/);
    assert.match(sql, /create or replace function public\.nch_people_search/);
    assert.ok(!/drop (table|policy|function)/i.test(sql), "drops something");
  });

  // ── 2. lib/social.ts ──────────────────────────────────────────────────
  console.log("lib/social.ts searchPeople()");
  const social = require(path.join(root, "lib", "social.ts"));

  await check("normalizePeopleQuery: trims, drops @, needs 2+, caps 40", () => {
    assert.equal(social.normalizePeopleQuery(" @ab "), "ab");
    assert.equal(social.normalizePeopleQuery("a"), "");
    assert.equal(social.normalizePeopleQuery("@"), "");
    assert.equal(social.normalizePeopleQuery("x".repeat(60)).length, 40);
  });
  await check("under 2 chars: no request", async () => {
    rpcCalls.length = 0;
    const r = await social.searchPeople("a");
    assert.deepEqual(r, { ok: true, data: [] });
    assert.equal(rpcCalls.length, 0);
  });
  await check("signed out: no request, signed_out", async () => {
    rpcCalls.length = 0;
    fake = { ...fake, session: null };
    const r = await social.searchPeople("chris");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "signed_out");
    assert.equal(rpcCalls.length, 0);
    fake = { ...fake, session: ME };
  });
  await check("uses nch_people_search, limit 20; drops self and non-public columns; follow state", async () => {
    rpcCalls.length = 0;
    fake = {
      ...fake,
      rpc: async () => ({
        data: [
          { user_id: ME, handle: "me", display_name: "Me", home_area: "" },
          { user_id: A, handle: "chris", display_name: "Chris", home_area: "Colusa", email: "x@y.z", phone: "555", logbook_privacy: "only_me" },
          { user_id: B, handle: null, display_name: "Chrissy", home_area: null },
        ],
        error: null,
      }),
      follows: [
        { follower_id: ME, followee_id: A, status: "accepted" },
        { follower_id: A, followee_id: ME, status: "accepted" },
        { follower_id: B, followee_id: ME, status: "accepted" },
      ],
    };
    const r = await social.searchPeople("@Chris");
    assert.equal(r.ok, true);
    assert.deepEqual(rpcCalls, [{ fn: "nch_people_search", args: { q: "Chris", lim: 20 } }]);
    assert.deepEqual(r.data.map((p) => p.userId), [A, B]);
    for (const p of r.data) assert.deepEqual(Object.keys(p).sort(), ["displayName", "followsMe", "handle", "homeArea", "iFollow", "userId", "userTypes"]);
    assert.ok(!JSON.stringify(r.data).match(/x@y\.z|555|only_me/), "private field leaked");
    assert.equal(social.followButtonFor(r.data[0]).label, "Friends");
    assert.equal(social.followButtonFor(r.data[1]).label, "Add friend");
    assert.match(followFilter, new RegExp(`follower_id\\.eq\\.${ME}`));
  });
  await check("only nch_people_search is called; extra server columns are dropped", async () => {
    rpcCalls.length = 0;
    fake = {
      ...fake,
      follows: [],
      rpc: async () => ({ data: [{ user_id: A, handle: "chris", display_name: "Chris", home_area: "", user_types: ["refuge_rat"], logbook_privacy: "public", updated_at: "x" }], error: null }),
    };
    const r = await social.searchPeople("chr");
    assert.deepEqual(rpcCalls.map((c) => c.fn), ["nch_people_search"]);
    assert.equal(r.ok, true);
    assert.equal(r.data.length, 1);
    assert.deepEqual(r.data[0].userTypes, []);
    assert.ok(!JSON.stringify(r.data).match(/logbook|updated_at|refuge_rat/), "non-public column leaked");
    assert.equal(social.followButtonFor(r.data[0]).label, "Follow");
  });
  await check("RPC not deployed → unavailable, no fallback to nch_search_hunters", async () => {
    rpcCalls.length = 0;
    fake = { ...fake, rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function public.nch_people_search" } }) };
    const r = await social.searchPeople("chr");
    assert.deepEqual(rpcCalls.map((c) => c.fn), ["nch_people_search"]);
    assert.equal(r.ok, false);
    assert.equal(r.reason, "unavailable");
  });
  await check("not deployed → unavailable (\"Search isn't available yet\")", async () => {
    fake = { ...fake, rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function" } }) };
    const r = await social.searchPeople("chr");
    assert.equal(r.ok, false);
    assert.equal(r.reason, "unavailable");
    assert.equal(r.message, "Search isn't available yet");
  });
  await check("network failure → offline (\"Search needs a connection\")", async () => {
    fake = { ...fake, rpc: async () => ({ data: null, error: { code: "", message: "TypeError: Network request failed" } }) };
    const r = await social.searchPeople("chr");
    assert.equal(r.reason, "offline");
    assert.equal(r.message, "Search needs a connection");
  });
  await check("follow button states", () => {
    const f = social.followButtonFor;
    assert.deepEqual(f({ iFollow: null, followsMe: null }), { label: "Follow", canPress: true });
    assert.deepEqual(f({ iFollow: "declined", followsMe: null }), { label: "Follow", canPress: true });
    assert.deepEqual(f({ iFollow: null, followsMe: "accepted" }), { label: "Add friend", canPress: true });
    assert.deepEqual(f({ iFollow: "pending", followsMe: null }), { label: "Requested", canPress: false });
    assert.deepEqual(f({ iFollow: "accepted", followsMe: null }), { label: "Following", canPress: false });
    assert.deepEqual(f({ iFollow: "accepted", followsMe: "accepted" }), { label: "Friends", canPress: false });
  });

  // ── 3. UI ─────────────────────────────────────────────────────────────
  console.log("UI");
  const ui = read("components/PeopleSearch.tsx");
  await check("debounced ~300 ms", () => {
    assert.equal(social.PEOPLE_SEARCH_DEBOUNCE_MS, 300);
    assert.match(ui, /setTimeout\([\s\S]*searchPeople\([\s\S]*PEOPLE_SEARCH_DEBOUNCE_MS\)/);
    assert.match(ui, /return \(\) => clearTimeout\(t\)/);
  });
  await check("no request while offline / signed out / under 2 chars", () => {
    const effect = ui.slice(ui.indexOf("useEffect("), ui.indexOf("setTimeout("));
    assert.match(effect, /if \(!ready \|\| !term \|\| !online\) \{[\s\S]*return;/);
  });
  await check("offline + unavailable messages shown", () => {
    assert.equal(social.PEOPLE_SEARCH_OFFLINE, "Search needs a connection");
    assert.match(ui, /\{PEOPLE_SEARCH_OFFLINE\}/);
    assert.match(ui, /PEOPLE_SEARCH_UNAVAILABLE/);
    assert.match(read("lib/online.ts"), /navigator\.onLine/);
  });
  await check("uses the existing follow flow and profile route", () => {
    assert.match(ui, /requestFollow\(h\.userId\)/);
    assert.match(ui, /pathname: "\/hunter\/\[id\]"/);
  });
  await check("Friends tab shows the search box (signed-in only)", () => {
    assert.match(read("components/ConnectSection.tsx"), /!ready \? <ConnectGate state=\{state\} \/> : <PeopleSearch \/>/);
    assert.match(ui, /if \(!ready\) return null;/);
  });

  // ── 4. security lockdown migration ────────────────────────────────────
  console.log("Lockdown migration (20261215)");
  const lock = read("supabase/migrations/20261215_security_lockdown.sql");
  await check("nch_search_hunters: same four public columns as nch_people_search", () => {
    assert.match(lock, /drop function if exists public\.nch_search_hunters\(text, integer\);/);
    assert.match(lock, /create function public\.nch_search_hunters\(q text, lim integer default 20\)\s*returns table \(user_id uuid, handle text, display_name text, home_area text\)/);
    assert.match(lock, /from public\.nch_people_search\(q, lim\) s;/);
    assert.ok(!/setof public\.nch_profiles|select p\.\*/i.test(lock), "still returns whole profile rows");
  });
  await check("nch_search_hunters: authenticated-only, fixed search_path", () => {
    assert.match(lock, /security invoker set search_path = ''/);
    assert.match(lock, /revoke all on function public\.nch_search_hunters\(text, integer\) from public, anon;/);
    assert.match(lock, /grant execute on function public\.nch_search_hunters\(text, integer\) to authenticated;/);
    assert.ok(!/^grant [^;\n]*nch_search_hunters[^;\n]* to [^;\n]*anon/im.test(lock), "granted to anon");
  });
  await check("guard triggers + anon revokes, one transaction", () => {
    for (const t of ["nch_trip_members_guard", "nch_follows_guard", "nch_group_invites_guard", "nch_trip_pins_guard", "blinds_guard"]) {
      assert.match(lock, new RegExp(`drop trigger if exists ${t} on`));
      assert.match(lock, new RegExp(`create trigger ${t} before update on`));
    }
    assert.match(lock, /revoke all on all tables\s+in schema public from anon;/);
    assert.match(lock, /^begin;/m);
    assert.match(lock, /^commit;/m);
  });

  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})();
