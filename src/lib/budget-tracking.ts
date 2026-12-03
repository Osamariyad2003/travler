/**
 * Live budget tracking — which stops are done, what was actually spent, and
 * the planned-vs-spent-vs-remaining maths behind the budget meter.
 *
 * All stored amounts are EUR, like the rest of the budget engine. Spend the
 * user types is converted at the edge using the clearly-approximate bundled
 * rates in lib/currency.ts.
 */

import {
  addRanges,
  bucketForCategory,
  midpoint,
  type CostBucket,
  type CostRange,
  ZERO_RANGE,
} from "./budget";
import {
  totalCeilingEur,
  type BudgetPlan,
  type BudgetSettings,
} from "./budget-plan";

/** One logged expense against a stop. */
export interface SpendEntry {
  /** Amount actually spent, in EUR. */
  amountEur: number;
  /** Which bucket it counts towards. Defaults to the stop's own bucket. */
  bucket: CostBucket;
  /** When it was logged (ms epoch) — shown as a date only. */
  loggedAt: number;
}

/** Per-trip live state: completion ticks + logged spend, keyed by place id. */
export interface TripProgress {
  /** Place ids the traveller has marked done. */
  completedStopIds: string[];
  /** Logged spend per place id. One entry per stop; re-logging overwrites. */
  spendByStopId: Record<string, SpendEntry>;
}

export const EMPTY_PROGRESS: TripProgress = {
  completedStopIds: [],
  spendByStopId: {},
};

export interface BucketTotals {
  activities: number;
  food: number;
  transport: number;
}

const EMPTY_BUCKETS: BucketTotals = { activities: 0, food: 0, transport: 0 };

export interface BudgetStatus {
  /** Planned estimate for the whole trip (a range). */
  planned: CostRange;
  /** Planned estimate per bucket. */
  plannedByBucket: Record<CostBucket, CostRange>;
  /** Actual logged spend so far, EUR. */
  spentEur: number;
  /** Actual logged spend per bucket, EUR. */
  spentByBucket: BucketTotals;
  /** Trip budget ceiling in EUR, or null when the user set none. */
  budgetEur: number | null;
  /** Budget minus logged spend. Null without a budget. Can go negative. */
  remainingEur: number | null;
  /**
   * Projected trip total: what's been logged, plus the midpoint estimate of
   * every stop not yet completed. The honest "where will I land" figure.
   */
  projectedEur: number;
  /** Projected total as a range, for display. */
  projected: CostRange;
  /** Stops marked done / total planned stops. */
  completedCount: number;
  plannedStopCount: number;
  /** True when logged spend alone has passed the budget. */
  overSpent: boolean;
  /** True when the projection lands over the budget (warning, not error). */
  projectedOver: boolean;
  /** 0–1 fill fraction for the meter, clamped. */
  spentFraction: number;
  plannedFraction: number;
}

/**
 * Fold the plan and the live progress into everything the meter needs.
 *
 * Projection rule: a completed stop contributes its LOGGED amount (or its
 * estimate midpoint when the traveller ticked it without logging anything);
 * an incomplete stop contributes its estimate. Logged spend on a stop that
 * isn't ticked still counts as spent — people pay before they tick.
 */
export function computeBudgetStatus(
  plan: BudgetPlan,
  progress: TripProgress,
  settings: BudgetSettings
): BudgetStatus {
  const completed = new Set(progress.completedStopIds);
  const budgetEur = totalCeilingEur(settings);

  const plannedByBucket: Record<CostBucket, CostRange> = {
    activities: plan.activities,
    food: plan.food,
    transport: plan.transport,
  };

  const spentByBucket: BucketTotals = { ...EMPTY_BUCKETS };
  let spentEur = 0;
  for (const entry of Object.values(progress.spendByStopId)) {
    if (!entry || !Number.isFinite(entry.amountEur)) continue;
    spentEur += entry.amountEur;
    spentByBucket[entry.bucket] += entry.amountEur;
  }

  // Projection walks the plan so transport and the food allowance are
  // included, not just the stops themselves.
  let projectedMin = 0;
  let projectedMax = 0;
  let plannedStopCount = 0;
  let completedCount = 0;

  for (const day of plan.days) {
    // The food allowance is a flat per-day figure, not tied to a stop, so it
    // always lands in the projection.
    const allowance = allowanceForDay(day);
    projectedMin += allowance.minEur;
    projectedMax += allowance.maxEur;

    for (const stop of day.stops) {
      plannedStopCount += 1;
      const logged = progress.spendByStopId[stop.place.id];
      const isDone = completed.has(stop.place.id);
      if (isDone) completedCount += 1;

      if (logged && Number.isFinite(logged.amountEur)) {
        // Known actual — no range left to show.
        projectedMin += logged.amountEur;
        projectedMax += logged.amountEur;
      } else if (isDone) {
        // Ticked but nothing logged: assume the midpoint happened.
        const mid = midpoint(stop.cost);
        projectedMin += mid;
        projectedMax += mid;
      } else {
        projectedMin += stop.cost.minEur;
        projectedMax += stop.cost.maxEur;
      }

      // Transport to reach the stop is estimated either way — we never ask
      // the traveller to log every bus fare.
      projectedMin += stop.transport.minEur;
      projectedMax += stop.transport.maxEur;
    }
  }

  const projected: CostRange = { minEur: projectedMin, maxEur: projectedMax };
  const projectedEur = midpoint(projected);
  const remainingEur = budgetEur === null ? null : budgetEur - spentEur;

  return {
    planned: plan.total,
    plannedByBucket,
    spentEur,
    spentByBucket,
    budgetEur,
    remainingEur,
    projectedEur,
    projected,
    completedCount,
    plannedStopCount,
    overSpent: budgetEur !== null && spentEur > budgetEur + 0.001,
    projectedOver: budgetEur !== null && projectedEur > budgetEur + 0.001,
    spentFraction: fraction(spentEur, budgetEur),
    plannedFraction: fraction(midpoint(plan.total), budgetEur),
  };
}

/**
 * Recover the flat food allowance baked into a day's food range by removing
 * the stops' own food costs. Keeps the projection consistent with the plan
 * without threading the allowance through every call site.
 */
function allowanceForDay(day: BudgetPlan["days"][number]): CostRange {
  const stopFood = addRanges(
    ...day.stops
      .filter((s) => bucketForCategory(s.place.category) === "food")
      .map((s) => s.cost),
    ZERO_RANGE
  );
  return {
    minEur: Math.max(0, day.food.minEur - stopFood.minEur),
    maxEur: Math.max(0, day.food.maxEur - stopFood.maxEur),
  };
}

function fraction(value: number, ceiling: number | null): number {
  if (ceiling === null || ceiling <= 0) return 0;
  return Math.max(0, Math.min(1, value / ceiling));
}

// ─────────────────────────────────────────────────────────────────────────────
// Progress mutation helpers (pure — callers persist the result)
// ─────────────────────────────────────────────────────────────────────────────

export function toggleStopDone(
  progress: TripProgress,
  stopId: string
): TripProgress {
  const done = new Set(progress.completedStopIds);
  if (done.has(stopId)) done.delete(stopId);
  else done.add(stopId);
  return { ...progress, completedStopIds: [...done] };
}

export function logStopSpend(
  progress: TripProgress,
  stopId: string,
  amountEur: number | null,
  bucket: CostBucket
): TripProgress {
  const next = { ...progress.spendByStopId };
  if (amountEur === null || !Number.isFinite(amountEur)) {
    delete next[stopId];
  } else {
    next[stopId] = { amountEur, bucket, loggedAt: Date.now() };
  }
  return { ...progress, spendByStopId: next };
}

/** Drop progress for stops that are no longer in the plan. */
export function pruneProgress(
  progress: TripProgress,
  validStopIds: Set<string>
): TripProgress {
  return {
    completedStopIds: progress.completedStopIds.filter((id) =>
      validStopIds.has(id)
    ),
    spendByStopId: Object.fromEntries(
      Object.entries(progress.spendByStopId).filter(([id]) =>
        validStopIds.has(id)
      )
    ),
  };
}

/** Narrow unknown (localStorage / Firestore) data into a TripProgress. */
export function parseProgress(input: unknown): TripProgress {
  if (typeof input !== "object" || input === null) return EMPTY_PROGRESS;
  const raw = input as Record<string, unknown>;
  const completedStopIds = Array.isArray(raw.completedStopIds)
    ? raw.completedStopIds.filter((id): id is string => typeof id === "string")
    : [];
  const spendByStopId: Record<string, SpendEntry> = {};
  if (typeof raw.spendByStopId === "object" && raw.spendByStopId !== null) {
    for (const [id, value] of Object.entries(
      raw.spendByStopId as Record<string, unknown>
    )) {
      if (typeof value !== "object" || value === null) continue;
      const entry = value as Record<string, unknown>;
      const amountEur = Number(entry.amountEur);
      if (!Number.isFinite(amountEur)) continue;
      const bucket = entry.bucket;
      spendByStopId[id] = {
        amountEur,
        bucket:
          bucket === "food" || bucket === "transport" || bucket === "activities"
            ? bucket
            : "activities",
        loggedAt: Number(entry.loggedAt) || Date.now(),
      };
    }
  }
  return { completedStopIds, spendByStopId };
}
