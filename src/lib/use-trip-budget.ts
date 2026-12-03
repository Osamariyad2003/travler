"use client";

/**
 * The budget tracker's state: settings, the optimized plan, and live progress.
 *
 * Persistence is localStorage, keyed by trip id — same approach as the
 * existing per-day notes in TripDetailView. That keeps the headline feature
 * free and working for signed-out visitors with zero tracking; saving to
 * Firestore (lib/saved-trips.ts) is the separate, account-bound feature.
 */

import { useCallback, useEffect, useMemo, useState } from "react";

import {
  DEFAULT_BUDGET_SETTINGS,
  optimizeToBudget,
  type BudgetPlan,
  type BudgetSettings,
} from "./budget-plan";
import {
  EMPTY_PROGRESS,
  computeBudgetStatus,
  logStopSpend,
  parseProgress,
  pruneProgress,
  toggleStopDone,
  type BudgetStatus,
  type TripProgress,
} from "./budget-tracking";
import { bucketForCategory } from "./budget";
import { isCurrencyCode, toEur } from "./currency";
import type { Place } from "./types";

const SETTINGS_PREFIX = "traveler:budget:";
const PROGRESS_PREFIX = "traveler:progress:";

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Safari private mode / quota — in-memory state still works. */
  }
}

/** Narrow persisted settings so a stale or hand-edited value can't crash us. */
function parseSettings(input: unknown, days: number): BudgetSettings {
  const fallback = { ...DEFAULT_BUDGET_SETTINGS, days };
  if (typeof input !== "object" || input === null) return fallback;
  const raw = input as Record<string, unknown>;
  const positive = (value: unknown): number | null => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return {
    currency: isCurrencyCode(raw.currency) ? raw.currency : "EUR",
    totalBudget: positive(raw.totalBudget),
    perDayBudget: positive(raw.perDayBudget),
    foodAllowancePerDay: Math.max(0, Number(raw.foodAllowancePerDay) || 0),
    days,
  };
}

export interface UseTripBudgetOptions {
  /** Stable id to key persistence by — the template id works well. */
  tripKey: string;
  /** Every candidate stop for the city. */
  candidates: Place[];
  /** Number of days the trip covers. */
  days: number;
  /** Currency hint from the city record, when it's a real ISO code. */
  preferredCurrency?: string;
}

export interface UseTripBudgetResult {
  settings: BudgetSettings;
  updateSettings: (patch: Partial<BudgetSettings>) => void;
  resetBudget: () => void;
  /** True once a total or per-day budget has been set. */
  budgetActive: boolean;
  plan: BudgetPlan;
  progress: TripProgress;
  status: BudgetStatus;
  toggleDone: (stopId: string) => void;
  /** Amount is in the user's display currency; null clears the entry. */
  setSpend: (stop: Place, amount: number | null) => void;
  /** False until localStorage has been read, so the UI can avoid a flash. */
  hydrated: boolean;
}

export function useTripBudget({
  tripKey,
  candidates,
  days,
  preferredCurrency,
}: UseTripBudgetOptions): UseTripBudgetResult {
  const settingsKey = `${SETTINGS_PREFIX}${tripKey}`;
  const progressKey = `${PROGRESS_PREFIX}${tripKey}`;

  const [settings, setSettings] = useState<BudgetSettings>(() => ({
    ...DEFAULT_BUDGET_SETTINGS,
    currency: isCurrencyCode(preferredCurrency) ? preferredCurrency : "EUR",
    days,
  }));
  const [progress, setProgress] = useState<TripProgress>(EMPTY_PROGRESS);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate from storage after mount — never during render, so server and
  // client markup match.
  useEffect(() => {
    const storedSettings = readJson<unknown>(settingsKey);
    setSettings(
      storedSettings
        ? parseSettings(storedSettings, days)
        : {
            ...DEFAULT_BUDGET_SETTINGS,
            currency: isCurrencyCode(preferredCurrency)
              ? preferredCurrency
              : "EUR",
            days,
          }
    );
    setProgress(parseProgress(readJson<unknown>(progressKey)));
    setHydrated(true);
  }, [settingsKey, progressKey, days, preferredCurrency]);

  // Keep `days` in step if the caller's trip length changes.
  useEffect(() => {
    setSettings((prev) => (prev.days === days ? prev : { ...prev, days }));
  }, [days]);

  // Persist in effects rather than inside the state updaters: React may call
  // an updater more than once (StrictMode does in development), and a writer
  // that runs as a side effect of rendering is a bug waiting to happen.
  // Gated on `hydrated` so the initial defaults can't overwrite stored values
  // before they've been read.
  useEffect(() => {
    if (!hydrated) return;
    writeJson(settingsKey, settings);
  }, [hydrated, settingsKey, settings]);

  useEffect(() => {
    if (!hydrated) return;
    writeJson(progressKey, progress);
  }, [hydrated, progressKey, progress]);

  const updateSettings = useCallback((patch: Partial<BudgetSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetBudget = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      totalBudget: null,
      perDayBudget: null,
      foodAllowancePerDay: 0,
    }));
  }, []);

  const plan = useMemo(
    () => optimizeToBudget({ candidates, settings }),
    [candidates, settings]
  );

  // Progress for stops the optimizer has since dropped would quietly inflate
  // "spent", so it's pruned out of the figures (kept in storage in case the
  // stop comes back when the budget is raised).
  const plannedIds = useMemo(
    () =>
      new Set(plan.days.flatMap((day) => day.stops.map((s) => s.place.id))),
    [plan]
  );
  const effectiveProgress = useMemo(
    () => pruneProgress(progress, plannedIds),
    [progress, plannedIds]
  );

  const status = useMemo(
    () => computeBudgetStatus(plan, effectiveProgress, settings),
    [plan, effectiveProgress, settings]
  );

  const toggleDone = useCallback((stopId: string) => {
    setProgress((prev) => toggleStopDone(prev, stopId));
  }, []);

  const setSpend = useCallback(
    (stop: Place, amount: number | null) => {
      const amountEur =
        amount === null || !Number.isFinite(amount)
          ? null
          : toEur(amount, settings.currency);
      setProgress((prev) =>
        logStopSpend(prev, stop.id, amountEur, bucketForCategory(stop.category))
      );
    },
    [settings.currency]
  );

  const budgetActive = Boolean(
    (settings.totalBudget && settings.totalBudget > 0) ||
      (settings.perDayBudget && settings.perDayBudget > 0)
  );

  return {
    settings,
    updateSettings,
    resetBudget,
    budgetActive,
    plan,
    progress: effectiveProgress,
    status,
    toggleDone,
    setSpend,
    hydrated,
  };
}
