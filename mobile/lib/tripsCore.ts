// Trips (Build 8) — the pure rules. No React Native, no AsyncStorage, no
// Supabase: everything here is plain data in, plain data out, so it runs under
// node in scripts/check-trips.cjs. lib/trips.ts wraps it with the on-device
// store and the (optional) Supabase sync.
//
// PRIVACY: a trip's meet-point coordinates, pins / waypoints, notes, updates,
// gear checklist and member list are for trip MEMBERS only. Someone holding an
// invite link who hasn't joined sees viewTripAs()'s preview — name, type,
// start date and a head count — and nothing else. Everyone else sees nothing.
// The server mirrors this: RLS on every nch_trip_* table goes through
// is_trip_member(), and peek_trip_invite() returns the same four fields.
//
// Every mutation returns a TripResult and never mutates its input.

// ── types ────────────────────────────────────────────────────────────────

export type TripType = "hunt" | "fish" | "camp" | "mixed";
export type TripRole = "owner" | "member";
export type Rsvp = "going" | "maybe" | "no" | "pending";
export type PinKind = "meet" | "pin" | "waypoint";
/** How someone ended up on the trip. */
export type JoinedVia = "created" | "friend" | "group" | "link";

export type MeetPoint = { label: string; lat?: number; lng?: number };

export type TripMember = {
  /** Supabase auth user id, LOCAL_ME before sign-in, or "roster:<id>" for a group roster entry with no account. */
  userId: string;
  handle?: string;
  name: string;
  role: TripRole;
  rsvp: Rsvp;
  via: JoinedVia;
  joinedAt: number;
};

export type TripItem = {
  id: string;
  label: string;
  addedBy: string;
  /** One claimer at a time. null / undefined = nobody's bringing it yet. */
  claimedBy?: string | null;
  done: boolean;
  createdAt: number;
};

export type TripUpdate = { id: string; author: string; text: string; at: number };

export type TripPin = { id: string; label: string; lat: number; lng: number; kind: PinKind; addedBy: string; order: number };

export type Trip = {
  id: string;
  /** Invite code, XXXX-XXXX. Shared as norcalhunt://trip/<code>. */
  code: string;
  type: TripType;
  name: string;
  /** ISO timestamp. */
  startAt: string;
  endAt?: string;
  meetPoint: MeetPoint;
  notes: string;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
  members: TripMember[];
  items: TripItem[];
  updates: TripUpdate[];
  pins: TripPin[];
};

export type TripResult = { ok: true; trip: Trip } | { ok: false; error: string };

/** Who is looking. userId null = signed out / unknown. code = the invite code they arrived with, if any. */
export type TripViewer = { userId: string | null; code?: string | null };

export type TripPreview = { code: string; name: string; type: TripType; startAt: string; memberCount: number };

export type TripView =
  | { access: "member"; trip: Trip; me: TripMember; isOwner: boolean }
  | { access: "preview"; preview: TripPreview };

/** Person to invite: a friend (server user id + handle) or a group roster entry. */
export type Invitee = { userId: string; name: string; handle?: string };

// ── constants ────────────────────────────────────────────────────────────

/** Stand-in user id on a phone that isn't signed in. Swapped for the real id by reassignUser(). */
export const LOCAL_ME = "me";

export const TRIP_TYPES: TripType[] = ["hunt", "fish", "camp", "mixed"];
export const TRIP_TYPE_LABEL: Record<TripType, string> = { hunt: "Hunt", fish: "Fish", camp: "Camp", mixed: "Mixed" };
export const RSVP_LABEL: Record<Rsvp, string> = { going: "Going", maybe: "Maybe", no: "Can't make it", pending: "Invited" };
export const PIN_KINDS: PinKind[] = ["meet", "pin", "waypoint"];

export const NAME_MAX = 60;
export const NOTES_MAX = 2000;
export const ITEM_MAX = 60;
export const UPDATE_MAX = 500;
export const PIN_LABEL_MAX = 60;
export const MEET_LABEL_MAX = 120;
export const MAX_ITEMS = 100;
export const MAX_PINS = 50;
export const MAX_MEMBERS = 50;

const SEEDS: Record<Exclude<TripType, "mixed">, string[]> = {
  hunt: ["Decoys", "Waders", "Calls", "Shells", "Blind bag", "Dog gear"],
  fish: ["Rods", "Tackle", "Bait", "Cooler", "Fishing license", "Net"],
  camp: ["Tent", "Sleeping bags", "Stove", "Fuel", "Water", "Lantern", "First aid"],
};
// Mixed: the few things each kind of trip can't do without, once each.
const MIXED_SEED = ["Waders", "Shells", "Calls", "Rods", "Tackle", "Fishing license", "Cooler", "Tent", "Sleeping bags", "Stove", "Water", "First aid"];

// ── ids, codes, links ────────────────────────────────────────────────────

type Rand = () => number;

/** RFC 4122 v4 uuid, so ids line up with the server's uuid columns. */
export function uuid(rand: Rand = Math.random): string {
  const h = "0123456789abcdef";
  let s = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) s += "-";
    else if (i === 14) s += "4";
    else if (i === 19) s += h[(Math.floor(rand() * 16) & 0x3) | 0x8];
    else s += h[Math.floor(rand() * 16)];
  }
  return s;
}

export const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

// Same no-0/O/1/I alphabet as group and invite codes. 8 characters keeps trip
// codes visibly different from group codes (XXX-XXX) and group invites
// (XXXXX-XXXXX), so a bare typed code is never ambiguous.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const TRIP_CODE_RE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
export const TRIP_LINK_PREFIX = "norcalhunt://trip/";

export function makeTripCode(rand: Rand = Math.random): string {
  let s = "";
  for (let i = 0; i < 8; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

export function cleanTripCode(s: string): string {
  const raw = s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw;
}

/** norcalhunt://trip/CODE, ".../trip/CODE", or a bare typed code → CODE, or null. */
export function parseTripInput(s: string): string | null {
  const m = s.trim().match(/trip\/([A-Za-z0-9-]+)/i);
  const raw = (m ? m[1] : s).toUpperCase().replace(/[^A-Z0-9]/g, "");
  // Exactly 8: a 10-char group invite must not get trimmed into a "valid" trip code.
  if (raw.length !== 8) return null;
  const code = cleanTripCode(raw);
  return TRIP_CODE_RE.test(code) ? code : null;
}

export const tripLink = (code: string) => `${TRIP_LINK_PREFIX}${code}`;

/** Text for the share sheet. Deliberately no meet point or notes: the link can travel. */
export function tripShareText(trip: Pick<Trip, "name" | "type" | "startAt" | "code">): string {
  const when = formatTripDate(trip.startAt);
  return `Join "${trip.name}" (${TRIP_TYPE_LABEL[trip.type].toLowerCase()}${when ? `, ${when}` : ""}) on Local Hunts: ${tripLink(trip.code)}\nLink not opening? Local Hunts → Friends → Trips → Have a trip code, and type ${trip.code}.`;
}

export function formatTripDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${days[d.getDay()]} ${months[d.getMonth()]} ${d.getDate()}`;
}

// ── small helpers ────────────────────────────────────────────────────────

const fail = (error: string): TripResult => ({ ok: false, error });
const done = (trip: Trip, now = Date.now()): TripResult => ({ ok: true, trip: { ...trip, updatedAt: now } });
const clean = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max);
const validLat = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= -90 && n <= 90;
const validLng = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= -180 && n <= 180;
const validDate = (s: unknown): s is string => typeof s === "string" && !Number.isNaN(new Date(s).getTime());

export const isTripType = (v: unknown): v is TripType => typeof v === "string" && (TRIP_TYPES as string[]).includes(v);
export const findMember = (trip: Trip, userId: string | null | undefined) => (userId ? trip.members.find((m) => m.userId === userId) : undefined);
export const isMember = (trip: Trip, userId: string | null | undefined) => !!findMember(trip, userId);
export const isOwner = (trip: Trip, userId: string | null | undefined) => !!userId && trip.ownerId === userId;
export const memberName = (trip: Trip, userId: string | null | undefined) => {
  const m = findMember(trip, userId);
  return m ? m.name || (m.handle ? `@${m.handle}` : "Member") : "Former member";
};

const NOT_MEMBER = "Only people on this trip can do that.";
const OWNER_ONLY = "Only the trip's organizer can do that.";

function cleanMeet(m: MeetPoint | undefined): MeetPoint | string {
  const label = clean(m?.label ?? "", MEET_LABEL_MAX);
  const hasLat = m?.lat !== undefined && m?.lat !== null;
  const hasLng = m?.lng !== undefined && m?.lng !== null;
  if (hasLat !== hasLng) return "A dropped pin needs both latitude and longitude.";
  if (!hasLat) return { label };
  if (!validLat(m!.lat) || !validLng(m!.lng)) return "That meet-point pin isn't a real location.";
  return { label, lat: m!.lat, lng: m!.lng };
}

// ── create / edit ────────────────────────────────────────────────────────

export function seedLabels(type: TripType): string[] {
  return type === "mixed" ? [...MIXED_SEED] : [...SEEDS[type]];
}

/** Starter "who's bringing what" list for the trip type. Nobody has claimed anything yet. */
export function seedChecklist(type: TripType, addedBy: string = LOCAL_ME, now = Date.now()): TripItem[] {
  return seedLabels(type).map((label, i) => ({ id: uuid(), label, addedBy, claimedBy: null, done: false, createdAt: now + i }));
}

export type NewTrip = {
  type: TripType;
  name: string;
  startAt: string;
  endAt?: string;
  meetPoint?: MeetPoint;
  notes?: string;
  /** Start from the suggested gear list for the type. Default true. */
  seed?: boolean;
};

export type Person = { userId: string; name: string; handle?: string };

export function createTrip(input: NewTrip, owner: Person, now = Date.now(), code = makeTripCode()): TripResult {
  if (!isTripType(input.type)) return fail("Pick Hunt, Fish, Camp or Mixed.");
  const name = clean(input.name, NAME_MAX);
  if (!name) return fail("Give the trip a name.");
  if (!validDate(input.startAt)) return fail("Pick a start date.");
  if (input.endAt !== undefined && input.endAt !== "") {
    if (!validDate(input.endAt)) return fail("That end date isn't valid.");
    if (new Date(input.endAt).getTime() < new Date(input.startAt).getTime()) return fail("The trip can't end before it starts.");
  }
  const meet = cleanMeet(input.meetPoint);
  if (typeof meet === "string") return fail(meet);
  if (!TRIP_CODE_RE.test(code)) return fail("Bad trip code.");
  const trip: Trip = {
    id: uuid(),
    code,
    type: input.type,
    name,
    startAt: new Date(input.startAt).toISOString(),
    ...(input.endAt ? { endAt: new Date(input.endAt).toISOString() } : null),
    meetPoint: meet,
    notes: (input.notes ?? "").trim().slice(0, NOTES_MAX),
    ownerId: owner.userId,
    createdAt: now,
    updatedAt: now,
    members: [{ userId: owner.userId, name: clean(owner.name, 40) || "Me", ...(owner.handle ? { handle: owner.handle } : null), role: "owner", rsvp: "going", via: "created", joinedAt: now }],
    items: input.seed === false ? [] : seedChecklist(input.type, owner.userId, now),
    updates: [],
    pins: [],
  };
  return { ok: true, trip };
}

export type TripEdit = Partial<Pick<Trip, "type" | "name" | "startAt" | "endAt" | "meetPoint" | "notes">>;

/** Organizer edits the trip's basics. */
export function editTrip(trip: Trip, by: string, edit: TripEdit, now = Date.now()): TripResult {
  if (!isOwner(trip, by)) return fail(OWNER_ONLY);
  const next: Trip = { ...trip };
  if (edit.type !== undefined) {
    if (!isTripType(edit.type)) return fail("Pick Hunt, Fish, Camp or Mixed.");
    next.type = edit.type;
  }
  if (edit.name !== undefined) {
    const name = clean(edit.name, NAME_MAX);
    if (!name) return fail("Give the trip a name.");
    next.name = name;
  }
  if (edit.startAt !== undefined) {
    if (!validDate(edit.startAt)) return fail("Pick a start date.");
    next.startAt = new Date(edit.startAt).toISOString();
  }
  if (edit.endAt !== undefined) {
    if (!edit.endAt) delete next.endAt;
    else if (!validDate(edit.endAt)) return fail("That end date isn't valid.");
    else next.endAt = new Date(edit.endAt).toISOString();
  }
  if (next.endAt && new Date(next.endAt).getTime() < new Date(next.startAt).getTime()) return fail("The trip can't end before it starts.");
  if (edit.meetPoint !== undefined) {
    const meet = cleanMeet(edit.meetPoint);
    if (typeof meet === "string") return fail(meet);
    next.meetPoint = meet;
  }
  if (edit.notes !== undefined) next.notes = edit.notes.trim().slice(0, NOTES_MAX);
  return done(next, now);
}

// ── checklist ────────────────────────────────────────────────────────────

export function addItem(trip: Trip, by: string, label: string, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  const l = clean(label, ITEM_MAX);
  if (!l) return fail("Type what needs bringing.");
  if (trip.items.some((i) => i.label.toLowerCase() === l.toLowerCase())) return fail(`"${l}" is already on the list.`);
  if (trip.items.length >= MAX_ITEMS) return fail(`The list is full (${MAX_ITEMS} items).`);
  const item: TripItem = { id: uuid(), label: l, addedBy: by, claimedBy: null, done: false, createdAt: now };
  return done({ ...trip, items: [...trip.items, item] }, now);
}

/** Adder or organizer takes an item off the list. */
export function removeItem(trip: Trip, by: string, itemId: string, now = Date.now()): TripResult {
  const item = trip.items.find((i) => i.id === itemId);
  if (!item) return fail("That item's gone.");
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  if (item.addedBy !== by && !isOwner(trip, by)) return fail("Only whoever added it or the organizer can remove it.");
  return done({ ...trip, items: trip.items.filter((i) => i.id !== itemId) }, now);
}

const withItem = (trip: Trip, itemId: string, patch: Partial<TripItem>) => ({
  ...trip,
  items: trip.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)),
});

/** "I'm bringing it." One claimer at a time — you can't take someone else's claim. */
export function claimItem(trip: Trip, by: string, itemId: string, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  const item = trip.items.find((i) => i.id === itemId);
  if (!item) return fail("That item's gone.");
  if (item.claimedBy === by) return { ok: true, trip };
  if (item.claimedBy) return fail(`${memberName(trip, item.claimedBy)} is already bringing that.`);
  return done(withItem(trip, itemId, { claimedBy: by }), now);
}

/** Drop a claim. Only the claimer, or the organizer, can. */
export function unclaimItem(trip: Trip, by: string, itemId: string, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  const item = trip.items.find((i) => i.id === itemId);
  if (!item) return fail("That item's gone.");
  if (!item.claimedBy) return { ok: true, trip };
  if (item.claimedBy !== by && !isOwner(trip, by)) return fail(`Only ${memberName(trip, item.claimedBy)} or the organizer can change that.`);
  return done(withItem(trip, itemId, { claimedBy: null }), now);
}

/** Check an item off (packed / handled), or un-check it. Any member. */
export function toggleDone(trip: Trip, by: string, itemId: string, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  const item = trip.items.find((i) => i.id === itemId);
  if (!item) return fail("That item's gone.");
  return done(withItem(trip, itemId, { done: !item.done }), now);
}

/** Who's bringing what, for the summary line. */
export function checklistSummary(trip: Trip): { total: number; claimed: number; done: number; open: number } {
  const total = trip.items.length;
  const claimed = trip.items.filter((i) => !!i.claimedBy).length;
  const d = trip.items.filter((i) => i.done).length;
  return { total, claimed, done: d, open: trip.items.filter((i) => !i.claimedBy && !i.done).length };
}

// ── RSVP ─────────────────────────────────────────────────────────────────

/**
 * Going / Maybe / Can't make it. Anyone on the trip, for themselves only.
 * "pending" is where an invite starts; you can't RSVP back to it.
 */
export function rsvp(trip: Trip, by: string, value: Rsvp, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  if (value !== "going" && value !== "maybe" && value !== "no") return fail("Pick Going, Maybe or Can't make it.");
  const me = findMember(trip, by)!;
  if (me.rsvp === value) return { ok: true, trip };
  return done({ ...trip, members: trip.members.map((m) => (m.userId === by ? { ...m, rsvp: value } : m)) }, now);
}

export function rsvpCounts(trip: Trip): Record<Rsvp, number> {
  const c: Record<Rsvp, number> = { going: 0, maybe: 0, no: 0, pending: 0 };
  for (const m of trip.members) c[m.rsvp]++;
  return c;
}

// ── updates feed ─────────────────────────────────────────────────────────

export function addUpdate(trip: Trip, by: string, text: string, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  const t = text.trim().slice(0, UPDATE_MAX);
  if (!t) return fail("Write something first.");
  return done({ ...trip, updates: [...trip.updates, { id: uuid(), author: by, text: t, at: now }] }, now);
}

export function removeUpdate(trip: Trip, by: string, updateId: string, now = Date.now()): TripResult {
  const u = trip.updates.find((x) => x.id === updateId);
  if (!u) return fail("That update's gone.");
  if (!isMember(trip, by) || (u.author !== by && !isOwner(trip, by))) return fail("Only whoever posted it or the organizer can remove it.");
  return done({ ...trip, updates: trip.updates.filter((x) => x.id !== updateId) }, now);
}

/** Newest first. */
export const sortedUpdates = (trip: Trip) => [...trip.updates].sort((a, b) => b.at - a.at);

// ── pins / waypoints (members only) ──────────────────────────────────────

export type NewPin = { label: string; lat: number; lng: number; kind?: PinKind };

export function addPin(trip: Trip, by: string, pin: NewPin, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  if (!validLat(pin.lat) || !validLng(pin.lng)) return fail("That pin isn't a real location.");
  const kind = pin.kind ?? "pin";
  if (!PIN_KINDS.includes(kind)) return fail("Unknown pin kind.");
  if (trip.pins.length >= MAX_PINS) return fail(`This trip has the most pins it can hold (${MAX_PINS}).`);
  const label = clean(pin.label, PIN_LABEL_MAX) || (kind === "meet" ? "Meet here" : kind === "waypoint" ? `Waypoint ${trip.pins.filter((p) => p.kind === "waypoint").length + 1}` : "Pin");
  const order = trip.pins.reduce((mx, p) => Math.max(mx, p.order), 0) + 1;
  return done({ ...trip, pins: [...trip.pins, { id: uuid(), label, lat: pin.lat, lng: pin.lng, kind, addedBy: by, order }] }, now);
}

export function removePin(trip: Trip, by: string, pinId: string, now = Date.now()): TripResult {
  const p = trip.pins.find((x) => x.id === pinId);
  if (!p) return fail("That pin's gone.");
  if (!isMember(trip, by) || (p.addedBy !== by && !isOwner(trip, by))) return fail("Only whoever dropped it or the organizer can remove it.");
  return done({ ...trip, pins: trip.pins.filter((x) => x.id !== pinId) }, now);
}

/** Route order. */
export const sortedPins = (trip: Trip) => [...trip.pins].sort((a, b) => a.order - b.order);

// ── members & invites ────────────────────────────────────────────────────

function addMembers(trip: Trip, people: Invitee[], via: JoinedVia, rsvpState: Rsvp, now: number): { trip: Trip; added: number } {
  const have = new Set(trip.members.map((m) => m.userId));
  const fresh: TripMember[] = [];
  for (const p of people) {
    if (!p.userId || have.has(p.userId)) continue;
    if (trip.members.length + fresh.length >= MAX_MEMBERS) break;
    have.add(p.userId);
    fresh.push({ userId: p.userId, name: clean(p.name, 40) || (p.handle ? `@${p.handle}` : "Member"), ...(p.handle ? { handle: p.handle } : null), role: "member", rsvp: rsvpState, via, joinedAt: now });
  }
  return { trip: fresh.length ? { ...trip, members: [...trip.members, ...fresh] } : trip, added: fresh.length };
}

/** Organizer adds friends. They're on the trip as "Invited" until they RSVP. Already-on-the-trip is skipped. */
export function inviteFriends(trip: Trip, by: string, friends: Invitee[], now = Date.now()): TripResult & { added?: number } {
  if (!isOwner(trip, by)) return fail(OWNER_ONLY);
  const r = addMembers(trip, friends, "friend", "pending", now);
  return r.added ? { ...done(r.trip, now), added: r.added } : { ok: true, trip, added: 0 };
}

/**
 * Organizer adds a whole group. Roster entries without an account become
 * "roster:<id>" members, which stay on this phone (they can't sign in to see
 * the trip anyway). `me` is skipped.
 */
export function inviteGroup(
  trip: Trip,
  by: string,
  group: { id: string; members: { id: string; name: string; userId?: string | null }[]; meId?: string },
  now = Date.now(),
): TripResult & { added?: number } {
  if (!isOwner(trip, by)) return fail(OWNER_ONLY);
  const people = group.members
    .filter((m) => m.id !== group.meId && m.userId !== by)
    .map((m) => ({ userId: m.userId || `roster:${m.id}`, name: m.name }));
  const r = addMembers(trip, people, "group", "pending", now);
  return r.added ? { ...done(r.trip, now), added: r.added } : { ok: true, trip, added: 0 };
}

/**
 * Join with an invite link / code. Adds the person once — accepting twice (or
 * accepting a trip you're already on) changes nothing. An optional RSVP comes
 * along with the join ("Join — I'm going").
 */
export function acceptTripInvite(trip: Trip, code: string, who: Person, rsvpValue: Rsvp = "pending", now = Date.now()): TripResult & { alreadyMember?: boolean } {
  const c = parseTripInput(code);
  if (!c || c !== trip.code) return fail("That trip code doesn't match.");
  if (!who.userId) return fail("Sign in to join a trip.");
  if (isMember(trip, who.userId)) return { ok: true, trip, alreadyMember: true };
  if (trip.members.length >= MAX_MEMBERS) return fail("This trip is full.");
  const r = addMembers(trip, [who], "link", rsvpValue === "going" || rsvpValue === "maybe" || rsvpValue === "no" ? rsvpValue : "pending", now);
  return { ...done(r.trip, now), alreadyMember: false };
}

/** Leave a trip. The organizer can't leave their own trip (delete it instead). */
export function leaveTrip(trip: Trip, by: string, now = Date.now()): TripResult {
  if (!isMember(trip, by)) return fail(NOT_MEMBER);
  if (isOwner(trip, by)) return fail("You're the organizer — delete the trip instead.");
  return done(dropMember(trip, by), now);
}

/** Organizer removes someone. */
export function removeMember(trip: Trip, by: string, userId: string, now = Date.now()): TripResult {
  if (!isOwner(trip, by)) return fail(OWNER_ONLY);
  if (userId === trip.ownerId) return fail("The organizer stays on the trip.");
  if (!isMember(trip, userId)) return { ok: true, trip };
  return done(dropMember(trip, userId), now);
}

// Their claims go back on the list; their posts and pins stay.
function dropMember(trip: Trip, userId: string): Trip {
  return {
    ...trip,
    members: trip.members.filter((m) => m.userId !== userId),
    items: trip.items.map((i) => (i.claimedBy === userId ? { ...i, claimedBy: null } : i)),
  };
}

/** Swap the pre-sign-in LOCAL_ME (or any id) for the real account id everywhere in a trip. */
export function reassignUser(trip: Trip, from: string, to: string): Trip {
  if (from === to) return trip;
  const sw = (id: string) => (id === from ? to : id);
  return {
    ...trip,
    ownerId: sw(trip.ownerId),
    members: trip.members.map((m) => ({ ...m, userId: sw(m.userId) })),
    items: trip.items.map((i) => ({ ...i, addedBy: sw(i.addedBy), claimedBy: i.claimedBy ? sw(i.claimedBy) : i.claimedBy })),
    updates: trip.updates.map((u) => ({ ...u, author: sw(u.author) })),
    pins: trip.pins.map((p) => ({ ...p, addedBy: sw(p.addedBy) })),
  };
}

// ── visibility ───────────────────────────────────────────────────────────

export function tripPreview(trip: Trip): TripPreview {
  return { code: trip.code, name: trip.name, type: trip.type, startAt: trip.startAt, memberCount: trip.members.length };
}

/**
 * What `viewer` may see of `trip`:
 *  - a member → everything (meet coords, pins, notes, updates, checklist, members);
 *  - not a member but holding this trip's invite code → a preview: name, type,
 *    start date and head count. No meet point, pins, notes, checklist or names;
 *  - anyone else → null.
 */
export function viewTripAs(trip: Trip, viewer: TripViewer | null | undefined): TripView | null {
  if (!viewer) return null;
  const me = findMember(trip, viewer.userId);
  if (me) return { access: "member", trip, me, isOwner: isOwner(trip, viewer.userId) };
  const code = viewer.code ? parseTripInput(viewer.code) : null;
  if (code && code === trip.code) return { access: "preview", preview: tripPreview(trip) };
  return null;
}

// ── lists ────────────────────────────────────────────────────────────────

const endOf = (t: Trip) => new Date(t.endAt || t.startAt).getTime();

/**
 * Upcoming = hasn't ended yet (a one-day trip counts through the end of its
 * start day), soonest first. Past = most recent first.
 */
export function splitTrips(trips: Trip[], now = Date.now()): { upcoming: Trip[]; past: Trip[] } {
  const cutoff = (t: Trip) => {
    if (t.endAt) return endOf(t);
    const d = new Date(t.startAt);
    d.setHours(23, 59, 59, 999);
    return d.getTime();
  };
  const upcoming = trips.filter((t) => cutoff(t) >= now).sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
  const past = trips.filter((t) => cutoff(t) < now).sort((a, b) => new Date(b.startAt).getTime() - new Date(a.startAt).getTime());
  return { upcoming, past };
}

/** Defensive load of a stored / synced trip: fills missing arrays, drops junk. null if unusable. */
export function migrateTrip(raw: unknown): Trip | null {
  if (!raw || typeof raw !== "object") return null;
  const t = raw as Partial<Trip>;
  if (typeof t.id !== "string" || typeof t.ownerId !== "string" || typeof t.name !== "string" || !validDate(t.startAt)) return null;
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  return {
    id: t.id,
    code: typeof t.code === "string" && TRIP_CODE_RE.test(t.code) ? t.code : makeTripCode(),
    type: isTripType(t.type) ? t.type : "mixed",
    name: t.name,
    startAt: t.startAt,
    ...(t.endAt && validDate(t.endAt) ? { endAt: t.endAt } : null),
    meetPoint: t.meetPoint && typeof t.meetPoint.label === "string" ? t.meetPoint : { label: "" },
    notes: typeof t.notes === "string" ? t.notes : "",
    ownerId: t.ownerId,
    createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
    updatedAt: typeof t.updatedAt === "number" ? t.updatedAt : Date.now(),
    members: arr<TripMember>(t.members).filter((m) => m && typeof m.userId === "string"),
    items: arr<TripItem>(t.items).filter((i) => i && typeof i.id === "string" && typeof i.label === "string"),
    updates: arr<TripUpdate>(t.updates).filter((u) => u && typeof u.id === "string" && typeof u.text === "string"),
    pins: arr<TripPin>(t.pins).filter((p) => p && typeof p.id === "string" && validLat(p.lat) && validLng(p.lng)),
  };
}
