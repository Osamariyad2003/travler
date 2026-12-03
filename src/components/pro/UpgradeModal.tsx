"use client";

import { useEffect, useRef, useState } from "react";

import {
  FREE_SAVED_TRIP_LIMIT,
  PRO_FEATURE_COPY,
  startProCheckout,
  useProStatus,
  type ProFeature,
} from "@/lib/pro";

interface UpgradeModalProps {
  open: boolean;
  onClose: () => void;
  /** Which gate the user hit, so the copy leads with that feature. */
  feature: ProFeature;
}

const ALL_FEATURES: ProFeature[] = [
  "unlimited-trips",
  "pdf-export",
  "share-link",
];

/**
 * The single visible boundary between free and Pro.
 *
 * No payments are wired: the Stripe hand-off lives in `startProCheckout()`
 * (lib/pro.ts) and is clearly labelled here, while the demo toggle switches
 * Pro on locally so the premium features are fully showable.
 */
export default function UpgradeModal({
  open,
  onClose,
  feature,
}: UpgradeModalProps) {
  const { isPro, demoPro, setDemoPro } = useProStatus();
  const [checkoutNote, setCheckoutNote] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Escape to close, and move focus into the dialog when it opens.
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const lead = PRO_FEATURE_COPY[feature];
  const others = ALL_FEATURES.filter((f) => f !== feature);

  async function handleCheckout() {
    // ── STRIPE INTEGRATION POINT — see lib/pro.ts ──────────────────────────
    const result = await startProCheckout();
    setCheckoutNote(result.reason);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-cocoa-900/50 p-4 backdrop-blur-sm sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="upgrade-modal-title"
        className="my-auto w-full max-w-lg rounded-3xl bg-white p-6 shadow-soft"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-widest text-coral-600">
              Traveler Pro
            </p>
            <h2
              id="upgrade-modal-title"
              className="mt-1 font-display text-2xl font-bold text-cocoa-800"
            >
              {lead.title}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 -mt-1 rounded-full p-2 text-cocoa-400 transition hover:bg-cocoa-50 hover:text-cocoa-700"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-cocoa-700">{lead.body}</p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <article className="rounded-2xl border border-cocoa-100 bg-white p-4">
            <p className="font-display text-sm font-bold text-cocoa-800">Free</p>
            <ul className="mt-2 space-y-1.5 text-xs text-cocoa-600">
              <li>✓ Full budget tracker</li>
              <li>✓ Optimize-to-budget plans</li>
              <li>✓ Live spend tracking</li>
              <li>✓ {FREE_SAVED_TRIP_LIMIT} saved trips</li>
            </ul>
          </article>
          <article className="rounded-2xl border border-coral-200 bg-coral-50 p-4">
            <p className="font-display text-sm font-bold text-cocoa-800">Pro</p>
            <ul className="mt-2 space-y-1.5 text-xs text-cocoa-700">
              <li>✓ Everything in Free</li>
              {ALL_FEATURES.map((f) => (
                <li key={f} className={f === feature ? "font-semibold" : ""}>
                  ✓ {PRO_FEATURE_COPY[f].title}
                </li>
              ))}
            </ul>
          </article>
        </div>

        {others.length > 0 ? (
          <ul className="mt-4 space-y-1 text-[11px] text-cocoa-500">
            {others.map((f) => (
              <li key={f}>{PRO_FEATURE_COPY[f].body}</li>
            ))}
          </ul>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleCheckout} className="btn-primary">
            Upgrade to Pro
          </button>
          <button type="button" onClick={onClose} className="btn-ghost">
            Not now
          </button>
        </div>

        {checkoutNote ? (
          <p
            role="status"
            className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            {checkoutNote}
          </p>
        ) : null}

        {/* Demo toggle — keeps the premium features demonstrable without
            billing. Swap this block out once Stripe is live. */}
        <div className="mt-5 rounded-2xl border border-dashed border-cocoa-200 bg-cocoa-50/60 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500">
            Demo mode
          </p>
          <label className="mt-2 flex cursor-pointer items-start gap-2.5 text-xs text-cocoa-700">
            <input
              type="checkbox"
              checked={demoPro}
              onChange={(e) => setDemoPro(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-cocoa-300 text-coral-500 focus:ring-coral-300"
            />
            <span>
              Unlock Pro locally, no payment. Stored in this browser only —
              it&apos;s how the portfolio demo shows PDF export and share links
              working.
              {isPro ? (
                <strong className="ml-1 text-emerald-700">Pro is on.</strong>
              ) : null}
            </span>
          </label>
        </div>
      </div>
    </div>
  );
}
