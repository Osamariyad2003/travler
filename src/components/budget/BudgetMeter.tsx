"use client";

import { midpoint } from "@/lib/budget";
import type { BudgetPlan, BudgetSettings } from "@/lib/budget-plan";
import type { BudgetStatus } from "@/lib/budget-tracking";
import {
  formatMoneyFromEur,
  formatRangeFromEur,
  getCurrency,
} from "@/lib/currency";

interface BudgetMeterProps {
  plan: BudgetPlan;
  status: BudgetStatus;
  settings: BudgetSettings;
}

const BUCKET_COLOR: Record<string, string> = {
  Activities: "#10b981",
  Food: "#f59e0b",
  Transport: "#3b82f6",
};

/**
 * Planned vs spent vs remaining, a category breakdown, and the projected
 * trip total. Every planned figure is a range and labelled "est." — only
 * logged spend is ever shown as an exact number, because only it is one.
 */
export default function BudgetMeter({
  plan,
  status,
  settings,
}: BudgetMeterProps) {
  const money = (eur: number) => formatMoneyFromEur(eur, settings.currency);
  const range = (min: number, max: number) =>
    formatRangeFromEur(min, max, settings.currency);
  const meta = getCurrency(settings.currency);

  const hasBudget = status.budgetEur !== null;
  const overBy =
    status.remainingEur !== null && status.remainingEur < 0
      ? Math.abs(status.remainingEur)
      : 0;

  const buckets = [
    { label: "Activities", range: plan.activities, spent: status.spentByBucket.activities },
    { label: "Food", range: plan.food, spent: status.spentByBucket.food },
    { label: "Transport", range: plan.transport, spent: status.spentByBucket.transport },
  ];
  const bucketMax = Math.max(
    1,
    ...buckets.map((b) => Math.max(midpoint(b.range), b.spent))
  );

  return (
    <section
      aria-label="Budget tracker"
      className="rounded-3xl border border-cocoa-100 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-cocoa-800">
          Budget meter
        </h3>
        <p className="text-xs text-cocoa-500">
          {status.completedCount} of {status.plannedStopCount} stops done
        </p>
      </div>

      {/* ── Over-budget warnings ─────────────────────────────────────────── */}
      {status.overSpent ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-800"
        >
          Over budget by {money(overBy)} — your logged spend has passed the{" "}
          {money(status.budgetEur ?? 0)} ceiling.
        </p>
      ) : status.projectedOver ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
        >
          Heading over budget — at this rate you&apos;ll finish around{" "}
          {money(status.projectedEur)}, past your {money(status.budgetEur ?? 0)}{" "}
          ceiling.
        </p>
      ) : plan.overBudget ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
        >
          Even the leanest plan we can build from these stops is over your
          budget. Try more days, a higher ceiling, or a lower food allowance.
        </p>
      ) : null}

      {/* ── The bar: planned marker over a spent fill ────────────────────── */}
      {hasBudget ? (
        <div className="mt-4">
          <div
            className="relative h-3 w-full overflow-hidden rounded-full bg-cocoa-100"
            role="img"
            aria-label={`Spent ${money(status.spentEur)} of ${money(
              status.budgetEur ?? 0
            )}`}
          >
            <div
              className={`h-full rounded-full transition-all ${
                status.overSpent ? "bg-red-500" : "bg-coral-500"
              }`}
              style={{ width: `${status.spentFraction * 100}%` }}
            />
            {/* Where the plan's own estimate sits on the same scale. */}
            <span
              aria-hidden="true"
              title="Planned estimate"
              className="absolute top-0 h-full w-0.5 bg-cocoa-800"
              style={{ left: `${Math.min(99.5, status.plannedFraction * 100)}%` }}
            />
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-cocoa-500">
            <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-coral-500" />
            spent
            <span aria-hidden="true" className="ml-2 inline-block h-2 w-0.5 bg-cocoa-800" />
            planned estimate
          </p>
        </div>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-cocoa-200 bg-coral-50 px-3 py-2 text-xs text-cocoa-600">
          No budget set yet — the figures below are the plan&apos;s own
          estimate. Set a ceiling above to fit the itinerary to it.
        </p>
      )}

      {/* ── Headline numbers ─────────────────────────────────────────────── */}
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure
          label="Planned (est.)"
          value={range(plan.total.minEur, plan.total.maxEur)}
        />
        <Figure label="Spent" value={money(status.spentEur)} exact />
        <Figure
          label="Remaining"
          value={
            status.remainingEur === null ? "—" : money(status.remainingEur)
          }
          tone={
            status.remainingEur !== null && status.remainingEur < 0
              ? "bad"
              : "good"
          }
        />
        <Figure
          label="Projected total"
          value={range(status.projected.minEur, status.projected.maxEur)}
          tone={status.projectedOver ? "bad" : undefined}
        />
      </dl>

      {/* ── Category breakdown ───────────────────────────────────────────── */}
      <div className="mt-5">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500">
          Breakdown
        </p>
        <ul className="mt-2 space-y-2.5">
          {buckets.map((bucket) => (
            <li key={bucket.label}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-semibold text-cocoa-700">
                  {bucket.label}
                </span>
                <span className="text-cocoa-500">
                  est. {range(bucket.range.minEur, bucket.range.maxEur)}
                  {bucket.spent > 0 ? (
                    <>
                      {" "}
                      ·{" "}
                      <span className="font-semibold text-cocoa-800">
                        {money(bucket.spent)} logged
                      </span>
                    </>
                  ) : null}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-cocoa-100">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(midpoint(bucket.range) / bucketMax) * 100}%`,
                    backgroundColor: BUCKET_COLOR[bucket.label],
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-cocoa-400">
        Costs are estimates shown as ranges in {meta.code}, derived from
        OpenStreetMap categories — not quoted prices. Only “spent” is an
        actual figure, because only you logged it.
      </p>
    </section>
  );
}

function Figure({
  label,
  value,
  tone,
  exact,
}: {
  label: string;
  value: string;
  tone?: "good" | "bad";
  exact?: boolean;
}) {
  const color =
    tone === "bad"
      ? "text-red-700"
      : tone === "good"
        ? "text-emerald-700"
        : "text-cocoa-800";
  return (
    <div className="rounded-2xl bg-coral-50 px-3 py-2.5">
      <dt className="text-[10px] font-semibold uppercase tracking-widest text-cocoa-500">
        {label}
      </dt>
      <dd className={`mt-0.5 font-display text-base font-bold ${color}`}>
        {value}
      </dd>
      {exact ? null : (
        <dd className="text-[10px] text-cocoa-400">estimated</dd>
      )}
    </div>
  );
}
