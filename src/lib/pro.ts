"use client";

/**
 * Freemium gating — a single `isPro` boundary.
 *
 * Everything premium in the app routes through `useProStatus().isPro`. There
 * is exactly one source of truth so the gate can't drift between features:
 *
 *   FREE : the whole budget tracker + up to FREE_SAVED_TRIP_LIMIT saved trips
 *   PRO  : unlimited saved trips, PDF export, public share links
 *
 * No payments are wired. Pro comes from either:
 *   1. the demo toggle (localStorage) — so the premium features are fully
 *      showable without a billing account, or
 *   2. NEXT_PUBLIC_PRO_DEMO=true at build time, to make a deploy all-Pro.
 *
 * ── STRIPE INTEGRATION POINT ────────────────────────────────────────────────
 * `startProCheckout()` below is the single place to wire real billing. Replace
 * its body with a POST to a route that creates a Stripe Checkout Session and
 * redirect to `session.url`; then have the Stripe webhook write
 * `plan: "pro"` onto the user's Firestore profile, and read that here instead
 * of the demo flag. Nothing else in the app needs to change.
 * ────────────────────────────────────────────────────────────────────────────
 */

import { useCallback, useEffect, useState } from "react";

/** Saved trips a free account may keep. */
export const FREE_SAVED_TRIP_LIMIT = 3;

/** Build-time escape hatch: make a whole deploy behave as Pro. */
export const PRO_DEMO_BUILD =
  process.env.NEXT_PUBLIC_PRO_DEMO === "true";

const STORAGE_KEY = "traveler:pro-demo";
const CHANGE_EVENT = "traveler:pro-demo-change";

/** Which features sit behind the Pro boundary. */
export type ProFeature = "unlimited-trips" | "pdf-export" | "share-link";

export const PRO_FEATURE_COPY: Record<
  ProFeature,
  { title: string; body: string }
> = {
  "unlimited-trips": {
    title: "Unlimited saved trips",
    body: `Free accounts keep ${FREE_SAVED_TRIP_LIMIT} saved trips. Pro keeps as many as you like.`,
  },
  "pdf-export": {
    title: "Offline PDF export",
    body:
      "Download the whole itinerary — stops, addresses, budget summary and local tips — as a PDF that works with no signal.",
  },
  "share-link": {
    title: "Public share links",
    body:
      "Publish a read-only page of your trip: itinerary, budget summary and map, on one link.",
  },
};

function readDemoFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

/**
 * Current Pro status. `ready` is false until the client has read storage, so
 * gated UI can avoid flashing the wrong state on hydration.
 */
export function useProStatus(): {
  isPro: boolean;
  ready: boolean;
  demoPro: boolean;
  setDemoPro: (value: boolean) => void;
} {
  const [demoPro, setDemoProState] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setDemoProState(readDemoFlag());
    setReady(true);

    function sync() {
      setDemoProState(readDemoFlag());
    }
    window.addEventListener(CHANGE_EVENT, sync);
    // Keep other tabs in step too.
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setDemoPro = useCallback((value: boolean) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? "true" : "false");
    } catch {
      /* private mode / quota — the in-memory state below still applies */
    }
    setDemoProState(value);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return {
    isPro: PRO_DEMO_BUILD || demoPro,
    ready: PRO_DEMO_BUILD || ready,
    demoPro,
    setDemoPro,
  };
}

/**
 * STRIPE INTEGRATION POINT — see the file header.
 *
 * Intentionally does not charge anything. Returns the reason so the caller
 * can show it, rather than silently doing nothing.
 */
export async function startProCheckout(): Promise<{
  ok: false;
  reason: string;
}> {
  // Replace with:
  //   const res = await fetch("/api/billing/checkout", { method: "POST" });
  //   const { url } = await res.json();
  //   window.location.href = url;
  return {
    ok: false,
    reason:
      "Payments aren't wired up in this build. Use the demo toggle to try the Pro features.",
  };
}
