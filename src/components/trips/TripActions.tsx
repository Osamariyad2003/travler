"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useAuthUser } from "@/lib/auth-client";
import type { BudgetPlan, BudgetSettings } from "@/lib/budget-plan";
import type { BudgetStatus, TripProgress } from "@/lib/budget-tracking";
import {
  listTrips,
  saveTrip,
  shareTrip,
  shareUrlFor,
  unshareTrip,
  type SavedTripDay,
} from "@/lib/saved-trips";
import { exportTripPdf } from "@/lib/trip-pdf";
import type { City, Hotel, TravelStyle } from "@/lib/types";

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
  hotel: Hotel | null;
}

/** Remembers which saved trip this view maps to, so saving updates it. */
const SAVED_ID_PREFIX = "traveler:saved-trip-id:";

type Notice = { tone: "ok" | "error"; text: string } | null;

/**
 * Save / share / export actions for a trip.
 *
 * Saving and sharing write to the owner's account, so they need one. PDF
 * export is built entirely in the browser and doesn't — it works signed out.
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
  hotel,
}: TripActionsProps) {
  const { user, loading: authLoading } = useAuthUser();

  const [name, setName] = useState(defaultName);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [shareId, setShareId] = useState<string | null>(null);
  const [tripCount, setTripCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<null | "save" | "share" | "pdf">(null);
  const [notice, setNotice] = useState<Notice>(null);

  const idKey = `${SAVED_ID_PREFIX}${tripKey}`;

  useEffect(() => {
    try {
      setSavedId(window.localStorage.getItem(idKey));
    } catch {
      /* ignore */
    }
  }, [idKey]);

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
      hotel,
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
    const isNew = !savedId;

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

  return (
    <section className="rounded-3xl border border-cocoa-100 bg-white p-5 shadow-sm">
      <h3 className="font-display text-lg font-bold text-cocoa-800">
        Save &amp; share
      </h3>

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
          tracker and PDF export work either way — they run in your browser.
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
            {tripCount === null
              ? null
              : `${tripCount} trip${tripCount === 1 ? "" : "s"} saved. `}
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
              : "border-emerald-200 bg-emerald-50 text-emerald-800"
          }`}
        >
          {notice.text}
        </p>
      ) : null}
    </section>
  );
}
