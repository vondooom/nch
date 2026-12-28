import { cardinal } from "./geo";
import { REFUGE_BY_ID } from "./refuges";
import { BAG_LIMITS, HEN_LIMITS, scaupOpen, scaupRows, WaterfowlZoneId } from "./regs";
import { KEYS, readJSON, writeJSON } from "./storage";
import { isVisibility, type Visibility } from "./profile";

// ── Species ────────────────────────────────────────────────────────────────

export type SpeciesGroup = "duck" | "white" | "dark";

export type SpeciesId =
  | "mallard" | "pintail" | "gwt" | "cinnamonTeal" | "widgeon" | "gadwall"
  | "shoveler" | "woodDuck" | "canvasback" | "redhead" | "scaup" | "ringneck"
  | "spec" | "snowRoss" | "canada";

export const SPECIES: { id: SpeciesId; name: string; group: SpeciesGroup; chartName: string }[] = [
  { id: "mallard", name: "Mallard", group: "duck", chartName: "Mallard" },
  { id: "pintail", name: "Northern Pintail", group: "duck", chartName: "Pintail" },
  { id: "gwt", name: "Green-winged Teal", group: "duck", chartName: "Green-winged Teal" },
  { id: "cinnamonTeal", name: "Cinnamon Teal", group: "duck", chartName: "Cinnamon Teal" },
  { id: "widgeon", name: "American Widgeon", group: "duck", chartName: "Widgeon" },
  { id: "gadwall", name: "Gadwall", group: "duck", chartName: "Gadwall" },
  { id: "shoveler", name: "Northern Shoveler", group: "duck", chartName: "Shoveler" },
  { id: "woodDuck", name: "Wood Duck", group: "duck", chartName: "Wood Duck" },
  { id: "canvasback", name: "Canvasback", group: "duck", chartName: "Canvasback" },
  { id: "redhead", name: "Redhead", group: "duck", chartName: "Redhead" },
  { id: "scaup", name: "Scaup", group: "duck", chartName: "Scaup" },
  { id: "ringneck", name: "Ring-necked Duck", group: "duck", chartName: "Ringneck" },
  { id: "spec", name: "Spec (White-fronted Goose)", group: "dark", chartName: "Spec" },
  { id: "snowRoss", name: "Snow/Ross's Goose", group: "white", chartName: "Snow/Ross's" },
  { id: "canada", name: "Canada Goose", group: "dark", chartName: "Canada" },
];

// Ducks are counted by sex ("mallard.drake", "mallard.hen"); geese keep a
// single count under the bare id. A bare duck id is an unsexed count carried
// over from logs saved before Build 3 — it still counts toward every limit
// except the hen-only ones.
export type Sex = "drake" | "hen";
export type CountKey = SpeciesId | `${SpeciesId}.${Sex}`;
export type Counts = Partial<Record<CountKey, number>>;

export const isSexed = (id: SpeciesId) => SPECIES.find((s) => s.id === id)?.group === "duck";
export const countKey = (id: SpeciesId, sex?: Sex): CountKey => (sex ? `${id}.${sex}` : id);

/** Every bird of one species: drakes + hens + any unsexed carry-over. */
export const speciesCount = (c: Counts, id: SpeciesId) => (c[id] ?? 0) + (c[`${id}.drake`] ?? 0) + (c[`${id}.hen`] ?? 0);

export const total = (c: Counts, ids?: SpeciesId[]) =>
  ids ? ids.reduce((a, id) => a + speciesCount(c, id), 0) : Object.values(c).reduce<number>((a, n) => a + (n ?? 0), 0);

const DUCKS = SPECIES.filter((s) => s.group === "duck").map((s) => s.id);
const WHITE = SPECIES.filter((s) => s.group === "white").map((s) => s.id);
const DARK = SPECIES.filter((s) => s.group === "dark").map((s) => s.id);

const LEGACY_KEYS: Record<string, CountKey> = { mallardDrake: "mallard.drake", mallardHen: "mallard.hen" };

/** Build 1–2 logs stored mallards as two "species"; fold them into the sexed keys. */
export function migrateCounts(raw: Record<string, unknown> | null | undefined): Counts {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    const n = Math.max(0, Math.round(Number(v) || 0));
    if (!n) continue;
    const key = LEGACY_KEYS[k] ?? k;
    out[key] = (out[key] ?? 0) + n;
  }
  return out as Counts;
}

// ── Bag-limit engine ───────────────────────────────────────────────────────

export type LimitLevel = "ok" | "near" | "at" | "over" | "closed";

export type LimitStatus = { key: string; label: string; count: number; limit: number; level: LimitLevel; note?: string };

function level(count: number, limit: number): LimitLevel {
  if (count > limit) return "over";
  if (count === limit) return "at";
  if (limit > 0 && count >= limit - 1 && count > 0) return "near";
  return "ok";
}

/**
 * Party-scaled daily limits. California limits are per hunter; a blind
 * of three can bring back 21 ducks only if each hunter shot their own, so
 * this is the blind's ceiling, not a license to party-hunt — the UI says so.
 */
export function bagStatus(c: Counts, party: number, day: string, svsma: boolean, zoneId: WaterfowlZoneId = "balance-of-state"): LimitStatus[] {
  const n = Math.max(1, party);
  const L = BAG_LIMITS;
  const rows: LimitStatus[] = [
    { key: "ducks", label: "Ducks total", count: total(c, DUCKS), limit: L.ducksTotal * n, level: "ok" },
    // Hen-only limits count hens; unsexed carry-over can't be attributed.
    ...(Object.entries(HEN_LIMITS) as [SpeciesId, number][]).map(([id, lim]) => ({
      key: `${id}-hens`,
      label: `${SPECIES.find((s) => s.id === id)?.name ?? id} hens`,
      count: c[`${id}.hen`] ?? 0,
      limit: lim * n,
      level: "ok" as LimitLevel,
      note: c[id] ? `${c[id]} unsexed ${id} from an older log count toward the duck total only` : undefined,
    })),
    { key: "pintail", label: "Northern Pintail (any sex)", count: speciesCount(c, "pintail"), limit: L.pintail * n, level: "ok" },
    { key: "canvasback", label: "Canvasback", count: speciesCount(c, "canvasback"), limit: L.canvasback * n, level: "ok" },
    { key: "redhead", label: "Redhead", count: speciesCount(c, "redhead"), limit: L.redhead * n, level: "ok" },
    { key: "scaup", label: "Scaup", count: speciesCount(c, "scaup"), limit: L.scaup * n, level: "ok" },
    { key: "geese", label: "Geese total", count: total(c, [...WHITE, ...DARK]), limit: L.geeseTotal * n, level: "ok" },
    { key: "white", label: "White geese (Snow/Ross's)", count: total(c, WHITE), limit: L.whiteGeese * n, level: "ok" },
    { key: "dark", label: "Dark geese (Spec + Canada)", count: total(c, DARK), limit: L.darkGeese * n, level: "ok" },
    {
      key: "spec",
      label: svsma ? "White-fronted (Sac Valley SMA)" : "White-fronted (Spec)",
      count: c.spec ?? 0,
      limit: (svsma ? L.whiteFrontedSVSMA : L.whiteFronted) * n,
      level: "ok",
    },
  ];
  for (const r of rows) r.level = level(r.count, r.limit);
  const scaup = rows.find((r) => r.key === "scaup")!;
  if (!scaupOpen(day, zoneId)) {
    scaup.limit = 0;
    scaup.level = scaup.count > 0 ? "over" : "closed";
    scaup.note = `Scaup window is ${scaupRows(zoneId).map((r) => r.dates).join(" & ")}`;
  }
  return rows;
}

export function worstLevel(rows: LimitStatus[]): LimitLevel {
  const order: LimitLevel[] = ["closed", "ok", "near", "at", "over"];
  return rows.reduce<LimitLevel>((w, r) => (order.indexOf(r.level) > order.indexOf(w) ? r.level : w), "ok");
}

// ── Activities (Build 8) ───────────────────────────────────────────────────
//
// One logbook, three kinds of entry. Everything shares the HuntLog shape (same
// store key, same sync row, same privacy rules); fish and camp entries just
// leave the bird counts empty and fill their own fields. Entries saved before
// Build 8 have no `activity` and are hunts.

export type Activity = "hunt" | "fish" | "camp";

export const ACTIVITIES: { id: Activity; label: string; noun: string; icon: "locate-outline" | "fish-outline" | "bonfire-outline" }[] = [
  { id: "hunt", label: "Hunt", noun: "hunt", icon: "locate-outline" },
  { id: "fish", label: "Fish", noun: "fishing trip", icon: "fish-outline" },
  { id: "camp", label: "Camp", noun: "camp", icon: "bonfire-outline" },
];

export const ACTIVITY_BY_ID = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a])) as Record<Activity, (typeof ACTIVITIES)[number]>;

export const isActivity = (v: unknown): v is Activity => v === "hunt" || v === "fish" || v === "camp";

/** Missing or unknown → "hunt" (every pre-Build 8 entry is a hunt). */
export const activityOf = (h: Pick<HuntLog, "activity">): Activity => (isActivity(h.activity) ? h.activity : "hunt");

export type FishMethod = "bait" | "lure" | "fly" | "trolling" | "other";

export const FISH_METHODS: { id: FishMethod; label: string }[] = [
  { id: "bait", label: "Bait" },
  { id: "lure", label: "Lure" },
  { id: "fly", label: "Fly" },
  { id: "trolling", label: "Trolling" },
  { id: "other", label: "Other" },
];

export const isFishMethod = (v: unknown): v is FishMethod => FISH_METHODS.some((m) => m.id === v);

/** One species on a fishing entry. Length / weight are the biggest one, optional. */
export type FishCatch = { id: string; species: string; count: number; lengthIn?: number; weightLb?: number };

/** Common NorCal species for the quick-add chips. Anything else can be typed. */
export const FISH_SPECIES = [
  "Striped Bass",
  "Chinook Salmon",
  "Steelhead",
  "Rainbow Trout",
  "Brown Trout",
  "Largemouth Bass",
  "Smallmouth Bass",
  "Sturgeon",
  "Shad",
  "Catfish",
  "Crappie",
  "Kokanee",
];

export const fishCount = (h: Pick<HuntLog, "fish">) => (h.fish ?? []).reduce((a, f) => a + (f.count || 0), 0);

export const nightsOf = (h: Pick<HuntLog, "nights">) => Math.max(0, Math.round(Number(h.nights) || 0));

const posNum = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : undefined;
};

export function cleanFish(list: unknown): FishCatch[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const out = list
    .filter((f): f is FishCatch => !!f && typeof f === "object" && typeof (f as FishCatch).species === "string")
    .map((f, i) => ({
      id: typeof f.id === "string" && f.id ? f.id : `fish-${i}`,
      species: f.species.trim().slice(0, 40),
      count: Math.max(0, Math.round(Number(f.count) || 0)),
      lengthIn: posNum(f.lengthIn),
      weightLb: posNum(f.weightLb),
    }))
    .filter((f) => f.species);
  return out.length ? out : undefined;
}

/** "3 Striped Bass · 1 Sturgeon (52 in)". A species left at 0 wasn't caught, so it isn't listed, even with a size typed in. */
export function fishSummary(fish: Omit<FishCatch, "id">[] | undefined): string {
  return (fish ?? [])
    .filter((f) => f.count > 0)
    .map((f) => {
      const size = [f.lengthIn ? `${f.lengthIn} in` : "", f.weightLb ? `${f.weightLb} lb` : ""].filter(Boolean).join(", ");
      return `${f.count} ${f.species}${size ? ` (${size})` : ""}`;
    })
    .join(" · ");
}

/** The headline number for an entry: birds, fish, or nights. */
export function entryTally(h: HuntLog): { n: number; unit: string } {
  const a = activityOf(h);
  if (a === "fish") {
    const n = fishCount(h);
    return { n, unit: "fish" };
  }
  if (a === "camp") {
    const n = nightsOf(h);
    return { n, unit: n === 1 ? "night" : "nights" };
  }
  const n = total(h.counts);
  return { n, unit: n === 1 ? "bird" : "birds" };
}

// ── Hunt log ───────────────────────────────────────────────────────────────

export type LocationKind = "refuge" | "club" | "free";

export type HuntLog = {
  id: string;
  date: string;            // YYYY-MM-DD
  locationKind: LocationKind;
  refugeId: string | null;
  locationName: string;
  blind: string;
  party: string[];
  teamCode: string;
  sky: string;
  windDir: number;
  windMph: number;
  tempF: number;
  start: string;           // HH:MM
  end: string;
  notes: string;
  counts: Counts;
  createdAt: number;
  updatedAt?: number;
  synced?: boolean;
  /** Local-only photo: a path under the app's document dir (native) or a URI (web). Never synced. */
  photo?: string;

  // ── Build 6 · optional, all backward-compatible ─────────────────────────
  /** lib/blinds.ts Blind id this hunt was in. */
  blindId?: string;
  /** lib/groups.ts HuntGroup id whose shared log this hunt belongs to. */
  groupId?: string;
  waterCondition?: WaterCondition;
  fieldCondition?: FieldCondition;
  /** Free text: "18 in at the gauge", "low — boards pulled". */
  waterLevel?: string;
  /** What flew: "500 specs north at 7, pintail high". */
  sightings?: string;
  /** Leg bands recovered. */
  bands?: Band[];
  /** Mounts, limits, firsts — free text. */
  trophies?: string;
  /** Guide hunts: the client this hunt was for (roster id and/or name). */
  clientMemberId?: string;
  clientName?: string;
  /** Club hunts: roster id of the member hosting guests, and the guests' names. */
  guestHostId?: string;
  guestNames?: string[];

  // ── Build 7 · social ───────────────────────────────────────────────────
  /** Who sees this entry. Unset = follow the hunter's default (lib/profile.ts). */
  visibility?: Visibility;
  /**
   * Coarse, shareable area ("Colusa County · rice", "Gray Lodge"), stamped at
   * sync time by lib/privacy.ts. It's what people outside your groups see in
   * place of the spot / blind name. Never coordinates.
   */
  coarseArea?: string;

  // ── Build 8 · hunt / fish / camp ───────────────────────────────────────
  /** Unset on pre-Build 8 entries = "hunt" (see activityOf). */
  activity?: Activity;
  /** Fish entries: what was caught. */
  fish?: FishCatch[];
  fishMethod?: FishMethod;
  /** Camp entries: nights out. */
  nights?: number;
  /**
   * Fish / camp: county the water or campground is in ("Plumas"). It's the
   * coarse area outsiders see, like a refuge name for a hunt.
   *
   * Camp entries keep the SITE NAME in `blind` and the campground / lake in
   * `locationName`. Both are precise-location fields that lib/privacy.ts and the
   * live server's nch_redact_hunt_payload() already strip for anyone outside
   * the owner's groups, so camp sites are protected with no schema change.
   */
  county?: string;
};

export type WaterCondition = "dry" | "low" | "good" | "high" | "flooded" | "frozen";
export type FieldCondition = "standing" | "cut" | "rolled" | "burned" | "flooded" | "worked";
export type Band = { id: string; number: string; species?: string; notes?: string; clientName?: string };

export const WATER_CONDITIONS: { id: WaterCondition; label: string }[] = [
  { id: "dry", label: "Dry" },
  { id: "low", label: "Low" },
  { id: "good", label: "Good" },
  { id: "high", label: "High" },
  { id: "flooded", label: "Flooded" },
  { id: "frozen", label: "Iced" },
];

export const FIELD_CONDITIONS: { id: FieldCondition; label: string }[] = [
  { id: "standing", label: "Standing" },
  { id: "cut", label: "Cut" },
  { id: "rolled", label: "Rolled" },
  { id: "burned", label: "Burned" },
  { id: "flooded", label: "Flooded" },
  { id: "worked", label: "Worked" },
];

/** True when any Build 6 detail is filled in (keeps the form section open on edit). */
export const hasBlindDetails = (h: HuntLog) =>
  !!(h.blindId || h.groupId || h.waterCondition || h.fieldCondition || h.waterLevel || h.sightings || h.bands?.length || h.trophies || h.clientName || h.guestNames?.length);

export function seasonOf(date: string): string {
  const [y, m] = date.split("-").map(Number);
  const start = m >= 8 ? y : y - 1;
  return `${start}–${String(start + 1).slice(2)}`;
}

export function locationLabel(h: HuntLog): string {
  return h.refugeId ? REFUGE_BY_ID[h.refugeId]?.short ?? h.locationName : h.locationName;
}

// Two seasons of believable NorCal logs so the logbook and analytics aren't
// empty on first launch. Every row stays inside the limits for its date.
const SEED: Omit<HuntLog, "id" | "createdAt">[] = [
  // 2026–27
  { date: "2026-10-04", locationKind: "free", refugeId: null, locationName: "Free Roam · Colusa rice", blind: "Layout row", party: ["Chris", "Luis R."], teamCode: "BUTTE-7", sky: "Bluebird", windDir: 330, windMph: 9, tempF: 52, start: "06:40", end: "09:30", notes: "Early goose — large Canadas only. Two singles worked the layouts at 8:10.", counts: { canada: 3 } },
  { date: "2026-10-24", locationKind: "refuge", refugeId: "sac-nwr", locationName: "Sacramento NWR", blind: "Spaced Blind 14", party: ["Chris", "Jake M.", "Luis R."], teamCode: "BUTTE-7", sky: "Partly cloudy", windDir: 320, windMph: 12, tempF: 46, start: "06:28", end: "10:15", notes: "Opener. Teal buzzing the spread at shoot light, pintail mid-morning on the NW wind.", counts: { gwt: 7, pintail: 4, "mallard.drake": 3, "mallard.hen": 1, widgeon: 2, spec: 2 } },
  { date: "2026-10-24", locationKind: "refuge", refugeId: "yolo-bypass", locationName: "Yolo Bypass WA", blind: "Free roam · Lot E", party: ["Danny K.", "Marcus T."], teamCode: "YOLO-DAWN", sky: "Partly cloudy", windDir: 300, windMph: 10, tempF: 49, start: "06:35", end: "09:50", notes: "Spoonies early, a few greenheads after the second volley at the next pond.", counts: { shoveler: 3, gwt: 4, "mallard.drake": 2, gadwall: 1 } },
  { date: "2026-10-25", locationKind: "refuge", refugeId: "gray-lodge", locationName: "Gray Lodge WA", blind: "Pond 8 free roam", party: ["Chris", "Jake M."], teamCode: "BUTTE-7", sky: "Overcast", windDir: 160, windMph: 7, tempF: 51, start: "06:30", end: "10:40", notes: "South wind, birds came in behind us. Moved twice, finally set up on the north bank.", counts: { gwt: 5, pintail: 2, "mallard.drake": 2, widgeon: 1, snowRoss: 2 } },
  { date: "2026-10-25", locationKind: "refuge", refugeId: "grizzly-island", locationName: "Grizzly Island WA", blind: "Unit 6", party: ["Marcus T.", "Sam P."], teamCode: "YOLO-DAWN", sky: "Mostly cloudy", windDir: 240, windMph: 18, tempF: 55, start: "06:31", end: "11:00", notes: "Suisun howler. Decoys in the lee of the tules did all the work.", counts: { "mallard.drake": 4, "mallard.hen": 1, gadwall: 3, shoveler: 2, gwt: 2 } },
  { date: "2026-10-26", locationKind: "club", refugeId: null, locationName: "Butte Sink club", blind: "Blind 3", party: ["Chris", "Luis R.", "Tom H."], teamCode: "BUTTE-7", sky: "Rain", windDir: 175, windMph: 14, tempF: 48, start: "06:32", end: "09:05", notes: "Rain band came through at 7. Limit of drakes by nine, wood ducks in the timber.", counts: { "mallard.drake": 9, woodDuck: 4, gwt: 5, pintail: 2, widgeon: 1 } },
  // 2025–26
  { date: "2025-10-25", locationKind: "refuge", refugeId: "delevan-nwr", locationName: "Delevan NWR", blind: "Free roam", party: ["Chris", "Jake M."], teamCode: "BUTTE-7", sky: "Bluebird", windDir: 0, windMph: 4, tempF: 55, start: "06:33", end: "09:10", notes: "Opener 2025. Bluebird and calm. Teal saved it.", counts: { gwt: 6, shoveler: 2, cinnamonTeal: 1 } },
  { date: "2025-11-15", locationKind: "refuge", refugeId: "sac-nwr", locationName: "Sacramento NWR", blind: "Pond 21", party: ["Chris", "Luis R."], teamCode: "BUTTE-7", sky: "Mostly cloudy", windDir: 330, windMph: 15, tempF: 41, start: "06:00", end: "10:30", notes: "First real north wind of the year. New pintail everywhere.", counts: { pintail: 4, "mallard.drake": 3, widgeon: 3, gwt: 2, spec: 3 } },
  { date: "2025-11-22", locationKind: "refuge", refugeId: "san-luis-nwr", locationName: "San Luis NWR", blind: "Spaced Blind 4", party: ["Danny K.", "Marcus T.", "Sam P."], teamCode: "YOLO-DAWN", sky: "Tule fog", windDir: 290, windMph: 3, tempF: 38, start: "06:10", end: "11:20", notes: "Fog held until 8:30, then teal by the dozen.", counts: { gwt: 9, shoveler: 4, pintail: 3, gadwall: 2 } },
  { date: "2025-12-06", locationKind: "refuge", refugeId: "howard-slough", locationName: "Howard Slough", blind: "Free roam · timber", party: ["Chris", "Jake M."], teamCode: "BUTTE-7", sky: "Overcast", windDir: 315, windMph: 11, tempF: 37, start: "06:20", end: "10:00", notes: "Specs piled into the flooded ag at first light.", counts: { spec: 4, "mallard.drake": 4, "mallard.hen": 1, woodDuck: 2, gwt: 3 } },
  { date: "2025-12-13", locationKind: "refuge", refugeId: "colusa-nwr", locationName: "Colusa NWR", blind: "Spaced Blind 9", party: ["Chris"], teamCode: "", sky: "Rain", windDir: 165, windMph: 16, tempF: 44, start: "06:24", end: "09:40", notes: "Solo. Storm day — limit of mixed bag.", counts: { pintail: 3, "mallard.drake": 2, widgeon: 1, canvasback: 1 } },
  { date: "2025-12-20", locationKind: "refuge", refugeId: "grizzly-island", locationName: "Grizzly Island WA", blind: "Unit 12", party: ["Marcus T.", "Sam P."], teamCode: "YOLO-DAWN", sky: "Partly cloudy", windDir: 270, windMph: 20, tempF: 46, start: "06:31", end: "10:30", notes: "Bluebill and cans on the open water side.", counts: { scaup: 3, canvasback: 2, gadwall: 3, "mallard.drake": 3 } },
  { date: "2025-12-27", locationKind: "refuge", refugeId: "gray-lodge", locationName: "Gray Lodge WA", blind: "Pond 23", party: ["Chris", "Luis R.", "Jake M."], teamCode: "BUTTE-7", sky: "Overcast", windDir: 320, windMph: 13, tempF: 36, start: "06:45", end: "10:50", notes: "Cold and gray. Snows working high, a few dropped to the floaters.", counts: { snowRoss: 6, pintail: 5, "mallard.drake": 4, gwt: 4, widgeon: 3 } },
  { date: "2026-01-03", locationKind: "refuge", refugeId: "yolo-bypass", locationName: "Yolo Bypass WA", blind: "Lot G free roam", party: ["Danny K.", "Sam P."], teamCode: "YOLO-DAWN", sky: "Bluebird", windDir: 10, windMph: 6, tempF: 34, start: "06:50", end: "09:30", notes: "Frost on the decoys. Slow.", counts: { gwt: 3, shoveler: 2, "mallard.drake": 1 } },
  { date: "2026-01-17", locationKind: "refuge", refugeId: "little-dry-creek", locationName: "Little Dry Creek", blind: "Walk-in unit 2", party: ["Chris", "Jake M."], teamCode: "BUTTE-7", sky: "Mostly cloudy", windDir: 310, windMph: 12, tempF: 39, start: "06:46", end: "10:10", notes: "Long walk in the dark — breadcrumb trail paid for itself on the way out.", counts: { "mallard.drake": 5, "mallard.hen": 2, gwt: 3, ringneck: 2, spec: 2 } },
  { date: "2026-01-31", locationKind: "refuge", refugeId: "los-banos", locationName: "Los Banos WA", blind: "Pond 4", party: ["Danny K.", "Marcus T."], teamCode: "YOLO-DAWN", sky: "Rain", windDir: 150, windMph: 17, tempF: 45, start: "06:44", end: "11:00", notes: "Closer. Storm day, pintail and spoonies.", counts: { pintail: 4, shoveler: 5, gwt: 3, redhead: 1 } },
];

/** Sample hunts shipped for first-run preview carry a `seed-` id. */
export function isSeedHunt(h: HuntLog): boolean {
  return h.id.startsWith("seed-");
}

// Sample rows list most ducks as a bare total; split them roughly 60/40
// drake/hen so the samples look like what the tracker records today.
function sexSeedCounts(c: Counts): Counts {
  const out: Counts = {};
  for (const [k, n] of Object.entries(c) as [CountKey, number][]) {
    if (k.includes(".") || !isSexed(k as SpeciesId)) {
      out[k] = (out[k] ?? 0) + n;
      continue;
    }
    const drakes = Math.ceil(n * 0.6);
    out[`${k as SpeciesId}.drake`] = (out[`${k as SpeciesId}.drake`] ?? 0) + drakes;
    if (n - drakes) out[`${k as SpeciesId}.hen`] = (out[`${k as SpeciesId}.hen`] ?? 0) + n - drakes;
  }
  return out;
}

export function seedLogs(): HuntLog[] {
  return SEED.map((s, i) => ({ ...s, activity: "hunt" as const, counts: sexSeedCounts(s.counts), id: `seed-${i}`, createdAt: Date.parse(`${s.date}T12:00:00`) }));
}

/** Bring a stored or pulled hunt up to the current shape. Safe to run twice. */
export function migrateHunt(h: HuntLog): HuntLog {
  const activity = activityOf(h);
  return {
    ...h,
    activity,
    fish: activity === "fish" ? cleanFish(h.fish) : undefined,
    fishMethod: activity === "fish" && isFishMethod(h.fishMethod) ? h.fishMethod : undefined,
    nights: activity === "camp" ? nightsOf(h) : undefined,
    county: typeof h.county === "string" && h.county.trim() ? h.county.trim().slice(0, 40) : undefined,
    blind: h.blind ?? "",
    notes: h.notes ?? "",
    party: Array.isArray(h.party) ? h.party : [],
    teamCode: cleanTeamName(h.teamCode ?? ""),
    counts: migrateCounts(h.counts as Record<string, unknown>),
    bands: Array.isArray(h.bands) ? h.bands.filter((b) => b && typeof b.number === "string") : undefined,
    guestNames: Array.isArray(h.guestNames) ? h.guestNames.filter((n) => typeof n === "string" && n.trim()) : undefined,
    visibility: isVisibility(h.visibility) ? h.visibility : undefined,
  };
}

/**
 * Build 8 storage migration (KEYS.logsActivityMigration). Stamps
 * `activity: "hunt"` on every stored entry that has none, writes the list
 * back once, then sets the flag. Idempotent: an entry that already has an
 * activity is left alone, and running it again (flag lost, two screens racing)
 * changes nothing. Reads default the activity anyway (migrateHunt), so a
 * failed write only means it runs again next launch.
 */
export async function migrateLogStorage(): Promise<void> {
  if (await readJSON<boolean>(KEYS.logsActivityMigration, false)) return;
  const raw = await readJSON<HuntLog[]>(KEYS.hunts, []);
  if (Array.isArray(raw) && raw.some((h) => h && !isActivity(h.activity))) {
    await writeJSON(
      KEYS.hunts,
      raw.map((h) => (h && !isActivity(h.activity) ? { ...h, activity: "hunt" } : h)),
    );
  }
  await writeJSON(KEYS.logsActivityMigration, true);
}

/** Every logbook entry: hunts, fishing and camping. */
export async function loadLogs(): Promise<HuntLog[]> {
  const seeded = await readJSON<boolean>(KEYS.huntsSeeded, false);
  if (!seeded) {
    const logs = seedLogs();
    await writeJSON(KEYS.hunts, logs);
    await writeJSON(KEYS.huntsSeeded, true);
    await writeJSON(KEYS.logsActivityMigration, true);
    return sortHunts(logs);
  }
  await migrateLogStorage();
  const raw = await readJSON<HuntLog[]>(KEYS.hunts, []);
  return sortHunts((Array.isArray(raw) ? raw : []).filter(Boolean).map(migrateHunt));
}

/**
 * Hunts only. Bird stats, the Hunt Index, refuges, groups, blinds, the
 * leaderboard and draws all read this, so a fishing or camping entry never
 * counts as a zero-bird hunt. Only the Logbook (loadLogs) writes the list.
 */
export async function loadHunts(): Promise<HuntLog[]> {
  return onlyHunts(await loadLogs());
}

export const onlyHunts = (list: HuntLog[]) => list.filter((h) => activityOf(h) === "hunt");

/** Writes the WHOLE logbook (all activities). Pass the loadLogs() list, never loadHunts(). */
export async function saveHunts(list: HuntLog[]): Promise<void> {
  await writeJSON(KEYS.hunts, list);
}

export function sortHunts(list: HuntLog[]): HuntLog[] {
  return list.slice().sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}

// ── Analytics ──────────────────────────────────────────────────────────────

export type SeasonStats = {
  hunts: number;
  birds: number;
  hunterDays: number;
  avgPerHunt: number;
  avgPerHunter: number;
  species: { name: string; count: number }[];
  refuges: { name: string; hunts: number; perHunter: number }[];
  winds: { dir: string; hunts: number; perHunter: number }[];
  teams: { code: string; hunts: number; birds: number; perHunter: number; members: number }[];
};

export function seasonStats(logs: HuntLog[]): SeasonStats {
  const birds = logs.reduce((a, h) => a + total(h.counts), 0);
  const hunterDays = logs.reduce((a, h) => a + Math.max(1, h.party.length), 0);

  const sp = new Map<string, number>();
  for (const h of logs) {
    for (const s of SPECIES) {
      const n = speciesCount(h.counts, s.id);
      if (n) sp.set(s.chartName, (sp.get(s.chartName) ?? 0) + n);
    }
  }

  const group = <K extends string>(key: (h: HuntLog) => K | null) => {
    const m = new Map<K, { hunts: number; birds: number; hunters: number; members: Set<string> }>();
    for (const h of logs) {
      const k = key(h);
      if (!k) continue;
      const g = m.get(k) ?? { hunts: 0, birds: 0, hunters: 0, members: new Set<string>() };
      g.hunts++;
      g.birds += total(h.counts);
      g.hunters += Math.max(1, h.party.length);
      h.party.forEach((p) => g.members.add(p));
      m.set(k, g);
    }
    return m;
  };

  const refuges = [...group((h) => locationLabel(h))].map(([name, g]) => ({ name, hunts: g.hunts, perHunter: g.birds / g.hunters }));
  const winds = [...group((h) => (h.windMph < 3 ? "Calm" : cardinal(h.windDir)))].map(([dir, g]) => ({ dir, hunts: g.hunts, perHunter: g.birds / g.hunters }));
  const names = teamNames(logs);
  const teams = [...group((h) => teamKey(h.teamCode) || null)].map(([key, g]) => ({ code: names.get(key) ?? key, hunts: g.hunts, birds: g.birds, perHunter: g.birds / g.hunters, members: g.members.size }));

  return {
    hunts: logs.length,
    birds,
    hunterDays,
    avgPerHunt: logs.length ? birds / logs.length : 0,
    avgPerHunter: hunterDays ? birds / hunterDays : 0,
    species: [...sp].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    refuges: refuges.sort((a, b) => b.perHunter - a.perHunter),
    winds: winds.sort((a, b) => b.perHunter - a.perHunter),
    teams: teams.sort((a, b) => b.perHunter - a.perHunter),
  };
}

// ── Fish & camp stats (Build 8) ───────────────────────────────────────────

export type ActivityMix = Record<Activity, number>;

export function activityMix(logs: Pick<HuntLog, "activity">[]): ActivityMix {
  const mix: ActivityMix = { hunt: 0, fish: 0, camp: 0 };
  for (const h of logs) mix[activityOf(h)]++;
  return mix;
}

export type FishStats = {
  trips: number;
  fish: number;
  avgPerTrip: number;
  species: { name: string; count: number }[];
  methods: { name: string; trips: number; fish: number }[];
  places: { name: string; trips: number; fish: number }[];
  /** Longest fish caught (count above 0), if any length was entered. */
  biggest: { species: string; lengthIn: number; date: string } | null;
};

export function fishStats(logs: HuntLog[]): FishStats {
  const trips = logs.filter((h) => activityOf(h) === "fish");
  const sp = new Map<string, number>();
  const methods = new Map<string, { trips: number; fish: number }>();
  const places = new Map<string, { trips: number; fish: number }>();
  let biggest: FishStats["biggest"] = null;
  for (const h of trips) {
    const n = fishCount(h);
    for (const f of h.fish ?? []) {
      if (f.count) sp.set(f.species, (sp.get(f.species) ?? 0) + f.count);
      if (f.count && f.lengthIn && (!biggest || f.lengthIn > biggest.lengthIn)) biggest = { species: f.species, lengthIn: f.lengthIn, date: h.date };
    }
    const m = FISH_METHODS.find((x) => x.id === h.fishMethod)?.label;
    if (m) {
      const g = methods.get(m) ?? { trips: 0, fish: 0 };
      methods.set(m, { trips: g.trips + 1, fish: g.fish + n });
    }
    const p = locationLabel(h);
    if (p) {
      const g = places.get(p) ?? { trips: 0, fish: 0 };
      places.set(p, { trips: g.trips + 1, fish: g.fish + n });
    }
  }
  const fish = trips.reduce((a, h) => a + fishCount(h), 0);
  return {
    trips: trips.length,
    fish,
    avgPerTrip: trips.length ? fish / trips.length : 0,
    species: [...sp].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    methods: [...methods].map(([name, g]) => ({ name, ...g })).sort((a, b) => b.fish - a.fish),
    places: [...places].map(([name, g]) => ({ name, ...g })).sort((a, b) => b.fish - a.fish),
    biggest,
  };
}

export type CampStats = { trips: number; nights: number; avgNights: number; places: { name: string; trips: number; nights: number }[] };

export function campStats(logs: HuntLog[]): CampStats {
  const trips = logs.filter((h) => activityOf(h) === "camp");
  const places = new Map<string, { trips: number; nights: number }>();
  for (const h of trips) {
    const p = locationLabel(h);
    if (!p) continue;
    const g = places.get(p) ?? { trips: 0, nights: 0 };
    places.set(p, { trips: g.trips + 1, nights: g.nights + nightsOf(h) });
  }
  const nights = trips.reduce((a, h) => a + nightsOf(h), 0);
  return {
    trips: trips.length,
    nights,
    avgNights: trips.length ? nights / trips.length : 0,
    places: [...places].map(([name, g]) => ({ name, ...g })).sort((a, b) => b.nights - a.nights),
  };
}

// ── Team / blind group names ──────────────────────────────────────────────
//
// Hunters type the group name however they like ("Butte Sink Crew"); that's
// what the app shows. Matching and the Supabase team_code column use a key:
// upper-cased, whitespace runs → "-", anything else outside A–Z 0–9 - dropped.
// The column is CHECKed against ^[A-Z0-9-]{2,16}$ (supabase/schema.sql), and
// Build 1–2 codes like "BUTTE-7" map to themselves, so old rows still match.

export const TEAM_NAME_MAX = 16;

/** Display form: trim the ends, keep what the hunter typed inside. */
export function cleanTeamName(s: string): string {
  return s.trim().slice(0, 40);
}

export function teamKey(s: string): string {
  return s
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, TEAM_NAME_MAX);
}

/** Supabase rejects keys shorter than two characters. */
export const teamSyncable = (s: string) => teamKey(s).length >= 2;

export const sameTeam = (a: string, b: string) => teamKey(a) === teamKey(b);

/** key → first display name seen (hunts arrive newest first). */
export function teamNames(logs: HuntLog[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const h of logs) {
    const k = teamKey(h.teamCode);
    if (k && !m.has(k)) m.set(k, h.teamCode.trim());
  }
  return m;
}

/** Unique team names across hunts, de-duplicated by key. */
export function uniqueTeams(names: string[]): string[] {
  const m = new Map<string, string>();
  for (const n of names) {
    const k = teamKey(n);
    if (k && !m.has(k)) m.set(k, n.trim());
  }
  return [...m.values()];
}

// ── Spots & blinds ────────────────────────────────────────────────────────
//
// A spot is a location you hunt (a refuge, a club, a free-roam field); each
// can hold many named blinds. Spots are derived from the logbook and merged
// with ones saved explicitly (a blind added before its first hunt is logged),
// so the picker and the Hunt Index see every place you've been.

export type Spot = {
  key: string;
  kind: LocationKind;
  refugeId: string | null;
  name: string;
  blinds: string[];
  coords?: { lat: number; lon: number };
  createdAt: number;
};

export const normName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export function spotKey(kind: LocationKind, refugeId: string | null, name: string): string {
  return kind === "refuge" && refugeId ? `refuge:${refugeId}` : `${kind}:${normName(name)}`;
}

export const huntSpotKey = (h: HuntLog) => spotKey(h.locationKind, h.refugeId, h.locationName);

function addUnique(list: string[], name: string): string[] {
  const n = name.trim();
  if (!n || list.some((b) => normName(b) === normName(n))) return list;
  return [...list, n];
}

/** Insert or extend a spot; returns a new list. */
export function upsertSpot(
  list: Spot[],
  s: { kind: LocationKind; refugeId: string | null; name: string; blind?: string; coords?: { lat: number; lon: number } },
): Spot[] {
  const name = s.kind === "refuge" && s.refugeId ? REFUGE_BY_ID[s.refugeId]?.name ?? s.name : s.name.trim();
  if (!name) return list;
  const key = spotKey(s.kind, s.refugeId, name);
  const i = list.findIndex((x) => x.key === key);
  if (i < 0) {
    return [
      ...list,
      { key, kind: s.kind, refugeId: s.kind === "refuge" ? s.refugeId : null, name, blinds: s.blind ? addUnique([], s.blind) : [], coords: s.coords, createdAt: Date.now() },
    ];
  }
  const cur = list[i];
  const next = { ...cur, blinds: s.blind ? addUnique(cur.blinds, s.blind) : cur.blinds, coords: cur.coords ?? s.coords };
  return list.map((x, j) => (j === i ? next : x));
}

export function removeBlind(list: Spot[], key: string, blind: string): Spot[] {
  return list.map((s) => (s.key === key ? { ...s, blinds: s.blinds.filter((b) => normName(b) !== normName(blind)) } : s));
}

/** Saved spots + every location/blind found in the logbook. */
export function mergeSpots(stored: Spot[], hunts: HuntLog[]): Spot[] {
  let list = stored.slice();
  for (const h of hunts.slice().sort((a, b) => a.createdAt - b.createdAt)) {
    list = upsertSpot(list, { kind: h.locationKind, refugeId: h.refugeId, name: h.locationName, blind: h.blind });
  }
  return list;
}

export async function loadSpots(): Promise<Spot[]> {
  return readJSON<Spot[]>(KEYS.spots, []);
}

export async function saveSpots(list: Spot[]): Promise<void> {
  await writeJSON(KEYS.spots, list);
}

/** Favorites share one list with refuge ids; spots get a prefix so they can't collide. */
export const spotFavId = (key: string) => `spot:${key}`;
