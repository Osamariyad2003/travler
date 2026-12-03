"use client";

import type { BudgetSettings, DayPlan } from "@/lib/budget-plan";
import type { TripProgress } from "@/lib/budget-tracking";
import { formatRangeFromEur } from "@/lib/currency";
import type { Place } from "@/lib/types";
import TripCheckpoint from "@/components/templates/TripCheckpoint";

import BudgetStopControls from "./BudgetStopControls";

interface BudgetDayPlanProps {
  day: DayPlan;
  settings: BudgetSettings;
  progress: TripProgress;
  onToggleDone: (stopId: string) => void;
  onLogSpend: (stop: Place, amount: number | null) => void;
  readOnly?: boolean;
}

/**
 * One day of the budget-fitted plan: the explainable "why this fits" line,
 * then the stops with their live tracking controls.
 */
export default function BudgetDayPlan({
  day,
  settings,
  progress,
  onToggleDone,
  onLogSpend,
  readOnly = false,
}: BudgetDayPlanProps) {
  const done = new Set(progress.completedStopIds);
  const range = (min: number, max: number) =>
    formatRangeFromEur(min, max, settings.currency);

  return (
    <div className="space-y-4">
      <div
        className={`rounded-2xl border px-4 py-3 ${
          day.overBudget
            ? "border-amber-200 bg-amber-50"
            : "border-emerald-100 bg-emerald-50/60"
        }`}
      >
        <p className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500">
          Why this fits
        </p>
        <p className="mt-1 text-sm font-semibold text-cocoa-800">{day.reason}</p>
        <p className="mt-1.5 text-[11px] text-cocoa-500">
          Activities {range(day.activities.minEur, day.activities.maxEur)} · Food{" "}
          {range(day.food.minEur, day.food.maxEur)} · Transport{" "}
          {range(day.transport.minEur, day.transport.maxEur)}
        </p>
      </div>

      {day.stops.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-cocoa-200 bg-coral-50 p-4 text-sm text-cocoa-600">
          Nothing fits this day inside the budget. Raise the ceiling, drop the
          food allowance, or spread the trip over more days.
        </p>
      ) : (
        <ol className="space-y-3">
          {day.stops.map((stop, idx) => (
            <TripCheckpoint
              key={stop.place.id}
              idx={idx}
              activity={stop.place.name}
              matchedPlace={stop.place}
              costLabel={range(stop.cost.minEur, stop.cost.maxEur)}
              done={done.has(stop.place.id)}
              footer={
                <BudgetStopControls
                  stop={stop}
                  settings={settings}
                  done={done.has(stop.place.id)}
                  logged={progress.spendByStopId[stop.place.id]}
                  onToggleDone={() => onToggleDone(stop.place.id)}
                  onLogSpend={(amount) => onLogSpend(stop.place, amount)}
                  readOnly={readOnly}
                />
              }
            />
          ))}
        </ol>
      )}
    </div>
  );
}
