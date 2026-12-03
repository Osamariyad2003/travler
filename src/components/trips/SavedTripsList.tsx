"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuthUser } from "@/lib/auth-client";
import { midpoint } from "@/lib/budget";
import { optimizeToBudget, totalCeilingEur } from "@/lib/budget-plan";
import { computeBudgetStatus } from "@/lib/budget-tracking";
import { formatMoneyFromEur, formatRangeFromEur } from "@/lib/currency";
import {
  FREE_SAVED_TRIP_LIMIT,
  useProStatus,
  type ProFeature,
} from "@/lib/pro";
import {
  deleteTrip,
  listTrips,
  shareTrip,
  shareUrlFor,
  unshareTrip,
  type SavedTrip,
} from "@/lib/saved-trips";
import { exportTripPdf } from "@/lib/trip-pdf";
import UpgradeModal from "@/components/pro/UpgradeModal";

/**
 * The saved-trips list under "Trips".
 *
 * Each saved trip is re-planned from its own embedded stops, so the budget
 * figures and the explainable per-day reasons shown here are the same ones
 * the detail view and the PDF produce — no second cost model to drift.
 */
export default function SavedTripsList() {
  const { user, loading: authLoading } = useAuthUser();
  const { isPro } = useProStatus();

  const [trips, setTrips] = useState<SavedTrip[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gate, setGate] = useState<ProFeature | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setTrips(null);
      return;
    }
    setTrips(await listTrips(user.uid));
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Rebuild the plan + live status for a saved trip from its own stops. */
  function replan(trip: SavedTrip) {
    const candidates = trip.itinerary.flatMap((d) => d.stops);
    const plan = optimizeToBudget({ candidates, settings: trip.settings });
    const status = computeBudgetStatus(plan, trip.progress, trip.settings);
    return { plan, status };
  }

  async function handleShare(trip: SavedTrip) {
    if (!isPro) {
      setGate("share-link");
      return;
    }
    setBusyId(trip.id);
    setNotice(null);
    const result = await shareTrip({
      id: trip.id,
      ownerId: trip.ownerId,
      name: trip.name,
      city: trip.city,
      days: trip.days,
      travelStyle: trip.travelStyle,
      itinerary: trip.itinerary,
      settings: trip.settings,
      progress: trip.progress,
      tips: trip.tips,
    });
    setBusyId(null);
    if (!result.ok) {
      setNotice(result.error);
      return;
    }
    const url = shareUrlFor(result.shareId);
    try {
      await navigator.clipboard.writeText(url);
      setNotice(`Public link copied: ${url}`);
    } catch {
      setNotice(`Public link ready: ${url}`);
    }
    void refresh();
  }

  async function handleUnshare(trip: SavedTrip) {
    if (!trip.shareId) return;
    setBusyId(trip.id);
    await unshareTrip(trip.id, trip.shareId);
    setBusyId(null);
    setNotice("Public link revoked.");
    void refresh();
  }

  async function handlePdf(trip: SavedTrip) {
    if (!isPro) {
      setGate("pdf-export");
      return;
    }
    setBusyId(trip.id);
    setNotice(null);
    try {
      const { plan, status } = replan(trip);
      await exportTripPdf({
        tripName: trip.name,
        city: trip.city,
        plan,
        settings: trip.settings,
        status,
        tips: trip.tips,
        shareUrl: trip.shareId ? shareUrlFor(trip.shareId) : null,
      });
    } catch (err) {
      setNotice(
        err instanceof Error ? `PDF export failed: ${err.message}` : "PDF export failed."
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(trip: SavedTrip) {
    setBusyId(trip.id);
    const result = await deleteTrip(trip);
    setBusyId(null);
    if (!result.ok) {
      setNotice(result.error ?? "Could not delete the trip.");
      return;
    }
    setNotice(`Deleted “${trip.name}”.`);
    void refresh();
  }

  if (authLoading) {
    return (
      <p className="rounded-3xl border border-dashed border-cocoa-200 bg-coral-50 p-6 text-sm text-cocoa-600">
        Checking your account…
      </p>
    );
  }

  if (!user) {
    return (
      <div className="rounded-3xl border border-dashed border-cocoa-200 bg-coral-50 p-6">
        <p className="text-sm text-cocoa-700">
          Saved trips live in your account.{" "}
          <Link
            href="/login"
            className="font-semibold text-coral-600 hover:underline"
          >
            Sign in
          </Link>{" "}
          to see them here.
        </p>
        <p className="mt-2 text-xs text-cocoa-500">
          The budget tracker itself is free and needs no account — it saves in
          your browser.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-xs text-cocoa-500">
        {isPro
          ? "Pro: unlimited saved trips, PDF export and public share links."
          : `Free tier: ${trips?.length ?? 0} of ${FREE_SAVED_TRIP_LIMIT} saved trips. PDF export and share links are Pro.`}
      </p>

      {notice ? (
        <p
          role="status"
          className="break-words rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800"
        >
          {notice}
        </p>
      ) : null}

      {trips === null ? (
        <p className="text-sm text-cocoa-500">Loading your trips…</p>
      ) : trips.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-cocoa-200 bg-coral-50 p-6">
          <p className="text-sm text-cocoa-700">No saved trips yet.</p>
          <Link
            href="/templates"
            className="mt-3 inline-flex btn-primary !px-4 !py-2 text-xs"
          >
            Plan a trip →
          </Link>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {trips.map((trip) => {
            const { plan, status } = replan(trip);
            const ceiling = totalCeilingEur(trip.settings);
            const stopCount = trip.itinerary.reduce(
              (sum, d) => sum + d.stops.length,
              0
            );
            return (
              <li
                key={trip.id}
                className="flex flex-col rounded-3xl border border-cocoa-100 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-lg font-bold leading-snug text-cocoa-800">
                      {trip.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-cocoa-500">
                      {trip.city?.name ?? "—"}
                      {trip.city?.country ? `, ${trip.city.country}` : ""} ·{" "}
                      {trip.days} day{trip.days === 1 ? "" : "s"} · {stopCount}{" "}
                      stop{stopCount === 1 ? "" : "s"}
                    </p>
                  </div>
                  {trip.shareId ? (
                    <span className="flex-shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                      Shared
                    </span>
                  ) : null}
                </div>

                <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-coral-50 px-2 py-1.5">
                    <dt className="text-[9px] font-semibold uppercase tracking-widest text-cocoa-500">
                      Est. total
                    </dt>
                    <dd className="text-xs font-bold text-cocoa-800">
                      {formatRangeFromEur(
                        plan.total.minEur,
                        plan.total.maxEur,
                        trip.settings.currency
                      )}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-coral-50 px-2 py-1.5">
                    <dt className="text-[9px] font-semibold uppercase tracking-widest text-cocoa-500">
                      Budget
                    </dt>
                    <dd className="text-xs font-bold text-cocoa-800">
                      {ceiling === null
                        ? "—"
                        : formatMoneyFromEur(ceiling, trip.settings.currency)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-coral-50 px-2 py-1.5">
                    <dt className="text-[9px] font-semibold uppercase tracking-widest text-cocoa-500">
                      Logged
                    </dt>
                    <dd
                      className={`text-xs font-bold ${
                        status.overSpent ? "text-red-700" : "text-cocoa-800"
                      }`}
                    >
                      {formatMoneyFromEur(
                        status.spentEur,
                        trip.settings.currency
                      )}
                    </dd>
                  </div>
                </dl>

                {status.overSpent ? (
                  <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-red-800">
                    Over budget by{" "}
                    {formatMoneyFromEur(
                      Math.abs(status.remainingEur ?? 0),
                      trip.settings.currency
                    )}
                    .
                  </p>
                ) : status.projectedOver ? (
                  <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900">
                    Projected {formatMoneyFromEur(midpoint(status.projected), trip.settings.currency)} — over budget.
                  </p>
                ) : null}

                <div className="mt-4 flex flex-wrap gap-2 border-t border-cocoa-100 pt-3">
                  <Link
                    href={`/templates/generated?q=${encodeURIComponent(
                      trip.city?.name ?? ""
                    )}&days=${trip.days}&style=${trip.travelStyle}`}
                    className="btn-ghost !px-3 !py-1.5 text-[11px]"
                  >
                    Open plan
                  </Link>
                  {trip.shareId ? (
                    <Link
                      href={`/trip/${trip.shareId}`}
                      className="btn-ghost !px-3 !py-1.5 text-[11px]"
                    >
                      View public page
                    </Link>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => handleShare(trip)}
                    disabled={busyId === trip.id}
                    className="btn-ghost !px-3 !py-1.5 text-[11px]"
                  >
                    {trip.shareId ? "Copy link" : "Share"}
                    {isPro ? null : (
                      <span className="ml-1 rounded-full bg-coral-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-coral-700">
                        Pro
                      </span>
                    )}
                  </button>
                  {trip.shareId ? (
                    <button
                      type="button"
                      onClick={() => handleUnshare(trip)}
                      disabled={busyId === trip.id}
                      className="text-[11px] font-semibold text-cocoa-500 hover:text-red-700 hover:underline"
                    >
                      Revoke
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => handlePdf(trip)}
                    disabled={busyId === trip.id}
                    className="btn-ghost !px-3 !py-1.5 text-[11px]"
                  >
                    PDF
                    {isPro ? null : (
                      <span className="ml-1 rounded-full bg-coral-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-coral-700">
                        Pro
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(trip)}
                    disabled={busyId === trip.id}
                    className="ml-auto text-[11px] font-semibold text-cocoa-400 hover:text-red-700 hover:underline"
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <UpgradeModal
        open={gate !== null}
        feature={gate ?? "share-link"}
        onClose={() => setGate(null)}
      />
    </div>
  );
}
