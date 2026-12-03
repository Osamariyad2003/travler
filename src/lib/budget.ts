/**
 * Budget engine — cost estimates, the budget-fitting optimizer, and the live
 * planned/spent/remaining maths.
 *
 * Design rules that the UI depends on:
 *  1. Every figure is an ESTIMATE RANGE (min/max), never a single price. We
 *     have no pricing feed — only OpenStreetMap categories — so a range is
 *     the only honest shape. The UI always labels them "estimated".
 *  2. All internal amounts are EUR. Display conversion happens at the edge
 *     via lib/currency.ts, with clearly-approximate bundled rates.
 *  3. The optimizer is deterministic: same stops + same budget => same plan.
 *     No randomness, so a shared/saved trip reproduces exactly.
 */

import type { Place, PlaceCategory } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Cost ranges
// ─────────────────────────────────────────────────────────────────────────────

export interface CostRange {
  /** Lower bound of the estimate, in EUR. */
  minEur: number;
  /** Upper bound of the estimate, in EUR. */
  maxEur: number;
}

/** Which bucket a cost lands in for the breakdown meter. */
export type CostBucket = "activities" | "food" | "transport";

/**
 * Baseline estimate per OSM category, in EUR. Chosen to be plausible for a
 * mid-cost European city and intentionally wide; the per-city multiplier
 * below nudges them, but we never pretend to know a real price.
 *
 * Warnings (safety/scam) cost nothing — they're informational pins.
 */
const CATEGORY_RANGE: Record<PlaceCategory, CostRange> = {
  free_activity: { minEur: 0, maxEur: 0 },
  viewpoint: { minEur: 0, maxEur: 5 },
  walking_route_stop: { minEur: 0, maxEur: 0 },
  water_refill: { minEur: 0, maxEur: 0 },
  cheap_food: { minEur: 4, maxEur: 12 },
  market: { minEur: 2, maxEur: 10 },
  public_transport: { minEur: 1, maxEur: 3 },
  hostel_area: { minEur: 12, maxEur: 30 },
  safety_warning: { minEur: 0, maxEur: 0 },
  scam_warning: { minEur: 0, maxEur: 0 },
  other: { minEur: 0, maxEur: 8 },
};

const CATEGORY_BUCKET: Record<PlaceCategory, CostBucket> = {
  free_activity: "activities",
  viewpoint: "activities",
  walking_route_stop: "activities",
  water_refill: "activities",
  cheap_food: "food",
  market: "food",
  public_transport: "transport",
  hostel_area: "activities",
  safety_warning: "activities",
  scam_warning: "activities",
  other: "activities",
};

export function bucketForCategory(category: PlaceCategory): CostBucket {
  return CATEGORY_BUCKET[category] ?? "activities";
}

/**
 * The free-text `estimatedCost` tier the generator already writes ("Free",
 * "Budget", "Local fare", "Varies"). We read it as a modifier on the category
 * baseline so curated/community places that say "Free" really cost nothing,
 * whatever their category.
 */
function tierMultiplier(estimatedCost: string | undefined): number | "free" {
  const tier = (estimatedCost ?? "").toLowerCase();
  if (!tier) return 1;
  if (/\bfree\b/.test(tier) && !/low cost/.test(tier)) return "free";
  if (/free \/ low cost/.test(tier)) return 0.4;
  if (/\bbudget\b|\bcheap\b/.test(tier)) return 0.85;
  if (/\blocal fare\b/.test(tier)) return 1;
  return 1;
}

/**
 * Round an estimate to a "chunky" number so it reads as an approximation:
 * nothing finer than €0.50 under €10, nothing finer than €1 above it.
 */
function chunk(value: number): number {
  if (value <= 0) return 0;
  if (value < 10) return Math.round(value * 2) / 2;
  return Math.round(value);
}

/**
 * The minimum a cost estimate needs: the category and the free-text tier,
 * plus the optional explicit numbers. Narrower than `Place` so the generator
 * can price a POI before it has built the full record.
 */
export type CostEstimable = Pick<Place, "category" | "estimatedCost"> &
  Partial<Pick<Place, "costMinEur" | "costMaxEur">>;

/**
 * The per-stop cost estimate. Prefers explicit numbers stored on the Place
 * (so a curated or user-corrected figure wins), then falls back to deriving
 * one from the cost tier + category.
 */
export function estimateStopCost(place: CostEstimable): CostRange {
  if (
    typeof place.costMinEur === "number" &&
    typeof place.costMaxEur === "number" &&
    place.costMaxEur >= place.costMinEur
  ) {
    return { minEur: place.costMinEur, maxEur: place.costMaxEur };
  }

  const base = CATEGORY_RANGE[place.category] ?? CATEGORY_RANGE.other;
  const multiplier = tierMultiplier(place.estimatedCost);
  if (multiplier === "free") return { minEur: 0, maxEur: 0 };

  return {
    minEur: chunk(base.minEur * multiplier),
    maxEur: chunk(base.maxEur * multiplier),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Transport between consecutive stops
// ─────────────────────────────────────────────────────────────────────────────

/** Distance in km you'd happily walk between stops rather than pay a fare. */
const WALKABLE_KM = 1.6;

/** Estimated fare range for one hop that's too long to walk, in EUR. */
const HOP_FARE: CostRange = { minEur: 0.8, maxEur: 2.5 };

export function haversineKm(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export interface HopEstimate {
  distanceKm: number;
  /** True when the hop is short enough to walk for free. */
  walkable: boolean;
  cost: CostRange;
}

/**
 * Distance-based transport estimate for one hop. Short hops are free (you
 * walk); longer ones get one local fare, and genuinely long ones get two —
 * a transfer. Deliberately coarse: we don't know the fare table.
 */
export function estimateHop(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number }
): HopEstimate {
  const distanceKm = haversineKm(from, to);
  if (distanceKm <= WALKABLE_KM) {
    return { distanceKm, walkable: true, cost: { minEur: 0, maxEur: 0 } };
  }
  const fares = distanceKm > 8 ? 2 : 1;
  return {
    distanceKm,
    walkable: false,
    cost: {
      minEur: chunk(HOP_FARE.minEur * fares),
      maxEur: chunk(HOP_FARE.maxEur * fares),
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Range helpers
// ─────────────────────────────────────────────────────────────────────────────

export const ZERO_RANGE: CostRange = { minEur: 0, maxEur: 0 };

export function addRanges(...ranges: CostRange[]): CostRange {
  return ranges.reduce<CostRange>(
    (acc, r) => ({ minEur: acc.minEur + r.minEur, maxEur: acc.maxEur + r.maxEur }),
    ZERO_RANGE
  );
}

/** Midpoint of a range — used for projections and meter fill, never shown raw. */
export function midpoint(range: CostRange): number {
  return (range.minEur + range.maxEur) / 2;
}

// ─────────────────────────────────────────────────────────────────────────────
// Ratings / desirability
// ─────────────────────────────────────────────────────────────────────────────

/**
 * We have no review data (zero third-party trackers, OSM only), so
 * "rating" is a transparent appeal heuristic per category — the same scale
 * TripCheckpoint already shows as its 🔥 score, kept in one place.
 */
const CATEGORY_RATING: Record<PlaceCategory, number> = {
  viewpoint: 9.2,
  free_activity: 8.5,
  walking_route_stop: 7.8,
  cheap_food: 7.5,
  market: 7.0,
  hostel_area: 6.0,
  public_transport: 5.5,
  water_refill: 4.0,
  safety_warning: 2.0,
  scam_warning: 1.5,
  other: 6.0,
};

export function ratingFor(place: Place): number {
  return CATEGORY_RATING[place.category] ?? CATEGORY_RATING.other;
}

/** Pins that are warnings, not places you'd schedule a visit to. */
export function isSchedulable(place: Place): boolean {
  return (
    place.category !== "safety_warning" && place.category !== "scam_warning"
  );
}
