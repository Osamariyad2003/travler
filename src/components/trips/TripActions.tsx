"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuthUser } from "@/lib/auth-client";
import type { BudgetPlan, BudgetSettings } from "@/lib/budget-plan";
import type { BudgetStatus, TripProgress } from "@/lib/budget-tracking";
import {
  FREE_SAVED_TRIP_LIMIT,
  useProStatus,
  type ProFeature,
} from "@/lib/pro";
import {
  listTrips,
  saveTrip,
  shareTrip,
  shareUrlFor,
  unshareTrip,
  type SavedTripDay,
} from "@/lib/saved-trips";
import { exportTripPdf } from "@/lib/trip-pdf";
import type { City, TravelStyle } from "@/lib/types";
import UpgradeModal from "@/components/pro/UpgradeModal";

interface TripActionsProps {
  /** Stable key for this trip view — the template id. */
  tripKey: string;
  defaultName: string;
  city: City;
  travelStyle: TravelStyle;
  plan: BudgetPlan;
  settings: BudgetSettings;
  progress: TripProgress;
  status: BudgetStatus;
  tips: string[];
}

/** Remembers which saved trip this view maps to, so saving updates it. */
const SAVED_ID_PREFIX = "traveler:saved-trip-id:";

type Notice = { tone: "ok" | "warn" | "error"; text: string } | null;

/**
 * Save / share / export actions for a trip.
 *
 * Save is free up to FREE_SAVED_TRIP_LIMIT trips; share links and PDF export
 * are Pro. Each gate opens the one upgrade modal rather than hiding the
 * button, so the boundary stays visible (and demoable).
 */
export default function TripActions({
  tripKey,
  defaultName,
  city,
  travelStyle,
  plan,
  settings,
  progress,
  status,
  tips,
}: TripActionsProps) {
  const { user, loading: authLoading } = useAuthUser();
  const { isPro } = useProStatus();

  const [name, setName] = useState(defaultName);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [tripCount, setTripCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<null | "save" | "share" | "pdf">(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [gate, setGate] = useState<ProFeature | null>(null);

  const idKey = `${SAVED_ID_PREFIX}${tripKey}`;

  useEffect(() => {
    try {
      setSavedId(window.localStorage.getItem(idKey));
    } catch {
      /* ignore */
    }
  }, [idKey]);

  // How many trips the account already has, for the free-tier limit.
  const refreshTrips = useCallback(async () => {
    if (!user) {
      setTripCount(null);
      return;
    }
    const trips = await listTrips(user.uid);
    setTripCount(trips.length);
    const match = trips.find((t) => t.id === savedId);
    if (match) setShareId(match.shareId);
  }, [user, savedId]);

  useEffect(() => {
    void refreshTrips();
  }, [refreshTrips]);

  function buildItinerary(): SavedTripDay[] {
    return plan.days.map((day) => ({
      day: day.day,
      reason: day.reason,
      stops: day.stops.map((s) => s.place),
    }));
  }

  function tripPayload(id?: string) {
    return {
      ...(id ? { id } : {}),
      ownerId: user?.uid ?? "",
      name,
      city,
      days: settings.days,
      travelStyle,
      itinerary: buildItinerary(),
      settings,
      progress,
      tips,
    };
  }

  async function handleSave() {
    if (!user) return;
    // Free tier: the limit applies to NEW trips only — updating one you
    // already own is never blocked, or you'd be locked out of your own data.
    const isNew = !savedId;
    if (
      isNew &&
      !isPro &&
      tripCount !== null &&
      tripCount >= FREE_SAVED_TRIP_LIMIT
    ) {
      setGate("unlimited-trips");
      return;
    }

    setBusy("save");
    setNotice(null);
    const result = await saveTrip(tripPayload(savedId ?? undefined));
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", text: result.error });
      return;
    }
    setSavedId(result.id);
    try {
      window.localStorage.setItem(idKey, result.id);
    } catch {
      /* ignore */
    }
    setNotice({
      tone: "ok",
      text: isNew ? "Trip saved to your account." : "Saved trip updated.",
    });
    void refreshTrips();
  }

  async function handleShare() {
    if (!user) return;
    if (!isPro) {
      setGate("share-link");
      return;
    }
    setBusy("share");
    setNotice(null);

    // Sharing implies saving — otherwise there'd be nothing to point at.
    let id = savedId;
    if (!id) {
      const saved = await saveTrip(tripPayload());
      if (!saved.ok) {
        setBusy(null);
        setNotice({ tone: "error", text: saved.error });
        return;
      }
      id = saved.id;
      setSavedId(id);
      try {
        window.localStorage.setItem(idKey, id);
      } catch {
        /* ignore */
      }
    }

    const result = await shareTrip({ ...tripPayload(id), id });
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", text: result.error });
      return;
    }
    setShareId(result.shareId);
    const url = shareUrlFor(result.shareId);
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ tone: "ok", text: `Public link copied: ${url}` });
    } catch {
      setNotice({ tone: "ok", text: `Public link ready: ${url}` });
    }
    void refreshTrips();
  }

  async function handleUnshare() {
    if (!savedId || !shareId) return;
    setBusy("share");
    const result = await unshareTrip(savedId, shareId);
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", text: result.error ?? "Could not revoke." });
      return;
    }
    setShareId(null);
    setNotice({ tone: "ok", text: "Public link revoked." });
  }

  async function handlePdf() {
    if (!isPro) {
      setGate("pdf-export");
      return;
    }
    setBusy("pdf");
    setNotice(null);
    try {
      await exportTripPdf({
        tripName: name,
        city,
        plan,
        settings,
        status,
        tips,
        shareUrl: shareId ? shareUrlFor(shareId) : null,
      });
      setNotice({ tone: "ok", text: "PDF downloaded — it works offline." });
    } catch (err) {
      setNotice({
        tone: "error",
        text:
          err instanceof Error
            ? `PDF export failed: ${err.message}`
            : "PDF export failed.",
      });
    } finally {
      setBusy(null);
    }
  }

  const atFreeLimit =
    !isPro && tripCount !== null && tripCount >= FREE_SAVED_TRIP_LIMIT && !savedId;

  return (
    <section className="rounded-3xl border border-cocoa-100 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg font-bold text-cocoa-800">
          Save &amp; share
        </h3>
        {isPro ? (
          <span className="rounded-full bg-coral-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-coral-700">
            Pro
          </span>
        ) : null}
      </div>

      <label className="mt-3 block">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500">
          Trip name
        </span>
        <input
          type="text"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          className="form-input"
        />
      </label>

      <div className="mt-4 flex flex-wrap gap-2">
        {/* Save and share write to the owner's account, so they need one.
            PDF export is built entirely in the browser and doesn't — it's
            gated on Pro alone, which also keeps the upgrade modal (and its
            demo toggle) reachable for a signed-out visitor. */}
        {user ? (
          <>
            <button
              type="button"
              onClick={handleSave}
              disabled={busy !== null}
              className="btn-primary !px-4 !py-2 text-xs"
            >
              {busy === "save"
                ? "Saving…"
                : savedId
                  ? "Update saved trip"
                  : "Save trip"}
            </button>
            <button
              type="button"
              onClick={handleShare}
              disabled={busy !== null}
              className="btn-ghost !px-4 !py-2 text-xs"
            >
              {busy === "share"
                ? "Working…"
                : shareId
                  ? "Copy share link"
                  : "Create share link"}
              {isPro ? null : <ProBadge />}
            </button>
          </>
        ) : null}
        <button
          type="button"
          onClick={handlePdf}
          disabled={busy !== null}
          className="btn-ghost !px-4 !py-2 text-xs"
        >
          {busy === "pdf" ? "Building PDF…" : "Export PDF"}
          {isPro ? null : <ProBadge />}
        </button>
      </div>

      {authLoading ? (
        <p className="mt-3 text-xs text-cocoa-400">Checking your account…</p>
      ) : !user ? (
        <p className="mt-3 rounded-xl border border-dashed border-cocoa-200 bg-coral-50 px-3 py-2.5 text-xs text-cocoa-600">
          <Link
            href="/login"
            className="font-semibold text-coral-600 hover:underline"
          >
            Sign in
          </Link>{" "}
          to save this trip to your account or publish a share link. The budget
          tracker keeps working either way — it saves in this browser.
        </p>
      ) : (
        <>
          {shareId ? (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-cocoa-600">
              <Link
                href={`/trip/${shareId}`}
                className="font-semibold text-coral-600 hover:underline"
              >
                /trip/{shareId}
              </Link>
              <button
                type="button"
                onClick={handleUnshare}
                disabled={busy !== null}
                className="text-[11px] font-semibold text-cocoa-500 hover:text-red-700 hover:underline"
              >
                Revoke link
              </button>
            </p>
          ) : null}

          <p className="mt-3 text-[11px] text-cocoa-400">
            {isPro
              ? "Pro: unlimited saved trips, PDF export and share links."
              : `Free tier: ${
                  tripCount === null ? "up to" : `${tripCount} of`
                } ${FREE_SAVED_TRIP_LIMIT} saved trips.`}
            {atFreeLimit ? " You've reached the free limit." : ""}{" "}
            <Link
              href="/trips"
              className="font-semibold text-coral-600 hover:underline"
            >
              My trips →
            </Link>
          </p>
        </>
      )}

      {notice ? (
        <p
          role="status"
          className={`mt-3 break-words rounded-xl border px-3 py-2 text-xs ${
            notice.tone === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : notice.tone === "warn"
                ? "border-amber-200 bg-amber-50 text-amber-900"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {notice.text}
        </p>
      ) : null}

      <UpgradeModal
        open={gate !== null}
        feature={gate ?? "pdf-export"}
        onClose={() => setGate(null)}
      />
    </section>
  );
}

function ProBadge() {
  return (
    <span className="ml-1 rounded-full bg-coral-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-coral-700">
      Pro
    </span>
  );
}
