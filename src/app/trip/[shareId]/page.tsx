import type { Metadata } from "next";
import Link from "next/link";

import SharedTripView from "@/components/trips/SharedTripView";
import { getSharedTrip } from "@/lib/saved-trips";

export const dynamic = "force-dynamic";

interface SharedTripPageProps {
  params: { shareId: string };
}

export async function generateMetadata({
  params,
}: SharedTripPageProps): Promise<Metadata> {
  const trip = await getSharedTrip(params.shareId);
  if (!trip) return { title: "Trip not found · Traveler" };
  return {
    title: `${trip.name} · Traveler`,
    description: `A ${trip.days}-day budget trip in ${
      trip.city?.name ?? "the city"
    }, with estimated costs and local tips.`,
    // A share link is unguessable but public; keep it out of search indexes
    // so it stays "shared with whoever has the link", not published.
    robots: { index: false, follow: false },
  };
}

export default async function SharedTripPage({ params }: SharedTripPageProps) {
  const trip = await getSharedTrip(params.shareId);

  if (!trip) {
    return (
      <div className="mx-auto max-w-2xl px-6 py-20 text-center">
        <h1 className="font-display text-3xl font-bold text-cocoa-800">
          This trip isn&apos;t available
        </h1>
        <p className="mt-3 text-sm text-cocoa-500">
          The link may have been revoked by its owner, or the trip was deleted.
        </p>
        <Link href="/templates" className="btn-primary mt-6">
          Plan your own trip
        </Link>
      </div>
    );
  }

  return <SharedTripView trip={trip} />;
}
