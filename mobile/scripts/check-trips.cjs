#!/usr/bin/env node
// Build 8 trips checks, no device and no server needed:  npm run check:trips
//
// 1. lib/tripsCore.ts rules — who sees what (members vs. an invite-link
//    preview vs. nobody), the seeded gear lists, claim / unclaim / check-off,
//    RSVPs, invites and joining by code (idempotent).
// 2. lib/trips.ts store — offline-first with Supabase unconfigured (never
//    touches supabase-js), then "configured, but the trips tables aren't on
//    the server": the first 404 / PGRST205 is remembered, the app stays local,
//    nothing throws, and later syncs make no network calls at all.
// 3. supabase/migrations/20261209_trips.sql static checks — RLS on every
//    table it creates, members-only reads, locked-down definer functions, and
//    a preview RPC that returns only name / type / start / head count.
//
// Runs the real TypeScript from lib/ (via sucrase, like check-social) with
// React Native / Expo / supabase-js swapped for stubs. Never sets real keys.

const Module = require("module");
const fs = require("fs");
const path = require("path");
const assert = require("assert/strict");
const { transform } = require("sucrase");

delete process.env.EXPO_PUBLIC_SUPABASE_URL;
delete process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
delete process.env.EXPO_PUBLIC_SUPABASE_KEY;

const root = path.join(__dirname, "..");
const UID = "11111111-1111-4111-8111-111111111111";

// ── stubs ────────────────────────────────────────────────────────────────

const mem = new Map();
const extra = { supabaseUrl: "", supabaseKey: "", supabaseAnonKey: "" };
let createClientCalls = 0;
let netCalls = 0;
// Fake client for "configured, signed in, but 20261209_trips.sql isn't applied".
function missingTablesClient() {
  const notFound = (what) => ({ data: null, status: 404, error: { code: what === "rpc" ? "PGRST202" : "PGRST205", message: `Could not find the ${what === "rpc" ? "function" : "table"} in the schema cache` } });
  const chain = (what) => {
    const q = {};
    for (const m of ["select", "insert", "upsert", "update", "delete", "eq", "in", "is", "order", "limit"]) q[m] = () => q;
    q.then = (res, rej) => {
      netCalls++;
      return Promise.resolve(notFound(what)).then(res, rej);
    };
    return q;
  };
  return {
    auth: { getSession: async () => ({ data: { session: { user: { id: UID } } } }) },
    from: () => chain("table"),
    rpc: () => chain("rpc"),
  };
}
let clientFactory = () => {
  throw new Error("createClient() reached with Supabase unconfigured");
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
  "expo-constants": { __esModule: true, default: { expoConfig: { extra } } },
  "@supabase/supabase-js": {
    __esModule: true,
    createClient: (...a) => {
      createClientCalls++;
      return clientFactory(...a);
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

const libDir = path.join(root, "lib");
const lib = (f) => require(path.join(libDir, f));
/** Fresh copies of every lib/ module (so lib/supabase.ts re-reads the config). */
const reloadLib = () => {
  for (const k of Object.keys(require.cache)) if (k.startsWith(libDir)) delete require.cache[k];
};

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

const noLeak = (v, secrets) => {
  const json = JSON.stringify(v);
  for (const s of secrets) assert.ok(!json.includes(s), `leaked ${s}`);
};

(async () => {
  // Make sure the core really is React-Native-free: required on its own, before any stub use.
  const coreSrc = fs.readFileSync(path.join(libDir, "tripsCore.ts"), "utf8");
  const core = lib("tripsCore.ts");

  // ── 1. core rules ──────────────────────────────────────────────────────

  console.log("Trips core (lib/tripsCore.ts)");
  await check("tripsCore imports nothing (pure, runs under node)", () => {
    assert.deepEqual(coreSrc.match(/^\s*import .* from .*/gm) ?? [], []);
    assert.ok(!/require\(/.test(coreSrc));
  });

  const OWNER = { userId: "owner-1", name: "Chris", handle: "chris" };
  const FRIEND = { userId: "friend-1", name: "Luis", handle: "luis" };
  const FRIEND2 = { userId: "friend-2", name: "Jake" };
  const STRANGER = "stranger-1";
  const START = "2026-12-20T05:30:00.000Z";

  const made = core.createTrip(
    { type: "hunt", name: "Opener at the club", startAt: START, meetPoint: { label: "Gate 3 by the levee", lat: 39.4321, lng: -121.9876 }, notes: "Combo is 4471. Park by the pump house." },
    OWNER,
    1000,
    "ABCD-EFGH",
  );
  assert.ok(made.ok, made.error);
  let trip = made.trip;
  const step = (r) => {
    assert.ok(r.ok, r.error);
    return r.trip;
  };
  trip = step(core.inviteFriends(trip, OWNER.userId, [FRIEND, FRIEND2]));
  trip = step(core.addPin(trip, FRIEND.userId, { label: "Pond 2 blind", lat: 39.44, lng: -121.99, kind: "waypoint" }));
  trip = step(core.addUpdate(trip, OWNER.userId, "Bring the spare key for the gate"));
  trip = step(core.addItem(trip, FRIEND.userId, "Spinning-wing decoy"));
  const SECRETS = ["39.43", "121.98", "39.44", "Gate 3", "Pond 2", "4471", "pump house", "spare key", "Spinning-wing", "Decoys", "Luis", "Jake", "Chris", "friend-1", "owner-1"];

  await check("createTrip: owner is the only member, going; seeded checklist; code kept", () => {
    assert.equal(made.trip.members.length, 1);
    assert.equal(made.trip.members[0].role, "owner");
    assert.equal(made.trip.members[0].rsvp, "going");
    assert.equal(made.trip.code, "ABCD-EFGH");
    assert.deepEqual(made.trip.items.map((i) => i.label), core.seedLabels("hunt"));
    assert.ok(core.isUuid(made.trip.id));
  });
  await check("createTrip rejects bad input", () => {
    assert.equal(core.createTrip({ type: "hunt", name: "  ", startAt: START }, OWNER).ok, false);
    assert.equal(core.createTrip({ type: "golf", name: "x", startAt: START }, OWNER).ok, false);
    assert.equal(core.createTrip({ type: "camp", name: "x", startAt: "not a date" }, OWNER).ok, false);
    assert.equal(core.createTrip({ type: "camp", name: "x", startAt: START, endAt: "2026-12-01T00:00:00Z" }, OWNER).ok, false);
    assert.equal(core.createTrip({ type: "camp", name: "x", startAt: START, meetPoint: { label: "", lat: 95, lng: 0 } }, OWNER).ok, false);
    assert.equal(core.createTrip({ type: "camp", name: "x", startAt: START, meetPoint: { label: "", lat: 39 } }, OWNER).ok, false);
  });

  console.log("Who sees what");
  await check("signed out / no viewer: nothing", () => {
    assert.equal(core.viewTripAs(trip, null), null);
    assert.equal(core.viewTripAs(trip, { userId: null }), null);
  });
  await check("non-member without the code: nothing", () => {
    assert.equal(core.viewTripAs(trip, { userId: STRANGER }), null);
    assert.equal(core.viewTripAs(trip, { userId: STRANGER, code: "ZZZZ-ZZZZ" }), null);
  });
  await check("non-member with the invite link: name / type / date / head count ONLY", () => {
    for (const code of ["ABCD-EFGH", "norcalhunt://trip/abcd-efgh", "abcdefgh"]) {
      const v = core.viewTripAs(trip, { userId: STRANGER, code });
      assert.equal(v.access, "preview");
      assert.deepEqual(Object.keys(v.preview).sort(), ["code", "memberCount", "name", "startAt", "type"]);
      assert.equal(v.preview.memberCount, 3);
      assert.equal(v.preview.name, "Opener at the club");
      assert.ok(!("trip" in v));
      noLeak(v, SECRETS);
    }
  });
  await check("signed-out holder of the link still gets the preview, never more", () => {
    const v = core.viewTripAs(trip, { userId: null, code: "ABCD-EFGH" });
    assert.equal(v.access, "preview");
    noLeak(v, SECRETS);
  });
  await check("member sees everything: meet coords, pins, notes, updates, checklist, members", () => {
    for (const who of [FRIEND.userId, FRIEND2.userId, OWNER.userId]) {
      const v = core.viewTripAs(trip, { userId: who });
      assert.equal(v.access, "member");
      assert.equal(v.trip.meetPoint.lat, 39.4321);
      assert.equal(v.trip.pins[0].label, "Pond 2 blind");
      assert.ok(v.trip.notes.includes("4471"));
      assert.equal(v.trip.updates.length, 1);
      assert.equal(v.trip.items.length, 7);
      assert.equal(v.trip.members.length, 3);
      assert.equal(v.isOwner, who === OWNER.userId);
    }
  });
  await check("a member who said 'no' is still a member (still sees the detail)", () => {
    const t = step(core.rsvp(trip, FRIEND2.userId, "no"));
    assert.equal(core.viewTripAs(t, { userId: FRIEND2.userId }).access, "member");
  });
  await check("leaving or being removed drops you to nothing (or the preview with the code)", () => {
    const left = step(core.leaveTrip(trip, FRIEND.userId));
    assert.equal(core.viewTripAs(left, { userId: FRIEND.userId }), null);
    assert.equal(core.viewTripAs(left, { userId: FRIEND.userId, code: left.code }).access, "preview");
    const removed = step(core.removeMember(trip, OWNER.userId, FRIEND2.userId));
    assert.equal(core.viewTripAs(removed, { userId: FRIEND2.userId }), null);
    assert.equal(core.leaveTrip(trip, OWNER.userId).ok, false, "organizer can't leave");
    assert.equal(core.removeMember(trip, FRIEND.userId, FRIEND2.userId).ok, false, "only organizer removes");
  });
  await check("share text carries the link, not the meet point or notes", () => {
    const s = core.tripShareText(trip);
    assert.ok(s.includes("norcalhunt://trip/ABCD-EFGH"));
    noLeak(s, ["Gate 3", "39.43", "4471", "Pond 2"]);
  });
  await check("non-members can't add pins, items, updates or RSVP", () => {
    assert.equal(core.addPin(trip, STRANGER, { label: "x", lat: 39, lng: -121 }).ok, false);
    assert.equal(core.addItem(trip, STRANGER, "Beer").ok, false);
    assert.equal(core.addUpdate(trip, STRANGER, "hi").ok, false);
    assert.equal(core.rsvp(trip, STRANGER, "going").ok, false);
    assert.equal(core.claimItem(trip, STRANGER, trip.items[0].id).ok, false);
  });

  console.log("Seeded checklists");
  await check("hunt / fish / camp seeds", () => {
    assert.deepEqual(core.seedLabels("hunt"), ["Decoys", "Waders", "Calls", "Shells", "Blind bag", "Dog gear"]);
    assert.deepEqual(core.seedLabels("fish"), ["Rods", "Tackle", "Bait", "Cooler", "Fishing license", "Net"]);
    assert.deepEqual(core.seedLabels("camp"), ["Tent", "Sleeping bags", "Stove", "Fuel", "Water", "Lantern", "First aid"]);
  });
  await check("mixed: a union from all three, no duplicates", () => {
    const m = core.seedLabels("mixed");
    assert.equal(new Set(m.map((x) => x.toLowerCase())).size, m.length);
    for (const t of ["hunt", "fish", "camp"]) {
      const from = core.seedLabels(t).filter((x) => m.includes(x));
      assert.ok(from.length >= 3, `mixed has only ${from.length} ${t} items`);
    }
  });
  await check("seedChecklist: fresh ids, unclaimed, not done, added by the organizer", () => {
    const items = core.seedChecklist("camp", "owner-1", 5);
    assert.equal(items.length, 7);
    assert.equal(new Set(items.map((i) => i.id)).size, 7);
    for (const i of items) {
      assert.equal(i.claimedBy, null);
      assert.equal(i.done, false);
      assert.equal(i.addedBy, "owner-1");
    }
  });
  await check("seed: false starts with an empty list; addItem refuses duplicates and blanks", () => {
    const t = step(core.createTrip({ type: "fish", name: "Shad run", startAt: START, seed: false }, OWNER));
    assert.equal(t.items.length, 0);
    const t2 = step(core.addItem(t, OWNER.userId, "  Ice  "));
    assert.equal(t2.items[0].label, "Ice");
    assert.equal(core.addItem(t2, OWNER.userId, "ice").ok, false);
    assert.equal(core.addItem(t2, OWNER.userId, "   ").ok, false);
  });

  console.log("Who's bringing what");
  const decoys = trip.items.find((i) => i.label === "Decoys").id;
  const friendsItem = trip.items.find((i) => i.label === "Spinning-wing decoy").id;
  await check("claim: member claims an open item", () => {
    const t = step(core.claimItem(trip, FRIEND.userId, decoys));
    assert.equal(t.items.find((i) => i.id === decoys).claimedBy, FRIEND.userId);
    assert.equal(trip.items.find((i) => i.id === decoys).claimedBy, null, "input not mutated");
  });
  await check("claim: can't steal someone else's claim (not even the organizer)", () => {
    const t = step(core.claimItem(trip, FRIEND.userId, decoys));
    const r = core.claimItem(t, FRIEND2.userId, decoys);
    assert.equal(r.ok, false);
    assert.match(r.error, /Luis is already bringing/);
    assert.equal(core.claimItem(t, OWNER.userId, decoys).ok, false);
  });
  await check("claim: claiming your own item again is a no-op", () => {
    const t = step(core.claimItem(trip, FRIEND.userId, decoys));
    assert.equal(step(core.claimItem(t, FRIEND.userId, decoys)), t);
  });
  await check("unclaim: claimer can, organizer can, another member can't", () => {
    const t = step(core.claimItem(trip, FRIEND.userId, decoys));
    assert.equal(core.unclaimItem(t, FRIEND2.userId, decoys).ok, false);
    assert.equal(step(core.unclaimItem(t, FRIEND.userId, decoys)).items.find((i) => i.id === decoys).claimedBy, null);
    assert.equal(step(core.unclaimItem(t, OWNER.userId, decoys)).items.find((i) => i.id === decoys).claimedBy, null);
    // …and once it's free, someone else can take it.
    const freed = step(core.unclaimItem(t, OWNER.userId, decoys));
    assert.equal(step(core.claimItem(freed, FRIEND2.userId, decoys)).items.find((i) => i.id === decoys).claimedBy, FRIEND2.userId);
  });
  await check("done toggles on and off; claim survives", () => {
    const t = step(core.claimItem(trip, FRIEND.userId, decoys));
    const d1 = step(core.toggleDone(t, FRIEND2.userId, decoys));
    assert.equal(d1.items.find((i) => i.id === decoys).done, true);
    assert.equal(d1.items.find((i) => i.id === decoys).claimedBy, FRIEND.userId);
    assert.equal(step(core.toggleDone(d1, FRIEND.userId, decoys)).items.find((i) => i.id === decoys).done, false);
    assert.equal(core.toggleDone(t, STRANGER, decoys).ok, false);
  });
  await check("remove item: adder or organizer only", () => {
    assert.equal(core.removeItem(trip, FRIEND2.userId, friendsItem).ok, false);
    assert.equal(step(core.removeItem(trip, FRIEND.userId, friendsItem)).items.some((i) => i.id === friendsItem), false);
    assert.equal(step(core.removeItem(trip, OWNER.userId, friendsItem)).items.some((i) => i.id === friendsItem), false);
  });
  await check("leaving the trip puts your claims back on the list", () => {
    const t = step(core.claimItem(trip, FRIEND.userId, decoys));
    assert.equal(step(core.leaveTrip(t, FRIEND.userId)).items.find((i) => i.id === decoys).claimedBy, null);
  });
  await check("checklistSummary counts", () => {
    const t = step(core.toggleDone(step(core.claimItem(trip, FRIEND.userId, decoys)), FRIEND.userId, decoys));
    assert.deepEqual(core.checklistSummary(t), { total: 7, claimed: 1, done: 1, open: 6 });
  });

  console.log("RSVP");
  await check("invited friends start pending", () => {
    assert.equal(core.findMember(trip, FRIEND.userId).rsvp, "pending");
    assert.deepEqual(core.rsvpCounts(trip), { going: 1, maybe: 0, no: 0, pending: 2 });
  });
  await check("pending → going → maybe → no → going; only your own row changes", () => {
    let t = trip;
    for (const v of ["going", "maybe", "no", "going"]) {
      t = step(core.rsvp(t, FRIEND.userId, v));
      assert.equal(core.findMember(t, FRIEND.userId).rsvp, v);
      assert.equal(core.findMember(t, FRIEND2.userId).rsvp, "pending");
    }
  });
  await check("can't RSVP back to pending, or to nonsense", () => {
    const t = step(core.rsvp(trip, FRIEND.userId, "going"));
    assert.equal(core.rsvp(t, FRIEND.userId, "pending").ok, false);
    assert.equal(core.rsvp(t, FRIEND.userId, "yes").ok, false);
  });
  await check("organizer can change their own RSVP too", () => {
    assert.equal(core.findMember(step(core.rsvp(trip, OWNER.userId, "maybe")), OWNER.userId).rsvp, "maybe");
  });

  console.log("Invites");
  await check("trip codes: format, parse from link / path / typed", () => {
    for (let i = 0; i < 50; i++) assert.match(core.makeTripCode(), core.TRIP_CODE_RE);
    assert.equal(core.parseTripInput("norcalhunt://trip/abcd-efgh"), "ABCD-EFGH");
    assert.equal(core.parseTripInput("localhunts://trip/abcd-efgh"), "ABCD-EFGH");
    assert.equal(core.parseTripInput("https://x.y/trip/ABCDEFGH?x=1"), "ABCD-EFGH");
    assert.equal(core.parseTripInput(" abcd efgh "), "ABCD-EFGH");
    assert.equal(core.parseTripInput("ABC-DEF"), null, "group code isn't a trip code");
    assert.equal(core.parseTripInput("ABCDE-FGHJK"), null, "group invite isn't a trip code");
    assert.equal(core.parseTripInput("ABCD-EFG0"), null, "0 isn't in the alphabet");
  });
  const JOINER = { userId: "joiner-1", name: "Sam" };
  await check("acceptTripInvite adds the person once, as a member", () => {
    const r1 = core.acceptTripInvite(trip, "norcalhunt://trip/ABCD-EFGH", JOINER, "pending", 2000);
    assert.ok(r1.ok);
    assert.equal(r1.alreadyMember, false);
    const m = core.findMember(r1.trip, JOINER.userId);
    assert.equal(m.role, "member");
    assert.equal(m.via, "link");
    assert.equal(r1.trip.members.length, 4);
    const r2 = core.acceptTripInvite(r1.trip, "ABCD-EFGH", JOINER, "going");
    assert.ok(r2.ok);
    assert.equal(r2.alreadyMember, true);
    assert.equal(r2.trip, r1.trip, "second accept changes nothing");
    assert.equal(r2.trip.members.filter((x) => x.userId === JOINER.userId).length, 1);
    assert.equal(core.viewTripAs(r1.trip, { userId: JOINER.userId }).access, "member");
  });
  await check("acceptTripInvite: join with an RSVP; wrong code / no user refused", () => {
    const r = core.acceptTripInvite(trip, "ABCD-EFGH", JOINER, "going");
    assert.equal(core.findMember(r.trip, JOINER.userId).rsvp, "going");
    assert.equal(core.acceptTripInvite(trip, "ZZZZ-ZZZZ", JOINER).ok, false);
    assert.equal(core.acceptTripInvite(trip, "ABCD-EFGH", { userId: "", name: "x" }).ok, false);
    assert.equal(core.acceptTripInvite(trip, "ABCD-EFGH", OWNER).alreadyMember, true);
  });
  await check("inviteFriends: organizer only; skips people already on the trip", () => {
    assert.equal(core.inviteFriends(trip, FRIEND.userId, [JOINER]).ok, false);
    const r = core.inviteFriends(trip, OWNER.userId, [FRIEND, JOINER, JOINER]);
    assert.equal(r.added, 1);
    assert.equal(r.trip.members.length, 4);
    assert.equal(core.findMember(r.trip, JOINER.userId).via, "friend");
  });
  await check("inviteGroup: whole roster minus me; account-less roster entries become roster:<id>", () => {
    const group = {
      id: "g1",
      meId: "r-me",
      members: [
        { id: "r-me", name: "Chris" },
        { id: "r-2", name: "Luis", userId: FRIEND.userId },
        { id: "r-3", name: "Old Pete" },
      ],
    };
    const r = core.inviteGroup(trip, OWNER.userId, group);
    assert.equal(r.added, 1, "Luis is already on it; Pete is new");
    assert.ok(core.findMember(r.trip, "roster:r-3"));
    assert.equal(core.findMember(r.trip, "roster:r-3").via, "group");
    assert.equal(core.inviteGroup(trip, FRIEND.userId, group).ok, false);
  });

  console.log("Pins, updates, edits, lists");
  await check("pins: valid coords only; ordered; adder / organizer remove", () => {
    assert.equal(core.addPin(trip, FRIEND.userId, { label: "x", lat: 200, lng: 0 }).ok, false);
    const t = step(core.addPin(trip, FRIEND2.userId, { label: "", lat: 39.5, lng: -122, kind: "waypoint" }));
    const ps = core.sortedPins(t);
    assert.deepEqual(ps.map((p) => p.order), [1, 2]);
    assert.equal(ps[1].label, "Waypoint 2");
    assert.equal(core.removePin(t, FRIEND.userId, ps[1].id).ok, false);
    assert.equal(step(core.removePin(t, OWNER.userId, ps[1].id)).pins.length, 1);
  });
  await check("editTrip: organizer only; validates", () => {
    assert.equal(core.editTrip(trip, FRIEND.userId, { name: "Mine now" }).ok, false);
    const t = step(core.editTrip(trip, OWNER.userId, { name: "Opener v2", meetPoint: { label: "Pump house" } }));
    assert.equal(t.name, "Opener v2");
    assert.equal(t.meetPoint.lat, undefined);
    assert.equal(core.editTrip(trip, OWNER.userId, { endAt: "2026-01-01T00:00:00Z" }).ok, false);
  });
  await check("reassignUser swaps the local id everywhere", () => {
    const local = step(core.createTrip({ type: "camp", name: "Lassen", startAt: START }, { userId: core.LOCAL_ME, name: "Me" }));
    const claimed = step(core.claimItem(step(core.addUpdate(local, core.LOCAL_ME, "hi")), core.LOCAL_ME, local.items[0].id));
    const t = core.reassignUser(claimed, core.LOCAL_ME, UID);
    assert.ok(!JSON.stringify(t).includes(`"${core.LOCAL_ME}"`));
    assert.equal(t.ownerId, UID);
    assert.equal(t.items[0].claimedBy, UID);
  });
  await check("splitTrips: upcoming soonest first (today counts), past newest first", () => {
    const now = new Date("2026-12-10T12:00:00").getTime();
    const mk = (name, startAt, endAt) => ({ ...trip, id: name, name, startAt, ...(endAt ? { endAt } : {}) });
    const { upcoming, past } = core.splitTrips(
      [mk("later", "2026-12-20T06:00:00"), mk("today", "2026-12-10T05:00:00"), mk("old", "2026-11-01T06:00:00"), mk("older", "2026-10-01T06:00:00"), mk("multi", "2026-12-08T06:00:00", "2026-12-11T06:00:00")],
      now,
    );
    assert.deepEqual(upcoming.map((t) => t.name), ["multi", "today", "later"]);
    assert.deepEqual(past.map((t) => t.name), ["old", "older"]);
  });
  await check("migrateTrip: junk dropped, gaps filled", () => {
    assert.equal(core.migrateTrip(null), null);
    assert.equal(core.migrateTrip({ id: "x" }), null);
    const t = core.migrateTrip({ id: "x", ownerId: "o", name: "n", startAt: START, pins: [{ id: "p", lat: 999, lng: 0 }] });
    assert.deepEqual([t.members, t.items, t.updates, t.pins], [[], [], [], []]);
    assert.match(t.code, core.TRIP_CODE_RE);
  });

  // ── 2. store ───────────────────────────────────────────────────────────

  console.log("Trips store — Supabase unconfigured (offline only)");
  reloadLib();
  let trips = lib("trips.ts");
  let storage = lib("storage.ts");
  await check("planTrip works fully local; saved under a versioned key", async () => {
    const r = await trips.planTrip({ type: "fish", name: "Shad on the Feather", startAt: START, meetPoint: { label: "Boat ramp", lat: 39.5, lng: -121.6 } });
    assert.ok(r.ok, r.error);
    assert.equal(storage.KEYS.trips, "nch.trips.v1");
    const blob = JSON.parse(mem.get(storage.KEYS.trips));
    assert.equal(blob.v, 1);
    assert.equal(blob.trips.length, 1);
    assert.equal(blob.trips[0].ownerId, trips.LOCAL_ME);
    assert.ok(blob.queue.length >= 2, "server ops queued for later");
  });
  await check("checklist / rsvp / pins / updates work offline", async () => {
    const id = trips.getTripsState().trips[0].id;
    const item = trips.getTrip(id).items[0].id;
    assert.ok((await trips.claimTripItem(id, item)).ok);
    assert.ok((await trips.toggleTripItem(id, item)).ok);
    assert.ok((await trips.addTripItem(id, "Ice")).ok);
    assert.ok((await trips.rsvpTrip(id, "maybe")).ok);
    assert.ok((await trips.postTripUpdate(id, "Leaving at 5")).ok);
    assert.ok((await trips.addTripPin(id, { label: "Riffle", lat: 39.51, lng: -121.61 })).ok);
    const t = trips.getTrip(id);
    assert.equal(t.items[0].claimedBy, trips.LOCAL_ME);
    assert.equal(t.items[0].done, true);
    assert.equal(t.pins.length, 1);
    assert.equal(trips.viewTrip(id).access, "member");
    assert.equal((await trips.claimTripItem("nope", item)).ok, false);
  });
  await check("sync / preview / join say 'local' and never touch supabase-js", async () => {
    assert.equal((await trips.syncTrips()).reason, "off");
    assert.equal((await trips.joinTripByCode("ZZZZ-ZZZZ")).reason, "local");
    assert.equal((await trips.previewTripCode("ZZZZ-ZZZZ")).reason, "local");
    // A trip already on this phone previews from the local copy.
    const code = trips.getTripsState().trips[0].code;
    const p = await trips.previewTripCode(code);
    assert.ok(p.ok);
    assert.deepEqual(Object.keys(p.data).sort(), ["code", "memberCount", "name", "startAt", "type"]);
    assert.equal(trips.getTripsState().server, "off");
    assert.equal(createClientCalls, 0);
  });
  await check("a corrupt / old blob loads as empty instead of crashing", async () => {
    const saved = mem.get(storage.KEYS.trips);
    mem.set(storage.KEYS.trips, "{not json");
    trips.__resetTripsForTests();
    await trips.bootTrips();
    assert.deepEqual(trips.getTripsState().trips, []);
    mem.set(storage.KEYS.trips, JSON.stringify({ v: 0, stuff: 1 }));
    trips.__resetTripsForTests();
    await trips.bootTrips();
    assert.deepEqual(trips.getTripsState().trips, []);
    mem.set(storage.KEYS.trips, saved);
  });

  console.log("Trips store — configured + signed in, trips tables NOT on the server");
  Object.assign(extra, { supabaseUrl: "https://example.invalid", supabaseKey: "sb_publishable_test" });
  clientFactory = () => missingTablesClient();
  reloadLib();
  trips = lib("trips.ts");
  await check("boot adopts the account: local 'me' becomes the user id in trips and the queue", async () => {
    await trips.bootTrips();
    const s = trips.getTripsState();
    assert.equal(s.me, UID);
    assert.equal(s.trips[0].ownerId, UID);
    const blob = mem.get(storage.KEYS.trips);
    assert.ok(!blob.includes(`"${trips.LOCAL_ME}"`), "LOCAL_ME left in the stored blob");
  });
  await check("first sync hits the missing table once, remembers it, keeps the queue, doesn't throw", async () => {
    const queued = JSON.parse(mem.get(storage.KEYS.trips)).queue.length;
    netCalls = 0;
    const r = await trips.syncTrips();
    assert.equal(r.ok, false);
    assert.equal(r.reason, "missing_tables");
    assert.equal(netCalls, 1);
    assert.equal(trips.getTripsState().server, "missing_tables");
    assert.equal(JSON.parse(mem.get(storage.KEYS.trips)).queue.length, queued, "queue kept for when the tables exist");
  });
  await check("after that: sync, join and preview make zero network calls", async () => {
    netCalls = 0;
    assert.equal((await trips.syncTrips()).reason, "missing_tables");
    assert.equal((await trips.joinTripByCode("ZZZZ-ZZZZ")).reason, "local");
    assert.equal((await trips.previewTripCode("ZZZZ-ZZZZ")).reason, "local");
    assert.equal(netCalls, 0);
  });
  await check("local edits keep working with the server missing", async () => {
    const id = trips.getTripsState().trips[0].id;
    assert.ok((await trips.postTripUpdate(id, "Still on")).ok);
    assert.ok((await trips.rsvpTrip(id, "going")).ok);
    assert.equal(netCalls, 0);
  });
  await check("a missing RPC (PGRST202 / 404) is detected the same way", async () => {
    trips.__resetTripsForTests();
    await trips.bootTrips();
    netCalls = 0;
    const r = await trips.joinTripByCode("ZZZZ-ZZZZ");
    assert.equal(r.reason, "local");
    assert.equal(netCalls, 1);
    assert.equal(trips.getTripsState().server, "missing_tables");
  });
  await check("isMissingTableError: 42P01, PGRST205, PGRST202, 404 — not RLS or network errors", () => {
    assert.ok(trips.isMissingTableError({ code: "42P01", message: 'relation "public.nch_trips" does not exist' }));
    assert.ok(trips.isMissingTableError({ code: "PGRST205", message: "x" }));
    assert.ok(trips.isMissingTableError({ code: "PGRST202", message: "x" }));
    assert.ok(trips.isMissingTableError({ message: "x" }, 404));
    assert.ok(trips.isMissingTableError(null, 404));
    assert.ok(!trips.isMissingTableError({ code: "42501", message: "permission denied" }, 403));
    assert.ok(!trips.isMissingTableError({ message: "Failed to fetch" }));
    assert.ok(!trips.isMissingTableError(null, 200));
  });

  // ── 3. migration ───────────────────────────────────────────────────────

  console.log("Migration 20261209_trips.sql (static)");
  const sql = fs.readFileSync(path.join(root, "supabase/migrations/20261209_trips.sql"), "utf8");
  const code = sql.replace(/--[^\n]*/g, "");
  const created = [...code.matchAll(/create table (?:if not exists )?(public\.[a-z_]+)/gi)].map((m) => m[1]);
  await check("creates all six trips tables", () => {
    for (const t of ["nch_trips", "nch_trip_members", "nch_trip_items", "nch_trip_updates", "nch_trip_pins", "nch_trip_invites"]) assert.ok(created.includes(`public.${t}`), `missing ${t}`);
  });
  await check("every created table has enable row level security", () => {
    assert.ok(created.length >= 6);
    for (const t of created) assert.ok(new RegExp(`alter table ${t.replace(".", "\\.")} enable row level security`, "i").test(code), `no RLS on ${t}`);
  });
  await check("every created table has a SELECT policy gated on trip membership", () => {
    for (const t of created) {
      const re = new RegExp(`on ${t.replace(".", "\\.")} for select to authenticated\\s+using \\(([^;]*)\\);`, "i");
      const m = code.match(re);
      assert.ok(m, `no select policy on ${t}`);
      assert.match(m[1], /is_trip_member\(/, `${t} select isn't members-only`);
    }
  });
  await check("nothing granted to anon; every security definer function sets search_path", () => {
    assert.ok(!/grant [^;]* to anon/i.test(code));
    const defs = [...code.matchAll(/create or replace function ([^\s(]+)\([^)]*\)\s*returns[^$]*?\$\$/gi)];
    assert.ok(defs.length >= 5);
    for (const d of defs) if (/security definer/i.test(d[0])) assert.match(d[0], /set search_path = ''/, `${d[1]} has no search_path`);
    for (const f of ["is_trip_member", "accept_trip_invite", "peek_trip_invite"]) assert.ok(defs.some((d) => d[1] === `public.${f}`), `missing ${f}`);
  });
  await check("peek_trip_invite returns only name / type / start / member count", () => {
    const body = code.match(/function public\.peek_trip_invite[\s\S]*?\$\$([\s\S]*?)\$\$/)[1];
    const keys = [...body.matchAll(/'([a-z_]+)',/g)].map((m) => m[1]).sort();
    assert.deepEqual(keys, ["member_count", "name", "start_at", "trip_type"]);
    for (const banned of ["meet_", "notes", "nch_trip_pins", "nch_trip_items", "nch_trip_updates", "display_name"]) assert.ok(!body.includes(banned), `peek touches ${banned}`);
  });
  await check("accept_trip_invite inserts only the caller, once", () => {
    const body = code.match(/function public\.accept_trip_invite[\s\S]*?\$\$([\s\S]*?)\$\$/)[1];
    assert.match(body, /uid\s+uuid := \(select auth\.uid\(\)\)/);
    assert.match(body, /values \(inv\.trip_id, uid, 'member'/);
    assert.match(body, /on conflict \(trip_id, user_id\) do nothing/);
  });
  await check("claim rules enforced server-side by a trigger", () => {
    assert.match(code, /create trigger nch_trip_items_guard before update on public\.nch_trip_items/);
    assert.match(code, /someone is already bringing that/);
  });
  await check("RUN 2's hunt_logs.activity section is still there; begin / commit balanced", () => {
    assert.match(code, /alter table public\.hunt_logs\s+add column if not exists activity/);
    assert.equal((code.match(/^begin;/gm) || []).length, (code.match(/^commit;/gm) || []).length);
  });
  await check("app ↔ migration: every table / RPC lib/trips.ts calls exists in the SQL", () => {
    const src = fs.readFileSync(path.join(libDir, "trips.ts"), "utf8");
    const tables = new Set([...src.matchAll(/"(nch_trip[a-z_]*)"/g)].map((m) => m[1]));
    for (const t of tables) assert.ok(created.includes(`public.${t}`), `lib/trips.ts uses ${t}, not in the migration`);
    for (const f of [...src.matchAll(/rpc\("([a-z_]+)"/g)].map((m) => m[1])) assert.ok(code.includes(`function public.${f}(`), `rpc ${f} not in the migration`);
  });

  console.log("Trip screens + deep link (static)");
  const appDir = path.join(root, "app");
  const readApp = (f) => fs.readFileSync(path.join(appDir, f), "utf8");
  await check("norcalhunt://trip/<code> has a route (app/trip/[code].tsx) registered in the root stack", () => {
    assert.ok(fs.existsSync(path.join(appDir, "trip", "[code].tsx")));
    assert.match(readApp("_layout.tsx"), /name="trip\/\[code\]"/);
    for (const r of ["trips/index", "trips/new", "trips/[id]"]) assert.ok(readApp("_layout.tsx").includes(`name="${r}"`), `${r} not in the stack`);
    const json = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
    // norcalhunt stays first (existing links + TRIP_LINK_PREFIX); localhunts is an extra alias.
    const schemes = [].concat(json.expo.scheme);
    assert.equal(schemes[0], "norcalhunt");
    assert.ok(schemes.includes("localhunts"), "localhunts alias scheme missing");
    assert.equal(json.expo.slug, "norcalhunt");
    assert.equal(json.expo.ios.bundleIdentifier, "com.norcalhunts.app");
    assert.equal(json.expo.android.package, "com.norcalhunts.app");
  });
  await check("invite preview screen only reads the preview — no meet point, pins, notes, checklist or names", () => {
    const src = readApp("trip/[code].tsx");
    assert.match(src, /previewTripCode\(/);
    assert.match(src, /joinTripByCode\(/);
    for (const banned of ["meetPoint", ".pins", ".notes", ".items", ".updates", ".members", "getTrip("]) assert.ok(!src.includes(banned), `preview screen touches ${banned}`);
  });
  await check("trip detail renders only what viewTripAs() grants a member", () => {
    const src = readApp("trips/[id].tsx");
    assert.match(src, /viewTripAs\(trip, \{ userId: me \}\)/);
    assert.match(src, /view\.access !== "member"/);
  });
  await check("share text carries the link, never the meet point or notes", () => {
    const t = core.createTrip({ type: "hunt", name: "Opener", startAt: "2026-12-12T13:00:00Z", meetPoint: { label: "Gate 4 lot", lat: 39.4, lng: -122.1 }, notes: "secret hole" }, { userId: "u1", name: "Al" }).trip;
    const txt = core.tripShareText(t);
    assert.ok(txt.includes(core.tripLink(t.code)));
    for (const banned of ["Gate 4", "39.4", "-122.1", "secret"]) assert.ok(!txt.includes(banned), `share text leaks ${banned}`);
  });

  console.log(failures ? `\n${failures} check(s) failed` : "\nall checks passed");
  process.exit(failures ? 1 : 0);
})();
