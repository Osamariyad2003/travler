import type { Metadata } from "next";

import SavedTripsList from "@/components/trips/SavedTripsList";

export const metadata: Metadata = {
  title: "My trips · Traveler",
  description:
    "Your saved budget trips — itineraries, budgets, and logged spend.",
};

export default function TripsPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-12">
      <header className="mb-8 max-w-2xl">
        <h1 className="font-display text-4xl font-semibold text-cocoa-800 sm:text-5xl">
          My trips
        </h1>
        <div className="mt-3 h-px w-24 bg-coral-300" />
        <p className="mt-3 text-sm text-cocoa-500">
          Trips you&apos;ve saved, with their budget settings and everything
          you&apos;ve logged. Export one as a PDF for offline use, or publish a
          read-only link.
        </p>
      </header>

      <SavedTripsList />
    </div>
  );
}
