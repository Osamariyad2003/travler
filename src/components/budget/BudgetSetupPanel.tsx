"use client";

import { useId } from "react";

import type { BudgetSettings } from "@/lib/budget-plan";
import { CURRENCIES, RATES_DISCLAIMER, getCurrency } from "@/lib/currency";

interface BudgetSetupPanelProps {
  settings: BudgetSettings;
  onChange: (patch: Partial<BudgetSettings>) => void;
  onReset: () => void;
  budgetActive: boolean;
}

/** Quick-pick totals, in the user's currency, as a share of a day's spend. */
const PRESET_PER_DAY = [15, 25, 40, 60];

/**
 * Budget setup: a total and/or per-day ceiling, the display currency, and an
 * optional daily food allowance. Everything here feeds the optimizer, so the
 * itinerary reshapes as soon as a figure changes.
 */
export default function BudgetSetupPanel({
  settings,
  onChange,
  onReset,
  budgetActive,
}: BudgetSetupPanelProps) {
  const totalId = useId();
  const perDayId = useId();
  const foodId = useId();
  const currencyId = useId();
  const meta = getCurrency(settings.currency);

  function numberOrNull(value: string): number | null {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  }

  return (
    <section
      aria-labelledby={`${totalId}-heading`}
      className="rounded-3xl border border-cocoa-100 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3
          id={`${totalId}-heading`}
          className="font-display text-lg font-bold text-cocoa-800"
        >
          Your budget
        </h3>
        {budgetActive ? (
          <button
            type="button"
            onClick={onReset}
            className="text-xs font-semibold text-coral-600 hover:underline"
          >
            Clear budget
          </button>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-cocoa-500">
        Set a ceiling and the plan rebuilds to fit it. Set either figure — we
        derive the other from your trip length.
      </p>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={currencyId}
            className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500"
          >
            Currency
          </label>
          <select
            id={currencyId}
            value={settings.currency}
            onChange={(e) =>
              onChange({ currency: e.target.value as BudgetSettings["currency"] })
            }
            className="form-input"
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={foodId}
            className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500"
          >
            Food allowance / day ({meta.symbol})
          </label>
          <input
            id={foodId}
            type="number"
            inputMode="decimal"
            min={0}
            step={1}
            value={settings.foodAllowancePerDay || ""}
            placeholder="optional"
            onChange={(e) =>
              onChange({
                foodAllowancePerDay: Math.max(0, Number(e.target.value) || 0),
              })
            }
            className="form-input"
          />
        </div>

        <div>
          <label
            htmlFor={totalId}
            className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500"
          >
            Whole trip ({meta.symbol})
          </label>
          <input
            id={totalId}
            type="number"
            inputMode="decimal"
            min={0}
            step={5}
            value={settings.totalBudget ?? ""}
            placeholder="e.g. 120"
            onChange={(e) =>
              onChange({
                totalBudget: numberOrNull(e.target.value),
                // The two fields are alternatives; keeping both would make
                // "which one wins" invisible to the user.
                perDayBudget: null,
              })
            }
            className="form-input"
          />
        </div>

        <div>
          <label
            htmlFor={perDayId}
            className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500"
          >
            Per day ({meta.symbol})
          </label>
          <input
            id={perDayId}
            type="number"
            inputMode="decimal"
            min={0}
            step={5}
            value={settings.perDayBudget ?? ""}
            placeholder="e.g. 30"
            onChange={(e) =>
              onChange({
                perDayBudget: numberOrNull(e.target.value),
                totalBudget: null,
              })
            }
            className="form-input"
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500">
          Quick pick / day
        </span>
        {PRESET_PER_DAY.map((amount) => {
          const active = settings.perDayBudget === amount;
          return (
            <button
              key={amount}
              type="button"
              onClick={() =>
                onChange({ perDayBudget: amount, totalBudget: null })
              }
              aria-pressed={active}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                active
                  ? "bg-cocoa-800 text-white"
                  : "border border-cocoa-200 bg-white text-cocoa-700 hover:border-coral-300 hover:text-coral-600"
              }`}
            >
              {meta.symbol}
              {amount}
            </button>
          );
        })}
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-cocoa-400">
        {RATES_DISCLAIMER}
      </p>
    </section>
  );
}
