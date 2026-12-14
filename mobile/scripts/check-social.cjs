#!/usr/bin/env node
// Build 7 checks, no device and no server needed:  npm run check:social
//
// 1. Supabase gate. app.json / eas.json ship the NorCalHunt project URL and its
//    publishable (never secret) key; this check also simulates a build with
//    them blank, where isSupabaseConfigured is false, every lib/social.ts call returns a
//    typed "off" result, sync is a no-op, and supabase-js createClient() is
//    never reached. Any new exported social call that isn't listed here fails
//    the check, so it can't slip in ungated.
// 2. lib/privacy.ts rules: who sees an entry, and who gets the spot — for
//    hunts, and (Build 8) fishing and camping entries, where the lake / river /
//    campground and the camp SITE are precise locations like a blind.
// 3. Build 8 logbook storage migration (activity defaults to "hunt").
//
// Runs the real TypeScript from lib/ (via sucrase) with React Native / Expo /
// supabase-js swapped for stubs. Never sets real keys.

const Module = require("module");
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");
const { transform } = require("sucrase");

delete process.env.EXPO_PUBLIC_SUPABASE_URL;
delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
delete process.env.EXPO_PUBLIC_SUPABASE_KEY;

const root = path.join(__dirname, "..");
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));

let createClientCalls = 0;
const mem = new Map();
const STUBS = {
  "react-native-url-polyfill/auto": {},
  "@react-native-async-storage/async-storage": {
    __esModule: true,
    default: { getItem: async (k) => mem.get(k) ?? null, setItem: async (k, v) => void mem.set(k, v) },
  },
  // Simulates an unconfigured build: same extra, URL / keys blanked.
  "expo-constants": { __esModule: true, default: { expoConfig: { extra: { ...appJson.expo.extra, supabaseUrl: "", supabaseKey: "", supabaseAnonKey: "" } } } },
  "@supabase/supabase-js": {
    __esModule: true,
    createClient: () => {
      createClientCalls++;
      throw new Error("createClient() reached with Supabase unconfigured");
    },
    isAuthSessionMissingError: () => false,
  },
  react: { __esModule: true, useEffect: () => {}, useState: (v) => [v, () => {}] },
  "@expo/vector-icons": { __esModule: true, Ionicons: { glyphMap: {} } },
};

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request in STUBS) return `stub:${request}`;
  return resolve.call(this, request, ...rest);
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

(async () => {
  const supabase = lib("supabase.ts");
  const social = lib("social.ts");
  const privacy = lib("privacy.ts");

  console.log("Supabase config");
  const NCH_URL = "https://buphicdjkmmswuifmkyo.supabase.co";
  const publishableOnly = (k) => {
    assert.ok(/^sb_publishable_[A-Za-z0-9_-]+$/.test(k), `not a publishable key: ${k.slice(0, 16)}…`);
    assert.ok(!/sb_secret_|service_role/.test(k), "secret key in client config");
  };
  await check("app.json extra points at the NorCalHunt project with a publishable key", () => {
    assert.equal(appJson.expo.extra.supabaseUrl, NCH_URL);
    publishableOnly(appJson.expo.extra.supabaseKey);
    assert.equal(appJson.expo.extra.supabaseAnonKey ?? "", "");
  });
  await check("eas.json env matches app.json (publishable key only)", () => {
    const eas = JSON.parse(fs.readFileSync(path.join(root, "eas.json"), "utf8"));
    for (const [, b] of Object.entries(eas.build)) {
      if (!b.env) continue;
      assert.equal(b.env.EXPO_PUBLIC_SUPABASE_URL, NCH_URL);
      publishableOnly(b.env.EXPO_PUBLIC_SUPABASE_KEY);
      assert.equal(b.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "", "");
    }
  });
  console.log("Supabase gate (simulated blank URL / key)");
  await check("isSupabaseConfigured is false", () => assert.equal(supabase.isSupabaseConfigured, false));

  const hunt = { id: "hunt-1", date: "2026-11-13", locationKind: "club", refugeId: null, locationName: "X", blind: "B3", party: ["Me"], teamCode: "", sky: "", windDir: 0, windMph: 0, tempF: 0, start: "", end: "", notes: "", counts: {}, createdAt: 1 };
  const group = { id: "grp-1", name: "G", type: "crew", owner: true, inviteCode: "ABC-DEF", members: [], spotKeys: [], huntIds: [], ownerUserId: null, createdAt: 1 };
  const profile = { handle: "chris", displayName: "C", homeArea: "", logbookPrivacy: "friends", updatedAt: 0 };
  const uid = "00000000-0000-0000-0000-000000000001";

  // Every exported async call in lib/social.ts, with plausible args.
  const CALLS = {
    saveServerProfile: () => social.saveServerProfile(profile, []),
    fetchMyServerProfile: () => social.fetchMyServerProfile(),
    applyDefaultPrivacy: () => social.applyDefaultPrivacy("public"),
    searchHunters: () => social.searchHunters("chris"),
    searchPeople: () => social.searchPeople("chris"),
    getHunter: () => social.getHunter({ userId: uid }),
    requestFollow: () => social.requestFollow(uid),
    respondToFollow: () => social.respondToFollow(uid, true),
    unfollow: () => social.unfollow(uid),
    removeFollower: () => social.removeFollower(uid),
    unfriend: () => social.unfriend(uid),
    myFollows: () => social.myFollows(),
    hunterLog: () => social.hunterLog(uid),
    friendFeed: () => social.friendFeed(),
    publishGroup: () => social.publishGroup(group),
    createInvite: () => social.createInvite(uid, "member", 7, 1),
    listInvites: () => social.listInvites(uid),
    revokeInvite: () => social.revokeInvite(uid),
    peekInvite: () => social.peekInvite("ABCDE-FGHJK"),
    redeemInvite: () => social.redeemInvite("ABCDE-FGHJK"),
  };
  // Pure helpers: no network, nothing to gate.
  const PURE = new Set(["connectState", "hunterName", "invitableRoles", "cleanInviteInput", "parseInviteInput", "inviteLink", "inviteShareText", "inviteStatus", "normalizePeopleQuery", "isNetworkError", "followButtonFor"]);

  await check("every exported social function is covered here", () => {
    const fns = Object.entries(social).filter(([, v]) => typeof v === "function").map(([k]) => k);
    const missing = fns.filter((k) => !(k in CALLS) && !PURE.has(k));
    assert.deepEqual(missing, [], `add to CALLS or PURE: ${missing.join(", ")}`);
  });
  for (const [name, call] of Object.entries(CALLS)) {
    await check(`${name} → { ok: false, reason: "off" }`, async () => {
      const r = await call();
      assert.equal(r.ok, false);
      assert.equal(r.reason, "off");
    });
  }
  await check("pushHunts / pullMyHunts are no-ops", async () => {
    assert.deepEqual(await supabase.pushHunts([hunt]), []);
    assert.deepEqual(await supabase.pullMyHunts(), []);
  });
  await check("connectState(null) is 'off'", () => assert.equal(social.connectState(null), "off"));
  await check("getSupabase() still throws when unconfigured", () => assert.throws(() => supabase.getSupabase(), /not configured/));
  await check("supabase-js createClient() was never called", () => assert.equal(createClientCalls, 0));

  console.log("Invite codes");
  await check("parseInviteInput accepts link, path, bare code", () => {
    assert.equal(social.parseInviteInput("norcalhunt://invite/abcde-fghjk"), "ABCDE-FGHJK");
    assert.equal(social.parseInviteInput("https://x/invite/ABCDEFGHJK"), "ABCDE-FGHJK");
    assert.equal(social.parseInviteInput(" abcde fghjk "), "ABCDE-FGHJK");
    assert.equal(social.parseInviteInput("ABC-123"), null);
    assert.equal(social.parseInviteInput("ABCDE-FGHJ0"), null); // 0 isn't in the alphabet
  });
  await check("invitableRoles: never owner, never above yourself", () => {
    assert.deepEqual(social.invitableRoles("guide_service", "owner"), ["guide", "admin", "client"]);
    assert.deepEqual(social.invitableRoles("duck_club", "admin"), ["member", "manager", "guest"]);
    assert.deepEqual(social.invitableRoles("duck_club", "manager"), ["member", "guest"]);
    for (const r of ["guide", "member", "blindmate", "client", "guest"]) assert.deepEqual(social.invitableRoles("crew", r), []);
  });

  console.log("Logbook privacy");
  const full = { ...hunt, locationName: "Butte Sink club", blind: "Blind 3", notes: "gate 3 then north levee", party: ["Me", "Luis"], sightings: "specs over pond 2", counts: { "mallard.drake": 4 } };
  const ctx = (o) => ({ viewerId: "v", authorId: "a", isFriend: false, groups: [], ...o });
  const mate = { groupId: "g1", type: "crew", viewerRole: "member", withAuthor: true };
  const meta = (visibility, groupIds = []) => ({ visibility, groupIds });

  await check("signed out sees nothing, even public", () => assert.equal(privacy.viewHunt(ctx({ viewerId: null }), full, meta("public")), null));
  await check("only_me: nobody else", () => assert.equal(privacy.viewHunt(ctx({ isFriend: true, groups: [mate] }), full, meta("only_me")), null));
  await check("friends: friend sees birds + area, no spot/blind/notes/party", () => {
    const v = privacy.viewHunt(ctx({ isFriend: true }), full, meta("friends"));
    assert.ok(v);
    assert.equal(v.birds, 4);
    assert.equal(v.detail, null);
    assert.equal(v.partySize, 2);
    const json = JSON.stringify(v);
    for (const secret of ["Blind 3", "Butte Sink", "gate 3", "Luis", "pond 2"]) assert.ok(!json.includes(secret), `leaked ${secret}`);
  });
  await check("friends: non-friend stranger sees nothing", () => assert.equal(privacy.viewHunt(ctx(), full, meta("friends")), null));
  await check("public: stranger sees birds, no detail", () => {
    const v = privacy.viewHunt(ctx(), full, meta("public"));
    assert.ok(v && v.detail === null && v.area === "Club ground");
  });
  await check("groups: group-mate sees the detail", () => {
    const v = privacy.viewHunt(ctx({ groups: [mate] }), full, meta("groups"));
    assert.equal(v?.detail?.blind, "Blind 3");
  });
  await check("client in the hunt's guide service sees nothing, even public", () => {
    const client = { groupId: "g2", type: "guide_service", viewerRole: "client", withAuthor: true };
    assert.equal(privacy.viewHunt(ctx({ groups: [client], isFriend: true }), full, meta("public", ["g2"])), null);
  });
  await check("guest shares a group but isn't a group-mate: public entry, no detail", () => {
    const guest = { groupId: "g3", type: "duck_club", viewerRole: "guest", withAuthor: true };
    const v = privacy.viewHunt(ctx({ groups: [guest] }), full, meta("public"));
    assert.ok(v && v.detail === null);
    assert.equal(privacy.viewHunt(ctx({ groups: [guest] }), full, meta("groups")), null);
  });
  await check("owner always sees everything", () => {
    const v = privacy.viewHunt(ctx({ viewerId: "a" }), full, meta("only_me"));
    assert.equal(v?.detail?.notes, "gate 3 then north levee");
  });
  await check("coarseArea: refuge name, county + ground, never blind name", () => {
    assert.equal(privacy.coarseArea({ locationKind: "refuge", refugeId: "gray-lodge" }), "Gray Lodge");
    assert.equal(privacy.coarseArea({ locationKind: "free", refugeId: null }, { county: "Colusa", type: "rice" }), "Colusa County · rice");
    assert.equal(privacy.coarseArea({ locationKind: "club", refugeId: null }), "Club ground");
  });

  console.log("Fish & camp privacy (Build 8)");
  const fishLog = {
    ...hunt,
    id: "fish-1",
    activity: "fish",
    locationKind: "free",
    locationName: "Secret Hole on the Feather",
    blind: "",
    county: "Butte",
    notes: "under the 3rd snag past the bridge",
    party: ["Me", "Luis"],
    counts: {},
    fish: [{ id: "f1", species: "Striped Bass", count: 3, lengthIn: 28 }, { id: "f2", species: "Shad", count: 2 }],
    fishMethod: "lure",
  };
  const campLog = {
    ...hunt,
    id: "camp-1",
    activity: "camp",
    locationKind: "free",
    locationName: "Hidden Creek campground",
    blind: "Site 14",
    county: "Plumas",
    notes: "key under the rock",
    party: ["Me", "Jake"],
    counts: {},
    nights: 3,
  };
  const noLeak = (v, secrets) => {
    const json = JSON.stringify(v);
    for (const secret of secrets) assert.ok(!json.includes(secret), `leaked ${secret}`);
  };
  const FISH_SECRETS = ["Secret Hole", "Feather", "3rd snag", "Luis"];
  const CAMP_SECRETS = ["Hidden Creek", "Site 14", "key under", "Jake"];

  await check("fish · friends: friend gets county + catch, no spot / notes / party", () => {
    const v = privacy.viewHunt(ctx({ isFriend: true }), fishLog, meta("friends"));
    assert.ok(v);
    assert.equal(v.activity, "fish");
    assert.equal(v.area, "Butte County · fishing");
    assert.equal(v.fishCount, 5);
    assert.equal(v.fish[0].lengthIn, 28);
    assert.equal(v.fishMethod, "lure");
    assert.equal(v.birds, 0);
    assert.equal(v.detail, null);
    noLeak(v, FISH_SECRETS);
  });
  await check("fish · public stranger: no detail; friends-only stranger: nothing", () => {
    const v = privacy.viewHunt(ctx(), fishLog, meta("public"));
    assert.ok(v && v.detail === null);
    noLeak(v, FISH_SECRETS);
    assert.equal(privacy.viewHunt(ctx(), fishLog, meta("friends")), null);
  });
  await check("fish · only_me hides it from friends and group-mates", () => {
    assert.equal(privacy.viewHunt(ctx({ isFriend: true, groups: [mate] }), fishLog, meta("only_me")), null);
  });
  await check("camp · friends: county + nights only — campground, SITE and notes redacted", () => {
    const v = privacy.viewHunt(ctx({ isFriend: true }), campLog, meta("friends"));
    assert.ok(v);
    assert.equal(v.activity, "camp");
    assert.equal(v.area, "Plumas County · camping");
    assert.equal(v.nights, 3);
    assert.equal(v.detail, null);
    noLeak(v, CAMP_SECRETS);
  });
  await check("camp · public: stranger never gets the site", () => {
    const v = privacy.viewHunt(ctx(), campLog, meta("public"));
    assert.ok(v && v.detail === null);
    noLeak(v, CAMP_SECRETS);
  });
  await check("camp · group-mate gets the site (owner's groups setting allows it)", () => {
    const v = privacy.viewHunt(ctx({ groups: [mate] }), campLog, meta("groups"));
    assert.equal(v?.detail?.blind, "Site 14");
    assert.equal(v?.detail?.locationName, "Hidden Creek campground");
  });
  await check("camp · client / guest rules apply like hunts", () => {
    const client = { groupId: "g2", type: "guide_service", viewerRole: "client", withAuthor: true };
    assert.equal(privacy.viewHunt(ctx({ groups: [client], isFriend: true }), campLog, meta("public", ["g2"])), null);
    const guest = { groupId: "g3", type: "duck_club", viewerRole: "guest", withAuthor: true };
    const v = privacy.viewHunt(ctx({ groups: [guest] }), fishLog, meta("public"));
    assert.ok(v && v.detail === null);
  });
  await check("camp · owner sees the site and notes", () => {
    const v = privacy.viewHunt(ctx({ viewerId: "a" }), campLog, meta("only_me"));
    assert.equal(v?.detail?.blind, "Site 14");
    assert.equal(v?.detail?.notes, "key under the rock");
  });
  await check("coarseArea: fish / camp never use the place name; generic without a county", () => {
    assert.equal(privacy.coarseArea({ activity: "camp", locationKind: "free", refugeId: null }), "Campground");
    assert.equal(privacy.coarseArea({ activity: "fish", locationKind: "free", refugeId: null, county: "Shasta County" }), "Shasta County · fishing");
    const share = privacy.shareFields(campLog, "friends");
    assert.equal(share.coarseArea, "Plumas County · camping");
    noLeak(share, CAMP_SECRETS);
  });
  await check("server-redacted fish / camp payload still renders, still no secrets", () => {
    // What nch_redact_hunt_payload() hands a friend: precise keys stripped.
    const strip = (p) => {
      const { locationName, blind, notes, party, ...rest } = p;
      return { ...rest, partySize: party.length, redacted: true, coarseArea: privacy.shareFields(p, "friends").coarseArea };
    };
    const v = privacy.viewHunt(ctx({ isFriend: true }), strip(campLog), meta("friends"));
    assert.equal(v.area, "Plumas County · camping");
    assert.equal(v.nights, 3);
    assert.equal(v.partySize, 2);
    noLeak(v, CAMP_SECRETS);
  });
  await check("live server redaction strips every field fish / camp keep precise data in", () => {
    const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261113_social.sql"), "utf8");
    const m = sql.match(/nch_redact_hunt_payload\(p jsonb\)[\s\S]*?array\[([\s\S]*?)\]/);
    assert.ok(m, "nch_redact_hunt_payload key list not found");
    const keys = [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]);
    for (const k of ["locationName", "blind", "notes", "party", "photo"]) assert.ok(keys.includes(k), `server doesn't strip ${k}`);
  });
  await check("pre-Build 8 entry (no activity) reads as a hunt", () => {
    const v = privacy.viewHunt(ctx({ isFriend: true }), full, meta("friends"));
    assert.equal(v.activity, "hunt");
    assert.equal(v.fishCount, 0);
    assert.equal(v.nights, 0);
  });

  console.log("Logbook storage migration (Build 8)");
  const huntLog = lib("huntLog.ts");
  const storage = lib("storage.ts");
  await check("old logs get activity 'hunt' once; fish / camp untouched; loadHunts drops them", async () => {
    mem.clear();
    const old = { ...hunt, id: "old-1", counts: { mallardDrake: 2 } };
    mem.set(storage.KEYS.huntsSeeded, "true");
    mem.set(storage.KEYS.hunts, JSON.stringify([old, fishLog, campLog]));
    const logs = await huntLog.loadLogs();
    assert.deepEqual(logs.map((h) => h.activity).sort(), ["camp", "fish", "hunt"]);
    const stored = JSON.parse(mem.get(storage.KEYS.hunts));
    assert.equal(stored.find((h) => h.id === "old-1").activity, "hunt");
    assert.equal(stored.find((h) => h.id === "fish-1").activity, "fish");
    assert.equal(mem.get(storage.KEYS.logsActivityMigration), "true");
    assert.equal(logs.find((h) => h.id === "old-1").counts["mallard.drake"], 2);
    assert.equal(logs.find((h) => h.id === "camp-1").blind, "Site 14");
    assert.equal(logs.find((h) => h.id === "camp-1").nights, 3);
    const hunts = await huntLog.loadHunts();
    assert.deepEqual(hunts.map((h) => h.id), ["old-1"]);
  });
  await check("migration is idempotent (second run, and with the flag lost)", async () => {
    const before = mem.get(storage.KEYS.hunts);
    await huntLog.migrateLogStorage();
    assert.equal(mem.get(storage.KEYS.hunts), before);
    mem.delete(storage.KEYS.logsActivityMigration);
    await huntLog.migrateLogStorage();
    assert.equal(mem.get(storage.KEYS.hunts), before);
    assert.equal(mem.get(storage.KEYS.logsActivityMigration), "true");
  });
  await check("stats split by activity: birds, fish, nights", () => {
    const logs = [huntLog.migrateHunt({ ...full }), huntLog.migrateHunt(fishLog), huntLog.migrateHunt(campLog)];
    assert.deepEqual(huntLog.activityMix(logs), { hunt: 1, fish: 1, camp: 1 });
    assert.equal(huntLog.fishStats(logs).fish, 5);
    assert.equal(huntLog.fishStats(logs).biggest.lengthIn, 28);
    assert.equal(huntLog.campStats(logs).nights, 3);
    assert.equal(huntLog.seasonStats(huntLog.onlyHunts(logs)).hunts, 1);
    assert.deepEqual(huntLog.entryTally(logs[2]), { n: 3, unit: "nights" });
  });

  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})();
