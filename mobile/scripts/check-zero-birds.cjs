#!/usr/bin/env node
// Zero-bird ("skunked") hunt checks, no device and no server needed:
//   npm run check:zero
//
// 1. The hunt save path in the Logbook doesn't demand birds or a note.
// 2. A 0-bird hunt survives storage offline, then pushes and pulls through
//    lib/supabase.ts (against a fake client) with counts = {}.
// 3. Stats, blinds, leaderboard, share text and the friends view show 0
//    birds with no NaN / Infinity, and never as "hot" or "best".
//
// Runs the real TypeScript from lib/ (via sucrase, like check-social) with
// React Native / Expo / supabase-js swapped for stubs. Never sets real keys.

const Module = require("module");
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");
const { transform } = require("sucrase");

for (const k of ["URL", "KEY", "ANON_KEY"]) delete process.env[`EXPO_PUBLIC_SUPABASE_${k}`];

const root = path.join(__dirname, "..");
const UID = "11111111-1111-4111-8111-111111111111";
const mem = new Map();
const server = new Map(); // hunt_logs rows by id

const fakeClient = {
  auth: { getSession: async () => ({ data: { session: { user: { id: UID } } } }) },
  from(table) {
    assert.equal(table, "hunt_logs");
    const q = {
      upsert: async (rows) => {
        // JSON round trip = what the jsonb column really receives.
        for (const r of JSON.parse(JSON.stringify(rows))) server.set(r.id, r);
        return { error: null };
      },
      select: () => q,
      eq: () => q,
      order: () => q,
      limit: async () => ({ data: [...server.values()].map((r) => ({ payload: r.payload })), error: null }),
    };
    return q;
  },
};

const STUBS = {
  "react-native-url-polyfill/auto": {},
  "@react-native-async-storage/async-storage": {
    __esModule: true,
    default: {
      getItem: async (k) => mem.get(k) ?? null,
      setItem: async (k, v) => void mem.set(k, v),
      removeItem: async (k) => void mem.delete(k),
    },
  },
  "expo-constants": { __esModule: true, default: { expoConfig: { extra: { supabaseUrl: "https://example.invalid", supabaseKey: "test" } } } },
  "@supabase/supabase-js": { __esModule: true, createClient: () => fakeClient, isAuthSessionMissingError: () => false },
  react: { __esModule: true, useEffect: () => {}, useState: (v) => [v, () => {}] },
  "@expo/vector-icons": { __esModule: true, Ionicons: { glyphMap: {} } },
};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  return request in STUBS ? `stub:${request}` : resolve.call(this, request, ...rest);
};
for (const [name, exports] of Object.entries(STUBS)) {
  const m = new Module(`stub:${name}`);
  m.exports = exports;
  m.loaded = true;
  require.cache[`stub:${name}`] = m;
}
require.extensions[".ts"] = (module, filename) => {
  const src = fs.readFileSync(filename, "utf8");
  module._compile(transform(src, { transforms: ["typescript", "imports"], filePath: filename }).code, filename);
};
const lib = (f) => require(path.join(root, "lib", f));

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

/** Every number anywhere in v is finite. */
function finite(v, at = "value") {
  if (typeof v === "number") assert.ok(Number.isFinite(v), `${at} is ${v}`);
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) finite(x, `${at}.${k}`);
}

(async () => {
  const log = lib("huntLog.ts");
  const { KEYS } = lib("storage.ts");
  const blinds = lib("blinds.ts");
  const board = lib("leaderboard.ts");
  const privacy = lib("privacy.ts");
  const supabase = lib("supabase.ts");

  const zero = {
    id: "hunt-zero", activity: "hunt", date: "2026-11-14", locationKind: "refuge", refugeId: "gray-lodge", locationName: "Gray Lodge WA",
    blind: "Pond 8", blindId: "b-zero", party: ["Me"], teamCode: "", sky: "", windDir: 0, windMph: 0, tempF: 0,
    start: "06:30", end: "10:00", notes: "", counts: {}, createdAt: 1, synced: false,
  };
  const three = { ...zero, id: "hunt-three", date: "2026-11-15", locationName: "Yolo", refugeId: "yolo-bypass", blindId: "b-three", counts: { "mallard.drake": 3 }, createdAt: 2 };

  console.log("Save and sync");
  await check("saveDraft() has no bird-count or note gate for hunts", () => {
    const src = fs.readFileSync(path.join(root, "app/(tabs)/tracker.tsx"), "utf8");
    const from = src.indexOf("async function saveDraft()");
    const body = src.slice(from, src.indexOf("commit(next)", from));
    assert.ok(from > 0 && body.length > 0);
    // The only early exit before the hunt is stored is the fish / camp hand-off.
    assert.deepEqual(body.match(/\breturn\b[^;]*;/g), ["return saveOther(activity);"]);
  });
  await check("bad counts are still cleaned: negative, non-numeric, zero", () => {
    assert.deepEqual(log.migrateCounts({ gwt: -2, pintail: "abc", spec: 0, canada: "2" }), { canada: 2 });
  });
  await check("offline: a 0-bird hunt is stored and read back", async () => {
    mem.set(KEYS.huntsSeeded, "true");
    await log.saveHunts([zero]);
    const back = await log.loadHunts();
    assert.equal(back.length, 1);
    assert.deepEqual(back[0].counts, {});
    assert.equal(back[0].synced, false);
  });
  await check("sync: it pushes and pulls back intact", async () => {
    assert.deepEqual(await supabase.pushHunts(await log.loadHunts()), ["hunt-zero"]);
    const row = server.get("hunt-zero");
    assert.deepEqual(row.payload.counts, {});
    assert.equal(row.payload.activity, "hunt");
    const [h] = await supabase.pullMyHunts();
    assert.equal(h.id, "hunt-zero");
    assert.equal(log.total(h.counts), 0);
    assert.equal(h.synced, true);
  });

  console.log("Display");
  await check("logbook tally and bag limits read 0", () => {
    assert.deepEqual(log.entryTally(zero), { n: 0, unit: "birds" });
    const rows = log.bagStatus(zero.counts, 1, zero.date, false);
    finite(rows);
    assert.ok(rows.every((r) => r.count === 0 && r.level !== "over"));
  });
  await check("season stats: finite, and the zero counts in the average", () => {
    const only = log.seasonStats([zero]);
    finite(only);
    assert.equal(only.hunts, 1);
    assert.equal(only.avgPerHunt, 0);
    assert.deepEqual(only.species, []);
    assert.equal(log.seasonStats([zero, three]).avgPerHunt, 1.5);
  });
  await check("blinds: hunted for zero is cold, never hot", () => {
    const b = (id) => ({ id, name: id, type: "pond", spotKey: null });
    const alone = blinds.hotBlinds([b("b-zero")], [zero], "2026-11-16");
    finite(alone.map((r) => r.perHunter));
    assert.equal(alone[0].recentHunts, 1);
    assert.equal(alone[0].heat, "cold");
    const heat = Object.fromEntries(blinds.hotBlinds([b("b-zero"), b("b-three"), b("b-none")], [zero, three], "2026-11-16").map((r) => [r.blind.id, r.heat]));
    assert.deepEqual(heat, { "b-three": "hot", "b-zero": "cold", "b-none": "none" });
  });
  await check("leaderboard and share text", () => {
    const only = board.buildBoard([zero], log.seasonOf(zero.date), false);
    finite(only);
    assert.equal(only.hunts, 1);
    assert.deepEqual(only.hunters, [{ name: "Me", hunts: 1, birds: 0, perHunt: 0 }]);
    const season = board.boardShareText(only);
    assert.match(season, /1 hunts · 0 birds/);
    assert.doesNotMatch(season, /Best spots|Top bird|NaN|undefined/);
    const card = board.huntShareText(zero);
    assert.match(card, /0 birds · 1 hunter\n/);
    assert.match(card, /Skunked/);
    assert.doesNotMatch(card, /NaN|undefined/);
  });
  await check("friends' view shows the hunt with 0 birds", () => {
    const v = privacy.viewHunt(privacy.previewContext("friend"), zero, { visibility: "friends", groupIds: [] });
    assert.ok(v);
    assert.equal(v.birds, 0);
    assert.equal(v.activity, "hunt");
  });

  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})();
