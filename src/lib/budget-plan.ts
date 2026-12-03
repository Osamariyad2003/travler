/**
 * Budget-aware itinerary planning.
 *
 * `optimizeToBudget` is the "optimize to budget" pass: given the candidate
 * stops for a city it selects and orders a set that stays inside the budget
 * while favouring high-appeal, close-together stops. It is a deterministic
 * greedy pass (no randomness, no ties broken by object order) so the same
 * inputs always produce the same plan — important because plans get saved
 * and shared by link.
 *
 * It is also deliberately EXPLAINABLE: every day carries a `reason` string
 * assembled from what was actually chosen ("3 free sights + 1 cheap meal,
 * est. €8–14"), because the app's tone is honest about being generated from
 * OpenStreetMap rather than curated.
 */

import {
  addRanges,
  estimateHop,
  estimateStopCost,
  isSchedulable,
  midpoint,
  ratingFor,
  type CostBucket,
  type CostRange,
  ZERO_RANGE,
} from "./budget";
import {
  formatMoneyFromEur,
  formatRangeInline,
  toEur,
  type CurrencyCode,
} from "./currency";
import type { Place } from "./types";

// ─────────────────────────────────────────────────────────────────────────────
// Settings
// ─────────────────────────────────────────────────────────────────────────────

export interface BudgetSettings {
  /** Display + input currency. All amounts below are in THIS currency. */
  currency: CurrencyCode;
  /** Whole-trip budget, or null when the user only set a per-day figure. */
  totalBudget: number | null;
  /** Per-day budget, or null when the user only set a trip total. */
  perDayBudget: number | null;
  /** Optional daily food allowance on top of the stops' own food costs. */
  foodAllowancePerDay: number;
  /** Number of days the plan covers. */
  days: number;
}

export const DEFAULT_BUDGET_SETTINGS: BudgetSettings = {
  currency: "EUR",
  totalBudget: null,
  perDayBudget: null,
  foodAllowancePerDay: 0,
  days: 2,
};

/** Resolve the effective per-day ceiling in EUR, or null when unset. */
export function perDayCeilingEur(settings: BudgetSettings): number | null {
  const days = Math.max(1, settings.days);
  if (settings.perDayBudget && settings.perDayBudget > 0) {
    return toEur(settings.perDayBudget, settings.currency);
  }
  if (settings.totalBudget && settings.totalBudget > 0) {
    return toEur(settings.totalBudget, settings.currency) / days;
  }
  return null;
}

/** Resolve the effective whole-trip ceiling in EUR, or null when unset. */
export function totalCeilingEur(settings: BudgetSettings): number | null {
  const days = Math.max(1, settings.days);
  if (settings.totalBudget && settings.totalBudget > 0) {
    return toEur(settings.totalBudget, settings.currency);
  }
  if (settings.perDayBudget && settings.perDayBudget > 0) {
    return toEur(settings.perDayBudget, settings.currency) * days;
  }
  return null;
}

export function foodAllowanceEur(settings: BudgetSettings): number {
  const value = settings.foodAllowancePerDay;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return toEur(value, settings.currency);
}

// ─────────────────────────────────────────────────────────────────────────────
// Plan shape
// ─────────────────────────────────────────────────────────────────────────────

export interface PlannedStop {
  place: Place;
  /** This stop's own estimated cost. */
  cost: CostRange;
  /** Estimated transport cost to reach it from the previous stop. */
  transport: CostRange;
  /** Straight-line distance from the previous stop, km. 0 for the first. */
  hopKm: number;
  /** Whether that hop is short enough to walk for free. */
  walkable: boolean;
}

export interface DayPlan {
  day: number;
  stops: PlannedStop[];
  activities: CostRange;
  food: CostRange;
  transport: CostRange;
  total: CostRange;
  /** Human-readable "why this fits" line. */
  reason: string;
  /** True when this day's estimate can't be kept under the ceiling. */
  overBudget: boolean;
}

export interface BudgetPlan {
  days: DayPlan[];
  activities: CostRange;
  food: CostRange;
  transport: CostRange;
  total: CostRange;
  /** Stops we had to leave out to stay inside the budget. */
  droppedStops: Place[];
  /** The per-day EUR ceiling used, or null when the user set no budget. */
  perDayCeilingEur: number | null;
  /** Whole-trip ceiling in EUR, or null. */
  totalCeilingEur: number | null;
  /** True when even the leanest plan exceeds the ceiling. */
  overBudget: boolean;
  /** One-line summary across the whole trip. */
  summary: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// The optimizer
// ─────────────────────────────────────────────────────────────────────────────

/** Most stops we'll schedule in one day before calling it a day. */
const MAX_STOPS_PER_DAY = 4;
/** Fewest stops worth calling a day, when the budget allows any at all. */
const MIN_STOPS_PER_DAY = 2;

/**
 * Score a candidate as "appeal per euro, discounted by how far it is".
 * Free stops can't divide by zero, so cost enters as (1 + midpoint).
 */
function candidateScore(
  candidate: Place,
  cost: CostRange,
  transport: CostRange,
  hopKm: number
): number {
  const spend = midpoint(cost) + midpoint(transport);
  const proximityPenalty = 1 + hopKm / 2.5;
  return ratingFor(candidate) / ((1 + spend) * proximityPenalty);
}

/**
 * Deterministic ordering for candidates so equal scores never depend on the
 * input array's order (which varies between OSM fetches).
 */
function stableSort(places: Place[]): Place[] {
  return [...places].sort((a, b) => {
    const byRating = ratingFor(b) - ratingFor(a);
    if (byRating !== 0) return byRating;
    const byCost = midpoint(estimateStopCost(a)) - midpoint(estimateStopCost(b));
    if (byCost !== 0) return byCost;
    return a.id.localeCompare(b.id);
  });
}

export interface OptimizeOptions {
  candidates: Place[];
  settings: BudgetSettings;
}

/**
 * Select and order stops per day so the estimated daily total stays under the
 * per-day ceiling. With no ceiling set it still produces a sensible plan —
 * highest-appeal stops first, grouped by proximity — it just never drops
 * anything for cost.
 */
export function optimizeToBudget({
  candidates,
  settings,
}: OptimizeOptions): BudgetPlan {
  const days = Math.max(1, Math.round(settings.days));
  const ceiling = perDayCeilingEur(settings);
  const foodPerDay = foodAllowanceEur(settings);

  const pool = stableSort(candidates.filter(isSchedulable));
  const used = new Set<string>();
  const dayPlans: DayPlan[] = [];

  for (let d = 0; d < days; d++) {
    // The food allowance is spent whether or not we schedule anything, so it
    // comes off the top of the day's room for stops.
    const roomForStops =
      ceiling === null ? Number.POSITIVE_INFINITY : Math.max(0, ceiling - foodPerDay);

    const chosen: PlannedStop[] = [];
    let spentMid = 0;

    while (chosen.length < MAX_STOPS_PER_DAY) {
      const previous = chosen.length ? chosen[chosen.length - 1].place : null;

      let best: { stop: PlannedStop; score: number } | null = null;
      for (const candidate of pool) {
        if (used.has(candidate.id)) continue;

        const cost = estimateStopCost(candidate);
        const hop = previous
          ? estimateHop(previous, candidate)
          : { distanceKm: 0, walkable: true, cost: ZERO_RANGE };

        // Budget gate: judged on the midpoint, since min would be
        // over-optimistic and max over-cautious for a range this wide.
        const wouldSpend = spentMid + midpoint(cost) + midpoint(hop.cost);
        const affordable = wouldSpend <= roomForStops;
        // Below the minimum stop count we still take the cheapest option we
        // can, so a tiny budget yields a short free day rather than no day.
        if (!affordable && chosen.length >= MIN_STOPS_PER_DAY) continue;
        if (!affordable && midpoint(cost) + midpoint(hop.cost) > 0) continue;

        const score = candidateScore(candidate, cost, hop.cost, hop.distanceKm);
        if (
          !best ||
          score > best.score ||
          // Deterministic tie-break.
          (score === best.score && candidate.id < best.stop.place.id)
        ) {
          best = {
            score,
            stop: {
              place: candidate,
              cost,
              transport: hop.cost,
              hopKm: hop.distanceKm,
              walkable: hop.walkable,
            },
          };
        }
      }

      if (!best) break;
      used.add(best.stop.place.id);
      chosen.push(best.stop);
      spentMid += midpoint(best.stop.cost) + midpoint(best.stop.transport);
    }

    dayPlans.push(buildDayPlan(d + 1, chosen, foodPerDay, ceiling, settings));
  }

  const activities = addRanges(...dayPlans.map((d) => d.activities));
  const food = addRanges(...dayPlans.map((d) => d.food));
  const transport = addRanges(...dayPlans.map((d) => d.transport));
  const total = addRanges(activities, food, transport);
  const tripCeiling = totalCeilingEur(settings);
  const overBudget =
    tripCeiling !== null && midpoint(total) > tripCeiling + 0.001;

  const droppedStops = candidates.filter(
    (p) => isSchedulable(p) && !used.has(p.id)
  );

  return {
    days: dayPlans,
    activities,
    food,
    transport,
    total,
    droppedStops,
    perDayCeilingEur: ceiling,
    totalCeilingEur: tripCeiling,
    overBudget,
    summary: buildTripSummary(dayPlans, total, settings, overBudget),
  };
}

function buildDayPlan(
  day: number,
  stops: PlannedStop[],
  foodPerDayEur: number,
  ceilingEur: number | null,
  settings: BudgetSettings
): DayPlan {
  const activities = addRanges(
    ...stops
      .filter((s) => bucketOf(s) === "activities")
      .map((s) => s.cost),
    ZERO_RANGE
  );
  const stopFood = addRanges(
    ...stops.filter((s) => bucketOf(s) === "food").map((s) => s.cost),
    ZERO_RANGE
  );
  // The allowance is a user-set figure, so it enters as a point value — but
  // we widen it ±20% so the day total still reads as an estimate.
  const allowance: CostRange = foodPerDayEur
    ? { minEur: foodPerDayEur * 0.8, maxEur: foodPerDayEur * 1.2 }
    : ZERO_RANGE;
  const food = addRanges(stopFood, allowance);

  const stopTransport = addRanges(
    ...stops.map((s) => s.transport),
    ZERO_RANGE
  );
  const fareStops = addRanges(
    ...stops.filter((s) => bucketOf(s) === "transport").map((s) => s.cost),
    ZERO_RANGE
  );
  const transport = addRanges(stopTransport, fareStops);

  const total = addRanges(activities, food, transport);
  const overBudget =
    ceilingEur !== null && midpoint(total) > ceilingEur + 0.001;

  return {
    day,
    stops,
    activities,
    food,
    transport,
    total,
    overBudget,
    reason: buildDayReason(stops, total, settings, foodPerDayEur),
  };
}

function bucketOf(stop: PlannedStop): CostBucket {
  const { category } = stop.place;
  if (category === "cheap_food" || category === "market") return "food";
  if (category === "public_transport") return "transport";
  return "activities";
}

// ─────────────────────────────────────────────────────────────────────────────
// Explanations
// ─────────────────────────────────────────────────────────────────────────────

function pluralise(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * "3 free sights + 1 cheap meal, est. €8–14" — assembled from what the
 * optimizer actually picked, so the number and the words can't drift apart.
 */
export function buildDayReason(
  stops: PlannedStop[],
  total: CostRange,
  settings: BudgetSettings,
  foodPerDayEur: number
): string {
  if (stops.length === 0) {
    return foodPerDayEur > 0
      ? `Food allowance only — no stops fit this day's budget. Est. ${formatRangeInline(
          total.minEur,
          total.maxEur,
          settings.currency
        )}.`
      : "No stops fit this day's budget. Raise the budget or add a day.";
  }

  const parts: string[] = [];
  const free = stops.filter((s) => s.cost.maxEur === 0 && bucketOf(s) === "activities");
  const paidSights = stops.filter(
    (s) => s.cost.maxEur > 0 && bucketOf(s) === "activities"
  );
  const meals = stops.filter((s) => bucketOf(s) === "food");
  const fares = stops.filter((s) => bucketOf(s) === "transport");

  if (free.length) parts.push(pluralise(free.length, "free sight", "free sights"));
  if (paidSights.length)
    parts.push(pluralise(paidSights.length, "paid sight", "paid sights"));
  if (meals.length) parts.push(pluralise(meals.length, "cheap meal", "cheap meals"));
  if (fares.length) parts.push(pluralise(fares.length, "transit stop", "transit stops"));

  const walkable = stops.filter((s) => s.hopKm > 0 && s.walkable).length;
  const hops = stops.filter((s) => s.hopKm > 0).length;
  // Joined with a comma rather than "+" — it describes the whole day, not
  // another item in the list of stops.
  const walkClause =
    hops > 0 && walkable === hops ? ", all within walking distance" : "";

  const money = formatRangeInline(total.minEur, total.maxEur, settings.currency);
  return `${parts.join(" + ")}${walkClause}, est. ${money} / day.`;
}

function buildTripSummary(
  days: DayPlan[],
  total: CostRange,
  settings: BudgetSettings,
  overBudget: boolean
): string {
  const stopCount = days.reduce((sum, d) => sum + d.stops.length, 0);
  const freeCount = days.reduce(
    (sum, d) => sum + d.stops.filter((s) => s.cost.maxEur === 0).length,
    0
  );
  const money = formatRangeInline(total.minEur, total.maxEur, settings.currency);
  const ceiling = totalCeilingEur(settings);
  const head = `${pluralise(stopCount, "stop", "stops")} over ${pluralise(
    days.length,
    "day",
    "days"
  )}, ${freeCount} of them free · est. ${money} total`;

  if (ceiling === null) return `${head}. Set a budget to fit the plan to it.`;
  const ceilingLabel = formatMoneyFromEur(ceiling, settings.currency);
  return overBudget
    ? `${head} — over your ${ceilingLabel} budget even after trimming.`
    : `${head}, inside your ${ceilingLabel} budget.`;
}
