"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import BudgetDayPlan from "@/components/budget/BudgetDayPlan";
import TripDayMapWrapper from "@/components/templates/TripDayMapWrapper";
import { optimizeToBudget, totalCeilingEur } from "@/lib/budget-plan";
import { EMPTY_PROGRESS, computeBudgetStatus } from "@/lib/budget-tracking";
import {
  RATES_DISCLAIMER,
  formatMoneyFromEur,
  formatRangeFromEur,
} from "@/lib/currency";
import type { SharedTrip } from "@/lib/saved-trips";

/**
 * The public, read-only trip page a share link opens.
 *
 * Deliberately inert: no spend inputs, no done ticks, nothing writes. It
 * renders only what the public `sharedTrips` document holds — the itinerary,
 * the budget estimate, and the map — never the owner's identity or what they
 * personally logged.
 */
export default function SharedTripView({ trip }: { trip: SharedTrip }) {
  const { plan, status } = useMemo(() => {
    const candidates = trip.itinerary.flatMap((d) => d.stops);
    const built = optimizeToBudget({ candidates, settings: trip.settings });
    return {
      plan: built,
      status: computeBudgetStatus(built, EMPTY_PROGRESS, trip.settings),
    };
  }, [trip]);

  const [activeDay, setActiveDay] = useState(0);
  const mapStops = (plan.days[activeDay]?.stops ?? []).map((s) => s.place);
  const ceiling = totalCeilingEur(trip.settings);
  const range = (min: number, max: number) =>
    formatRangeFromEur(min, max, trip.settings.currency);

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-coral-600">
          Shared trip · read only
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-cocoa-800 sm:text-4xl">
          {trip.name}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-cocoa-500">
          <span>
            {trip.city?.name}
            {trip.city?.country ? `, ${trip.city.country}` : ""}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {trip.days} day{trip.days === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-coral-600">
            Est. {range(plan.total.minEur, plan.total.maxEur)} total
          </span>
        </p>
      </header>

      {/* Budget summary */}
      <section className="mb-6 rounded-3xl border border-cocoa-100 bg-coral-50 p-5">
        <h2 className="font-display text-lg font-bold text-cocoa-800">
          Budget summary
        </h2>
        <p className="mt-1 text-sm text-cocoa-700">{plan.summary}</p>
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ceiling === null
              ? null
              : {
                  label: "Budget",
                  value: formatMoneyFromEur(ceiling, trip.settings.currency),
                },
            {
              label: "Activities (est.)",
              value: range(plan.activities.minEur, plan.activities.maxEur),
            },
            { label: "Food (est.)", value: range(plan.food.minEur, plan.food.maxEur) },
            {
              label: "Transport (est.)",
              value: range(plan.transport.minEur, plan.transport.maxEur),
            },
            {
              label: "Projected total",
              value: range(status.projected.minEur, status.projected.maxEur),
            },
          ]
            .filter((row): row is { label: string; value: string } => row !== null)
            .slice(0, 4)
            .map((row) => (
              <div key={row.label} className="rounded-2xl bg-white px-3 py-2.5">
                <dt className="text-[10px] font-semibold uppercase tracking-widest text-cocoa-500">
                  {row.label}
                </dt>
                <dd className="mt-0.5 font-display text-base font-bold text-cocoa-800">
                  {row.value}
                </dd>
              </div>
            ))}
        </dl>
        <p className="mt-4 text-[11px] leading-relaxed text-cocoa-500">
          Estimates shown as ranges, derived from OpenStreetMap categories —
          not quoted prices. {RATES_DISCLAIMER}
        </p>
      </section>

      {/* Day tabs */}
      <nav
        className="mb-6 flex flex-wrap items-center gap-2 border-b border-cocoa-100 pb-3"
        aria-label="Trip days"
      >
        {plan.days.map((day, idx) => (
          <button
            key={day.day}
            type="button"
            onClick={() => setActiveDay(idx)}
            aria-pressed={activeDay === idx}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${
              activeDay === idx
                ? "bg-cocoa-800 text-white"
                : "border border-cocoa-200 bg-white text-cocoa-700 hover:border-coral-300 hover:text-coral-600"
            }`}
          >
            Day {day.day}
          </button>
        ))}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="space-y-5">
          {plan.days[activeDay] ? (
            <BudgetDayPlan
              day={plan.days[activeDay]}
              settings={trip.settings}
              progress={EMPTY_PROGRESS}
              onToggleDone={() => undefined}
              onLogSpend={() => undefined}
              readOnly
            />
          ) : null}

          {trip.tips.length > 0 ? (
            <article className="rounded-2xl bg-cocoa-800 p-4 text-xs text-coral-100">
              <p className="font-semibold uppercase tracking-widest text-coral-200">
                Local tips
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {trip.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </article>
          ) : null}

          <p className="text-xs text-cocoa-500">
            Planned with{" "}
            <Link
              href="/templates"
              className="font-semibold text-coral-600 hover:underline"
            >
              Traveler
            </Link>{" "}
            — free, open-source budget trip planning on OpenStreetMap data.
          </p>
        </section>

        <aside className="relative h-[560px] min-h-[420px] overflow-hidden rounded-3xl bg-coral-50 shadow-card ring-1 ring-cocoa-100 lg:sticky lg:top-24 lg:self-start">
          {trip.city ? (
            <TripDayMapWrapper city={trip.city} stops={mapStops} />
          ) : null}
          {mapStops.length === 0 ? (
            <p className="absolute bottom-3 left-3 right-3 rounded bg-white/95 px-3 py-2 text-[11px] text-cocoa-600 shadow">
              No stops on this day.
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
