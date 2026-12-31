"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import BudgetDayPlan from "@/components/budget/BudgetDayPlan";
import BudgetMeter from "@/components/budget/BudgetMeter";
import BudgetSetupPanel from "@/components/budget/BudgetSetupPanel";
import TripActions from "@/components/trips/TripActions";
import { formatRangeFromEur } from "@/lib/currency";
import {
  useTripBudget,
  type UseTripBudgetResult,
} from "@/lib/use-trip-budget";
import type {
  City,
  Hotel,
  Place,
  TripTemplate,
  TripTemplateDay,
} from "@/lib/types";
import type { DayWeather } from "@/lib/weather";

import TripCheckpoint from "./TripCheckpoint";
import TripDayMapWrapper from "./TripDayMapWrapper";

interface TripDetailViewProps {
  template: TripTemplate;
  city: City;
  places: Place[];
  startDate: string;
  weather: DayWeather[];
}

const STYLE_LABEL: Record<TripTemplate["travelStyle"], string> = {
  budget: "Budget",
  student: "Student",
  backpacker: "Backpacker",
  family: "Family",
  solo: "Solo",
  couple: "Couple",
};

/**
 * Best-effort mapping of an activity string ("Lunch: Hashem Restaurant") to a
 * Place from the city's collection. Substring match first, then first-word
 * fallback. Imperfect but keeps the existing `activities: string[]` shape.
 */
function matchPlaces(activity: string, places: Place[]): Place[] {
  const haystack = activity.toLowerCase();
  const matched = places.filter((p) =>
    haystack.includes(p.name.toLowerCase())
  );
  if (matched.length > 0) return matched;

  const firstWordMatches = places.filter((p) => {
    const first = p.name.split(/[\s,()-]+/)[0]?.toLowerCase();
    return first && first.length >= 4 && haystack.includes(first);
  });
  return firstWordMatches;
}

type Tab =
  | { id: string; type: "plan"; label: string }
  | { id: string; type: "budget"; label: string }
  | { id: string; type: "stay"; label: string }
  | { id: string; type: "day"; label: string; dayIdx: number }
  | { id: string; type: "notes"; label: string };

export default function TripDetailView({
  template,
  city,
  places,
  weather,
}: TripDetailViewProps) {
  // Pre-compute matched stops per day + the unmatched-places bucket once.
  const { dayStops, unmatchedPlaces } = useMemo(() => {
    const dayStops: Record<number, Place[]> = {};
    const matchedIds = new Set<string>();

    for (let i = 0; i < template.itinerary.length; i++) {
      const day = template.itinerary[i];
      const seen = new Set<string>();
      const stops: Place[] = [];
      for (const activity of day.activities) {
        for (const m of matchPlaces(activity, places)) {
          if (seen.has(m.id)) continue;
          seen.add(m.id);
          matchedIds.add(m.id);
          stops.push(m);
        }
      }
      dayStops[i] = stops;
    }
    const unmatchedPlaces = places.filter((p) => !matchedIds.has(p.id));
    return { dayStops, unmatchedPlaces };
  }, [template.itinerary, places]);

  // ── Budget tracker ────────────────────────────────────────────────────────
  // Every place in the city is a candidate; the optimizer picks and orders
  // the ones that fit the budget. Keyed by template id so settings and
  // logged spend survive a reload.
  const budget = useTripBudget({
    tripKey: template.id,
    candidates: places,
    days: template.days,
    preferredCurrency: city.currency,
  });

  // Tab definitions — "To be planned", "Budget", then each day, then "Notes".
  const tabs: Tab[] = useMemo(() => {
    const out: Tab[] = [
      { id: "plan", type: "plan", label: "To be planned" },
      { id: "stay", type: "stay", label: "Stay" },
      { id: "budget", type: "budget", label: "Budget" },
    ];
    template.itinerary.forEach((d, idx) => {
      out.push({
        id: `day-${idx}`,
        type: "day",
        label: `Day ${d.day}`,
        dayIdx: idx,
      });
    });
    out.push({ id: "notes", type: "notes", label: "Notes" });
    return out;
  }, [template.itinerary]);

  const firstDayId = tabs.find((t) => t.type === "day")?.id ?? "plan";
  const [activeTabId, setActiveTabId] = useState<string>(firstDayId);
  const activeTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];

  const hotelKey = `traveler:hotel:${template.id}`;
  const [selectedHotel, setSelectedHotel] = useState<Hotel | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(hotelKey);
      if (raw) setSelectedHotel(JSON.parse(raw) as Hotel);
    } catch {
      // Ignore unavailable or invalid local storage.
    }
  }, [hotelKey]);

  function chooseHotel(hotel: Hotel | null) {
    setSelectedHotel(hotel);
    try {
      if (hotel) {
        window.localStorage.setItem(hotelKey, JSON.stringify(hotel));
      } else {
        window.localStorage.removeItem(hotelKey);
      }
    } catch {
      // Selection still works for the current session.
    }
  }

  // Per-day notes, persisted to localStorage keyed by template id.
  const notesKey = `traveler:notes:${template.id}`;
  const [notes, setNotes] = useState<Record<number, string>>({});

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(notesKey);
      if (raw) setNotes(JSON.parse(raw));
    } catch {
      // ignore storage errors (Safari private mode, quota exceeded)
    }
  }, [notesKey]);

  function setNote(dayIdx: number, text: string) {
    setNotes((prev) => {
      const next = { ...prev, [dayIdx]: text };
      try {
        window.localStorage.setItem(notesKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  // The map shows: active day's stops, or unmatched preview, or nothing.
  // Once a budget is set, the day's stops come from the budget-fitted plan
  // rather than the generated activity strings — the map has to agree with
  // the itinerary the traveller is actually looking at.
  let mapStops: Place[] = [];
  if (activeTab.type === "day") {
    mapStops = budget.budgetActive
      ? (budget.plan.days[activeTab.dayIdx]?.stops ?? []).map((s) => s.place)
      : (dayStops[activeTab.dayIdx] ?? []);
  } else if (activeTab.type === "plan") {
    mapStops = unmatchedPlaces.slice(0, 12);
  } else if (activeTab.type === "budget") {
    mapStops = budget.plan.days.flatMap((d) => d.stops.map((s) => s.place));
  }

  return (
    <div className="mx-auto max-w-7xl px-6 py-10">
      {/* Title block */}
      <header className="mb-6">
        <Link
          href="/templates"
          className="text-xs font-semibold uppercase tracking-widest text-coral-600 hover:underline"
        >
          ← All trip plans
        </Link>
        <h1 className="mt-3 font-display text-3xl font-bold text-cocoa-800 sm:text-4xl">
          {template.title}
        </h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-cocoa-500">
          <span>
            {template.days} day{template.days === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span>{STYLE_LABEL[template.travelStyle]}</span>
          <span aria-hidden="true">·</span>
          <span className="font-semibold text-coral-600">
            {budget.hydrated
              ? `Est. ${formatRangeFromEur(
                  budget.plan.total.minEur,
                  budget.plan.total.maxEur,
                  budget.settings.currency
                )} total`
              : template.estimatedBudget}
          </span>
          <span aria-hidden="true">·</span>
          <Link
            href={`/cities/${city.id}`}
            className="font-medium text-cocoa-700 hover:text-coral-600 hover:underline"
          >
            {city.name}, {city.country} →
          </Link>
        </p>
      </header>

      {/* Tab strip */}
      <nav
        className="mb-6 flex flex-wrap items-center gap-2 border-b border-cocoa-100 pb-3"
        aria-label="Trip days"
      >
        {tabs.map((t) => {
          const isActive = activeTabId === t.id;
          const dayEmoji =
            t.type === "day" && weather[t.dayIdx]?.emoji
              ? weather[t.dayIdx].emoji
              : null;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTabId(t.id)}
              aria-pressed={isActive}
              className={`flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-semibold transition ${
                isActive
                  ? "bg-cocoa-800 text-white"
                  : "border border-cocoa-200 bg-white text-cocoa-700 hover:border-coral-300 hover:text-coral-600"
              }`}
            >
              {t.label}
              {dayEmoji ? (
                <span aria-hidden="true" className="opacity-80">
                  {dayEmoji}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Two columns: content + sticky map */}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="space-y-5">
          {activeTab.type === "budget" ? (
            <BudgetSection
              budget={budget}
              template={template}
              city={city}
              hotel={selectedHotel}
            />
          ) : activeTab.type === "stay" ? (
            <StaySection
              tripKey={template.id}
              city={city}
              selectedHotel={selectedHotel}
              onSelect={chooseHotel}
            />
          ) : activeTab.type === "day" ? (
            <DaySection
              day={template.itinerary[activeTab.dayIdx]}
              dayIdx={activeTab.dayIdx}
              weather={weather[activeTab.dayIdx]}
              places={places}
              note={notes[activeTab.dayIdx] ?? ""}
              onNoteChange={(text) => setNote(activeTab.dayIdx, text)}
              budget={budget}
            />
          ) : activeTab.type === "plan" ? (
            <PlanSection
              unmatchedPlaces={unmatchedPlaces}
              cityId={city.id}
              cityName={city.name}
            />
          ) : (
            <NotesSection
              itinerary={template.itinerary}
              notes={notes}
              onNoteChange={setNote}
            />
          )}

          {template.tips.length > 0 ? (
            <article className="rounded-2xl bg-cocoa-800 p-4 text-xs text-coral-100">
              <p className="font-semibold uppercase tracking-widest text-coral-200">
                Travel tips
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {template.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </article>
          ) : null}
        </section>

        {/* Sticky map */}
        <aside className="relative h-[560px] min-h-[420px] overflow-hidden rounded-3xl bg-coral-50 shadow-card ring-1 ring-cocoa-100 lg:sticky lg:top-24 lg:self-start">
          <TripDayMapWrapper city={city} stops={mapStops} />
          {mapStops.length === 0 ? (
            <p className="absolute bottom-3 left-3 right-3 rounded bg-white/95 px-3 py-2 text-[11px] text-cocoa-600 shadow">
              {activeTab.type === "notes"
                ? "Pick a Day tab to see its route."
                : "No stops to show. Open the city map for the full pin list."}
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Section sub-components
// ─────────────────────────────────────────────────────────────────────────────

function DaySection({
  day,
  dayIdx,
  weather,
  places,
  note,
  onNoteChange,
  budget,
}: {
  day: TripTemplateDay;
  dayIdx: number;
  weather: DayWeather | undefined;
  places: Place[];
  note: string;
  onNoteChange: (text: string) => void;
  budget: UseTripBudgetResult;
}) {
  const [showNotes, setShowNotes] = useState(note.length > 0);
  const dayPlan = budget.plan.days[dayIdx];

  return (
    <>
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-coral-600">
          Day {day.day}
        </p>
        <h2 className="font-display text-2xl font-bold leading-snug text-cocoa-800">
          {day.title}
        </h2>
        <p className="text-xs text-cocoa-500">
          {weather ? (
            <>
              <span aria-hidden="true">{weather.emoji} </span>
              {weather.label}
              {weather.temperatureMaxC !== null
                ? ` · max ${Math.round(weather.temperatureMaxC)}°C`
                : ""}
            </>
          ) : (
            "Forecast unavailable"
          )}
        </p>
        <button
          type="button"
          onClick={() => setShowNotes((s) => !s)}
          className="text-xs font-semibold text-coral-600 hover:underline"
        >
          {showNotes ? "− Hide notes" : "+ Add notes"}
        </button>
        {showNotes ? (
          <textarea
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder={`Notes for Day ${day.day}…`}
            className="form-input min-h-[80px] text-sm"
          />
        ) : null}
      </header>

      {/* With a budget set, the day is the budget-fitted plan; without one
          it stays the generated activity list, so nothing changes for a
          traveller who never opens the Budget tab. */}
      {budget.budgetActive && dayPlan ? (
        <BudgetDayPlan
          day={dayPlan}
          settings={budget.settings}
          progress={budget.progress}
          onToggleDone={budget.toggleDone}
          onLogSpend={budget.setSpend}
        />
      ) : (
        <ol className="space-y-3">
          {day.activities.map((activity, idx) => (
            <TripCheckpoint
              key={`${dayIdx}-${idx}`}
              idx={idx}
              activity={activity}
              matchedPlace={matchPlaces(activity, places)[0] ?? null}
            />
          ))}
        </ol>
      )}
    </>
  );
}

/**
 * The Budget tab: set a ceiling, read the explainable plan summary, watch the
 * live meter, and save / share / export the trip.
 */
function BudgetSection({
  budget,
  template,
  city,
  hotel,
}: {
  budget: UseTripBudgetResult;
  template: TripTemplate;
  city: City;
  hotel: Hotel | null;
}) {
  const { plan, settings, status } = budget;

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h2 className="font-display text-2xl font-bold text-cocoa-800">
          Budget tracker
        </h2>
        <p className="text-xs text-cocoa-500">
          Costs are estimates derived from OpenStreetMap categories and always
          shown as ranges — never quoted prices.
        </p>
      </header>

      <BudgetSetupPanel
        settings={settings}
        onChange={budget.updateSettings}
        onReset={budget.resetBudget}
        budgetActive={budget.budgetActive}
      />

      {/* Explainable summary — why this plan fits (or doesn't). */}
      <section
        className={`rounded-3xl border p-5 ${
          plan.overBudget
            ? "border-amber-200 bg-amber-50"
            : "border-cocoa-100 bg-coral-50"
        }`}
      >
        <p className="text-[11px] font-semibold uppercase tracking-widest text-cocoa-500">
          The plan
        </p>
        <p className="mt-1 text-sm font-semibold text-cocoa-800">
          {plan.summary}
        </p>
        <ul className="mt-3 space-y-1.5 text-xs text-cocoa-600">
          {plan.days.map((day) => (
            <li key={day.day}>
              <span className="font-semibold text-cocoa-800">
                Day {day.day}:
              </span>{" "}
              {day.reason}
            </li>
          ))}
        </ul>
        {plan.droppedStops.length > 0 ? (
          <p className="mt-3 text-[11px] text-cocoa-500">
            {plan.droppedStops.length} other mapped place
            {plan.droppedStops.length === 1 ? "" : "s"} left off — see “To be
            planned”.
          </p>
        ) : null}
      </section>

      <BudgetMeter plan={plan} status={status} settings={settings} />

      <TripActions
        tripKey={template.id}
        defaultName={template.title}
        city={city}
        travelStyle={template.travelStyle}
        plan={plan}
        settings={settings}
        progress={budget.progress}
        status={status}
        tips={template.tips}
        hotel={hotel}
      />
    </div>
  );
}

function StaySection({
  tripKey,
  city,
  selectedHotel,
  onSelect,
}: {
  tripKey: string;
  city: City;
  selectedHotel: Hotel | null;
  onSelect: (hotel: Hotel | null) => void;
}) {
  const [area, setArea] = useState("");
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guests, setGuests] = useState("2");
  const [bookings, setBookings] = useState<Record<string, boolean>>({});
  const bookingKey = `traveler:booking:${tripKey}`;

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(bookingKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        checkIn?: string;
        checkOut?: string;
        guests?: string;
        bookings?: Record<string, boolean>;
      };
      setCheckIn(saved.checkIn ?? "");
      setCheckOut(saved.checkOut ?? "");
      setGuests(saved.guests ?? "2");
      setBookings(saved.bookings ?? {});
    } catch {
      // Booking progress is optional and can remain in this session.
    }
  }, [bookingKey]);

  function saveBookingProgress(
    nextBookings: Record<string, boolean>,
    nextCheckIn = checkIn,
    nextCheckOut = checkOut,
    nextGuests = guests
  ) {
    setBookings(nextBookings);
    try {
      window.localStorage.setItem(
        bookingKey,
        JSON.stringify({
          checkIn: nextCheckIn,
          checkOut: nextCheckOut,
          guests: nextGuests,
          bookings: nextBookings,
        })
      );
    } catch {
      // The UI still reflects changes for the current session.
    }
  }

  async function searchHotels(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const areaQuery = area.trim();
    const query = areaQuery
      ? `hotel near ${areaQuery}, ${city.name}, ${city.country}`
      : `hotel in ${city.name}, ${city.country}`;

    setLoading(true);
    setSearched(true);
    setError(null);
    try {
      const hotelParams = new URLSearchParams({ q: query });
      if (checkIn) hotelParams.set("checkIn", checkIn);
      if (checkOut) hotelParams.set("checkOut", checkOut);
      hotelParams.set("guests", guests);
      const response = await fetch(`/api/hotels?${hotelParams.toString()}`);
      const data = (await response.json()) as {
        hotels?: Hotel[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "Hotel search failed.");
      }
      setHotels(data.hotels ?? []);
    } catch (err) {
      setHotels([]);
      setError(err instanceof Error ? err.message : "Hotel search failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <h2 className="font-display text-2xl font-bold text-cocoa-800">
          Find a stay
        </h2>
        <p className="text-xs leading-5 text-cocoa-500">
          Search a neighborhood or landmark, then select one hotel for this
          trip. Results come from OpenStreetMap and may not include live prices.
        </p>
      </header>

      <section className="rounded-2xl border border-cocoa-100 bg-coral-50 p-4">
        <p className="text-[10px] font-bold uppercase tracking-widest text-cocoa-500">
          Booking details
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block">
            <span className="text-xs font-semibold text-cocoa-700">Check-in</span>
            <input
              type="date"
              value={checkIn}
              onChange={(event) => {
                setCheckIn(event.target.value);
                saveBookingProgress(bookings, event.target.value, checkOut, guests);
              }}
              className="form-input mt-1"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-cocoa-700">Check-out</span>
            <input
              type="date"
              value={checkOut}
              min={checkIn || undefined}
              onChange={(event) => {
                setCheckOut(event.target.value);
                saveBookingProgress(bookings, checkIn, event.target.value, guests);
              }}
              className="form-input mt-1"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-cocoa-700">Guests</span>
            <select
              value={guests}
              onChange={(event) => {
                setGuests(event.target.value);
                saveBookingProgress(bookings, checkIn, checkOut, event.target.value);
              }}
              className="form-input mt-1"
            >
              {[1, 2, 3, 4, 5, 6].map((count) => (
                <option key={count} value={count}>
                  {count} guest{count === 1 ? "" : "s"}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {selectedHotel ? (
        <article className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          {selectedHotel.photoUrl ? (
            <img
              src={selectedHotel.photoUrl}
              alt={selectedHotel.name}
              className="mb-3 h-44 w-full rounded-xl object-cover"
              onError={(event) => {
                event.currentTarget.onerror = null;
                event.currentTarget.src =
                  "https://images.unsplash.com/photo-1566073771259-6a8506099945";
              }}
            />
          ) : null}
          <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
            Selected stay
          </p>
          <h3 className="mt-1 font-display text-lg font-bold text-cocoa-800">
            {selectedHotel.name}
          </h3>
          {selectedHotel.address ? (
            <p className="mt-1 text-xs text-cocoa-600">{selectedHotel.address}</p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-3">
            <a
              href={`https://www.booking.com/searchresults.html?ss=${encodeURIComponent(
                `${selectedHotel.name}, ${city.name}, ${city.country}`
              )}${checkIn ? `&checkin=${checkIn}` : ""}${checkOut ? `&checkout=${checkOut}` : ""}&group_adults=${guests}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-coral-600 hover:underline"
            >
              Search rooms →
            </a>
            <a
              href={selectedHotel.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-coral-600 hover:underline"
            >
              View on OpenStreetMap →
            </a>
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="text-xs font-semibold text-cocoa-500 hover:text-red-700 hover:underline"
            >
              Remove
            </button>
          </div>
        </article>
      ) : null}

      <form onSubmit={searchHotels} className="flex gap-2">
        <label className="block flex-1">
          <span className="sr-only">Search area</span>
          <input
            type="search"
            value={area}
            onChange={(event) => setArea(event.target.value)}
            placeholder={`Area or landmark in ${city.name}`}
            className="form-input"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="btn-primary flex-shrink-0 !px-4"
        >
          {loading ? "Searching…" : "Search"}
        </button>
      </form>

      <section className="rounded-2xl border border-cocoa-100 bg-white p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-cocoa-500">
              Trip booking flow
            </p>
            <h3 className="mt-1 font-display text-lg font-bold text-cocoa-800">
              Before departure
            </h3>
          </div>
          <span className="text-xs font-semibold text-coral-600">
            {Object.values(bookings).filter(Boolean).length}/5 complete
          </span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[
            ["hotel", "Book the selected hotel"],
            ["transport", "Confirm flights or train tickets"],
            ["airport", "Arrange airport or station transfer"],
            ["activities", "Reserve paid activities"],
            ["insurance", "Add travel insurance"],
          ].map(([key, label]) => (
            <label
              key={key}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-cocoa-100 px-3 py-2.5 text-xs font-semibold text-cocoa-700"
            >
              <input
                type="checkbox"
                checked={Boolean(bookings[key])}
                onChange={(event) => {
                  saveBookingProgress({
                    ...bookings,
                    [key]: event.target.checked,
                  });
                }}
                className="h-4 w-4 accent-[#f17f67]"
              />
              {label}
            </label>
          ))}
        </div>
        {Object.values(bookings).filter(Boolean).length === 5 ? (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            Your main trip bookings are complete. Save the confirmation details and keep them offline.
          </p>
        ) : null}
      </section>

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          {error}
        </p>
      ) : null}

      {searched && !loading && !error && hotels.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-cocoa-200 p-5 text-sm text-cocoa-500">
          No stays matched that area. Try a broader neighborhood or city centre.
        </p>
      ) : null}

      {hotels.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {hotels.map((hotel) => {
            const isSelected = selectedHotel?.id === hotel.id;
            return (
              <article
                key={hotel.id}
                className={`rounded-2xl border p-4 ${
                  isSelected
                    ? "border-coral-400 bg-coral-50"
                    : "border-cocoa-100 bg-white"
                }`}
              >
                {hotel.photoUrl ? (
                  <div className="relative mb-3 h-36 overflow-hidden rounded-xl bg-cocoa-100">
                    <img
                      src={hotel.photoUrl}
                      alt={hotel.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      onError={(event) => {
                        event.currentTarget.onerror = null;
                        event.currentTarget.src =
                          "https://images.unsplash.com/photo-1566073771259-6a8506099945";
                      }}
                    />
                  </div>
                ) : null}
                <p className="text-[10px] font-bold uppercase tracking-widest text-coral-600">
                  {hotel.category.replaceAll("_", " ")}
                </p>
                <h3 className="mt-1 line-clamp-2 font-display text-base font-bold text-cocoa-800">
                  {hotel.name}
                </h3>
                {hotel.address ? (
                  <p className="mt-1 line-clamp-2 text-xs text-cocoa-500">
                    {hotel.address}
                  </p>
                ) : null}
                {(hotel.rating || hotel.pricePerNight) ? (
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold text-cocoa-600">
                    {hotel.rating ? (
                      <span>★ {hotel.rating.toFixed(1)}{hotel.reviewCount ? ` (${hotel.reviewCount})` : ""}</span>
                    ) : null}
                    {hotel.pricePerNight ? (
                      <span>{hotel.currency ?? "EUR"} {hotel.pricePerNight} / night</span>
                    ) : null}
                  </div>
                ) : null}
                <div className="mt-3 flex items-center justify-between gap-2">
                  <a
                    href={hotel.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-semibold text-cocoa-500 hover:text-coral-600 hover:underline"
                  >
                    View hotel
                  </a>
                  <button
                    type="button"
                    onClick={() => onSelect(hotel)}
                    className={isSelected ? "btn-ghost !px-3 !py-1.5 text-xs" : "btn-primary !px-3 !py-1.5 text-xs"}
                  >
                    {isSelected ? "Selected" : "Select"}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function PlanSection({
  unmatchedPlaces,
  cityId,
  cityName,
}: {
  unmatchedPlaces: Place[];
  cityId: string;
  cityName: string;
}) {
  return (
    <>
      <header className="space-y-2">
        <h2 className="font-display text-2xl font-bold text-cocoa-800">
          To be planned
        </h2>
        <p className="text-xs text-cocoa-500">
          {unmatchedPlaces.length === 0
            ? "All curated places are already on the schedule. Add more from the city map."
            : `${unmatchedPlaces.length} place${
                unmatchedPlaces.length === 1 ? "" : "s"
              } in ${cityName} that aren't on the schedule yet — drag/drop to be added in a future release.`}
        </p>
        <Link
          href={`/cities/${cityId}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-coral-600 hover:underline"
        >
          + Add places from the {cityName} map →
        </Link>
      </header>

      {unmatchedPlaces.length > 0 ? (
        <ol className="space-y-3">
          {unmatchedPlaces.map((place, idx) => (
            <TripCheckpoint
              key={place.id}
              idx={idx}
              activity={place.name}
              matchedPlace={place}
            />
          ))}
        </ol>
      ) : null}
    </>
  );
}

function NotesSection({
  itinerary,
  notes,
  onNoteChange,
}: {
  itinerary: TripTemplate["itinerary"];
  notes: Record<number, string>;
  onNoteChange: (dayIdx: number, text: string) => void;
}) {
  return (
    <>
      <header className="space-y-2">
        <h2 className="font-display text-2xl font-bold text-cocoa-800">Notes</h2>
        <p className="text-xs text-cocoa-500">
          Per-day notes save to your browser. Clear browser data to reset.
        </p>
      </header>

      <div className="space-y-3">
        {itinerary.map((day, idx) => (
          <article
            key={day.day}
            className="rounded-2xl border border-cocoa-100 bg-white p-4 shadow-sm"
          >
            <h3 className="font-display text-base font-semibold text-cocoa-800">
              Day {day.day} · {day.title}
            </h3>
            <textarea
              value={notes[idx] ?? ""}
              onChange={(e) => onNoteChange(idx, e.target.value)}
              placeholder="Anything you want to remember for this day…"
              className="form-input mt-2 min-h-[100px] text-sm"
            />
          </article>
        ))}
      </div>
    </>
  );
}
