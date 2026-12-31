/**
 * Saved trips + public share links (Firestore).
 *
 * Two collections, because they have different audiences:
 *
 *   savedTrips/{tripId}    — private to its owner (rules: ownerId == uid).
 *   sharedTrips/{shareId}  — world-readable snapshot, written only by the
 *                            owner. A share link reads ONLY this document,
 *                            so publishing never widens access to the
 *                            private trip, and un-sharing is a hard delete.
 *
 * The trip embeds its chosen Place objects rather than referencing them. The
 * stops come from live OpenStreetMap generation, which can change between
 * visits; embedding means a saved or shared trip renders exactly as it was
 * planned, with no refetch and no dependence on the generator cache.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "firebase/firestore";

import type { BudgetSettings } from "./budget-plan";
import { DEFAULT_BUDGET_SETTINGS } from "./budget-plan";
import { EMPTY_PROGRESS, parseProgress, type TripProgress } from "./budget-tracking";
import { getDb } from "./firebase-db";
import { isCurrencyCode } from "./currency";
import type { City, Hotel, Place, TravelStyle } from "./types";

export const SAVED_TRIP_COLLECTIONS = {
  savedTrips: "savedTrips",
  sharedTrips: "sharedTrips",
} as const;

/** One day of a saved trip, with its stops embedded. */
export interface SavedTripDay {
  day: number;
  /** Explainable "why this fits" line, as it was when saved. */
  reason: string;
  stops: Place[];
}

export interface SavedTrip {
  id: string;
  ownerId: string;
  name: string;
  city: City;
  hotel: Hotel | null;
  days: number;
  travelStyle: TravelStyle;
  itinerary: SavedTripDay[];
  settings: BudgetSettings;
  progress: TripProgress;
  tips: string[];
  /** Set once the trip has a public link; null when private. */
  shareId: string | null;
  createdAt: number;
  updatedAt: number;
}

/** What a share link serves: the trip, minus anything owner-identifying. */
export type SharedTrip = Omit<SavedTrip, "ownerId" | "shareId"> & {
  shareId: string;
};

export interface SaveTripInput {
  /** Existing id to update, or omit to create. */
  id?: string;
  ownerId: string;
  name: string;
  city: City;
  hotel?: Hotel | null;
  days: number;
  travelStyle: TravelStyle;
  itinerary: SavedTripDay[];
  settings: BudgetSettings;
  progress: TripProgress;
  tips: string[];
}

export type SaveResult =
  | { ok: true; id: string }
  | { ok: false; error: string };

// ─────────────────────────────────────────────────────────────────────────────
// Ids
// ─────────────────────────────────────────────────────────────────────────────

const ID_ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789";

/**
 * Unguessable id for share links. 14 chars of a 33-symbol alphabet ≈ 70 bits,
 * so a public link can't be enumerated. Uses the Web Crypto API (available in
 * every browser we support and in Node 18+), never Math.random.
 */
function randomId(length = 14): string {
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    // Should not happen in a browser; fail loudly rather than emit a weak id.
    throw new Error("Secure random generator unavailable");
  }
  let out = "";
  for (const byte of bytes) out += ID_ALPHABET[byte % ID_ALPHABET.length];
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────
// Serialisation
// ─────────────────────────────────────────────────────────────────────────────

/** Strip undefined — Firestore rejects it — and drop any nested-array risk. */
function cleanPlace(place: Place): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(place).filter(([, value]) => value !== undefined)
  );
}

function serializeTrip(input: SaveTripInput, now: number) {
  return {
    ownerId: input.ownerId,
    name: input.name.trim().slice(0, 120) || "Untitled trip",
    city: input.city,
    hotel: input.hotel ?? null,
    days: input.days,
    travelStyle: input.travelStyle,
    itinerary: input.itinerary.map((day) => ({
      day: day.day,
      reason: day.reason,
      stops: day.stops.map(cleanPlace),
    })),
    settings: input.settings,
    progress: input.progress,
    tips: input.tips,
    updatedAt: now,
  };
}

function parseSettings(input: unknown): BudgetSettings {
  if (typeof input !== "object" || input === null) {
    return DEFAULT_BUDGET_SETTINGS;
  }
  const raw = input as Record<string, unknown>;
  const num = (value: unknown): number | null => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  return {
    currency: isCurrencyCode(raw.currency) ? raw.currency : "EUR",
    totalBudget: num(raw.totalBudget),
    perDayBudget: num(raw.perDayBudget),
    foodAllowancePerDay: Number(raw.foodAllowancePerDay) || 0,
    days: Math.max(1, Math.min(7, Math.round(Number(raw.days) || 2))),
  };
}

function parseTrip(id: string, data: Record<string, unknown>): SavedTrip {
  const itinerary = Array.isArray(data.itinerary)
    ? (data.itinerary as Array<Record<string, unknown>>).map((day, idx) => ({
        day: Number(day.day) || idx + 1,
        reason: typeof day.reason === "string" ? day.reason : "",
        stops: Array.isArray(day.stops) ? (day.stops as Place[]) : [],
      }))
    : [];

  return {
    id,
    ownerId: String(data.ownerId ?? ""),
    name: String(data.name ?? "Untitled trip"),
    city: data.city as City,
    hotel: typeof data.hotel === "object" && data.hotel !== null
      ? (data.hotel as Hotel)
      : null,
    days: Number(data.days) || itinerary.length || 1,
    travelStyle: (data.travelStyle as TravelStyle) ?? "budget",
    itinerary,
    settings: parseSettings(data.settings),
    progress: parseProgress(data.progress),
    tips: Array.isArray(data.tips)
      ? (data.tips as unknown[]).filter((t): t is string => typeof t === "string")
      : [],
    shareId: typeof data.shareId === "string" ? data.shareId : null,
    createdAt: Number(data.createdAt) || 0,
    updatedAt: Number(data.updatedAt) || 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// CRUD
// ─────────────────────────────────────────────────────────────────────────────

function dbOrError() {
  const db = getDb();
  if (!db) {
    return {
      db: null,
      error:
        "Saving needs Firebase, which isn't configured in this build. Your plan still works locally.",
    } as const;
  }
  return { db, error: null } as const;
}

export async function saveTrip(input: SaveTripInput): Promise<SaveResult> {
  const { db, error } = dbOrError();
  if (!db) return { ok: false, error };

  const now = Date.now();
  const id = input.id ?? randomId(18);
  try {
    const existingShareId = input.id ? await readShareId(input.id) : null;
    // `createdAt` is only written on create — Firestore rejects `undefined`,
    // so it's added conditionally rather than passed as undefined.
    await setDoc(
      doc(db, SAVED_TRIP_COLLECTIONS.savedTrips, id),
      {
        ...serializeTrip(input, now),
        shareId: existingShareId,
        ...(input.id ? {} : { createdAt: now }),
      },
      { merge: true }
    );

    // Keep a live share link in step with the trip it points at, so a
    // recipient never sees a stale itinerary.
    if (existingShareId) {
      await writeSharedSnapshot(existingShareId, { ...input, id }, now);
    }
    return { ok: true, id };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
}

async function readShareId(tripId: string): Promise<string | null> {
  const { db } = dbOrError();
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, SAVED_TRIP_COLLECTIONS.savedTrips, tripId));
    const value = snap.exists() ? snap.data().shareId : null;
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

export async function listTrips(ownerId: string): Promise<SavedTrip[]> {
  const { db } = dbOrError();
  if (!db) return [];
  try {
    // No orderBy: sorting client-side keeps this on the single-field index
    // Firestore provides automatically, so there's no composite index to
    // deploy before saving works.
    const snap = await getDocs(
      query(
        collection(db, SAVED_TRIP_COLLECTIONS.savedTrips),
        where("ownerId", "==", ownerId)
      )
    );
    return snap.docs
      .map((d) => parseTrip(d.id, d.data()))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    console.warn("listTrips failed", err);
    return [];
  }
}

export async function getTrip(tripId: string): Promise<SavedTrip | null> {
  const { db } = dbOrError();
  if (!db) return null;
  try {
    const snap = await getDoc(doc(db, SAVED_TRIP_COLLECTIONS.savedTrips, tripId));
    if (!snap.exists()) return null;
    return parseTrip(snap.id, snap.data());
  } catch (err) {
    console.warn("getTrip failed", err);
    return null;
  }
}

export async function deleteTrip(
  trip: Pick<SavedTrip, "id" | "shareId">
): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = dbOrError();
  if (!db) return { ok: false, error };
  try {
    // Revoke the public link first: better to leave an orphaned private trip
    // than a live public page for a trip the owner thinks is gone.
    if (trip.shareId) {
      await deleteDoc(doc(db, SAVED_TRIP_COLLECTIONS.sharedTrips, trip.shareId));
    }
    await deleteDoc(doc(db, SAVED_TRIP_COLLECTIONS.savedTrips, trip.id));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Sharing
// ─────────────────────────────────────────────────────────────────────────────

async function writeSharedSnapshot(
  shareId: string,
  input: SaveTripInput & { id: string },
  now: number
): Promise<void> {
  const { db } = dbOrError();
  if (!db) return;
  const payload = serializeTrip(input, now);
  // The public document deliberately omits ownerId and the logged spend —
  // a share link shows the plan and its budget, not the owner's identity or
  // what they personally paid.
  const { ownerId: _ownerId, progress: _progress, ...publicFields } = payload;
  await setDoc(doc(db, SAVED_TRIP_COLLECTIONS.sharedTrips, shareId), {
    ...publicFields,
    shareId,
    sourceTripId: input.id,
    createdAt: now,
  });
}

/** Create (or return the existing) public link for a saved trip. */
export async function shareTrip(
  input: SaveTripInput & { id: string }
): Promise<{ ok: true; shareId: string } | { ok: false; error: string }> {
  const { db, error } = dbOrError();
  if (!db) return { ok: false, error };
  try {
    const existing = await readShareId(input.id);
    const shareId = existing ?? randomId();
    await writeSharedSnapshot(shareId, input, Date.now());
    await setDoc(
      doc(db, SAVED_TRIP_COLLECTIONS.savedTrips, input.id),
      { shareId, updatedAt: Date.now() },
      { merge: true }
    );
    return { ok: true, shareId };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
}

/** Revoke a public link. The private trip is untouched. */
export async function unshareTrip(
  tripId: string,
  shareId: string
): Promise<{ ok: boolean; error?: string }> {
  const { db, error } = dbOrError();
  if (!db) return { ok: false, error };
  try {
    await deleteDoc(doc(db, SAVED_TRIP_COLLECTIONS.sharedTrips, shareId));
    await setDoc(
      doc(db, SAVED_TRIP_COLLECTIONS.savedTrips, tripId),
      { shareId: null, updatedAt: Date.now() },
      { merge: true }
    );
    return { ok: true };
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }
}

/** Read a shared trip by its public id. Used by the /trip/[shareId] page. */
export async function getSharedTrip(
  shareId: string
): Promise<SharedTrip | null> {
  const { db } = dbOrError();
  if (!db) return null;
  try {
    const snap = await getDoc(
      doc(db, SAVED_TRIP_COLLECTIONS.sharedTrips, shareId)
    );
    if (!snap.exists()) return null;
    const trip = parseTrip(snap.id, snap.data());
    return {
      ...trip,
      shareId,
      // A share link never carries the owner's logged spend.
      progress: EMPTY_PROGRESS,
    };
  } catch (err) {
    console.warn("getSharedTrip failed", err);
    return null;
  }
}

export function shareUrlFor(shareId: string): string {
  const origin =
    typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/trip/${shareId}`;
}

function describeError(err: unknown): string {
  if (err instanceof Error) {
    if (/permission-denied|insufficient permissions/i.test(err.message)) {
      return "Firestore rejected the write. Deploy the updated firestore.rules (npm run deploy:rules).";
    }
    return err.message;
  }
  return "Unknown error";
}
