"use client";

import { useEffect, useId, useState } from "react";

import type { PlannedStop } from "@/lib/budget-plan";
import type { BudgetSettings } from "@/lib/budget-plan";
import { formatRangeFromEur, fromEur, getCurrency } from "@/lib/currency";
import type { SpendEntry } from "@/lib/budget-tracking";

interface BudgetStopControlsProps {
  stop: PlannedStop;
  settings: BudgetSettings;
  done: boolean;
  logged: SpendEntry | undefined;
  onToggleDone: () => void;
  /** Amount is in the display currency; null clears the logged entry. */
  onLogSpend: (amount: number | null) => void;
  /** Read-only on a public share page. */
  readOnly?: boolean;
}

/**
 * Per-stop live tracking: tick it done, log what it actually cost.
 *
 * The input is seeded empty rather than pre-filled with the estimate — a
 * pre-filled guess would quietly become "actual spend" the moment someone
 * ticked the box without reading it.
 */
export default function BudgetStopControls({
  stop,
  settings,
  done,
  logged,
  onToggleDone,
  onLogSpend,
  readOnly = false,
}: BudgetStopControlsProps) {
  const inputId = useId();
  const meta = getCurrency(settings.currency);

  // Local draft so typing doesn't fight the parent's rounding/conversion.
  const [draft, setDraft] = useState("");

  useEffect(() => {
    setDraft(
      logged
        ? String(
            Number(fromEur(logged.amountEur, settings.currency).toFixed(meta.decimals))
          )
        : ""
    );
  }, [logged, settings.currency, meta.decimals]);

  function commit(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      onLogSpend(null);
      return;
    }
    const n = Number(trimmed);
    onLogSpend(Number.isFinite(n) && n >= 0 ? n : null);
  }

  const estimate = formatRangeFromEur(
    stop.cost.minEur,
    stop.cost.maxEur,
    settings.currency
  );

  if (readOnly) {
    return (
      <p className="mt-3 border-t border-cocoa-100 pt-3 text-[11px] text-cocoa-500">
        <span className="font-semibold uppercase tracking-widest">
          Estimated
        </span>{" "}
        <span className="text-cocoa-800">{estimate}</span>
        {stop.hopKm > 0 ? (
          <>
            <span className="mx-2 text-cocoa-300" aria-hidden="true">
              |
            </span>
            {stop.hopKm.toFixed(1)} km from the last stop
            {stop.walkable ? " · walkable" : ""}
          </>
        ) : null}
      </p>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-cocoa-100 pt-3">
      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-cocoa-700">
        <input
          type="checkbox"
          checked={done}
          onChange={onToggleDone}
          className="h-4 w-4 rounded border-cocoa-300 text-coral-500 focus:ring-coral-300"
        />
        Done
      </label>

      <span className="text-[11px] text-cocoa-500">
        est.{" "}
        <span className="font-semibold text-cocoa-800">{estimate}</span>
      </span>

      <span className="flex items-center gap-1.5">
        <label
          htmlFor={inputId}
          className="text-[11px] text-cocoa-500"
        >
          spent
        </label>
        <span className="relative inline-flex items-center">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-2 text-[11px] text-cocoa-400"
          >
            {meta.symbol}
          </span>
          <input
            id={inputId}
            type="number"
            inputMode="decimal"
            min={0}
            step={meta.decimals > 0 ? 0.1 : 1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
            }}
            placeholder="—"
            aria-label={`Actual spend at ${stop.place.name} in ${meta.code}`}
            className="w-24 rounded-md border border-cocoa-200 bg-white py-1 pl-7 pr-2 text-xs text-cocoa-800 shadow-sm placeholder:text-cocoa-300 focus:border-coral-500 focus:outline-none focus:ring-2 focus:ring-coral-200"
          />
        </span>
      </span>

      {stop.hopKm > 0 ? (
        <span className="text-[11px] text-cocoa-400">
          {stop.hopKm.toFixed(1)} km from the last stop
          {stop.walkable
            ? " · walkable"
            : ` · transport est. ${formatRangeFromEur(
                stop.transport.minEur,
                stop.transport.maxEur,
                settings.currency
              )}`}
        </span>
      ) : null}
    </div>
  );
}
