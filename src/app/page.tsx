import DestinationGallery from "@/components/home/DestinationGallery";
import HeroCarousel, {
  type HeroSlide,
} from "@/components/home/HeroCarousel";
import TripPlannerSection from "@/components/home/TripPlannerSection";
import WorkflowShowcase from "@/components/home/WorkflowShowcase";
import CityPicker from "@/components/map/CityPicker";
import { APP_NAME, DEFAULT_CITY_ID } from "@/lib/constants";
import { fetchCities, fetchTripTemplates } from "@/lib/firestore";
import { fetchOneVideo, isPexelsConfigured } from "@/lib/pexels";
import {
  fetchPhotosByQueries,
  isUnsplashConfigured,
} from "@/lib/unsplash";

export const dynamic = "force-dynamic";

// Fisher-Yates shuffle driven by a seeded PRNG (mulberry32) instead of
// Math.random — same seed always produces the same order.
function seededShuffle<T>(items: T[], seed: number): T[] {
  let state = seed;
  const rand = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

// Fresh seed per request — every refresh picks a different subset of the
// city pool, so the hero videos actually change on each load. The pool is
// small (12 cities) so the Pexels/Unsplash fetch cache still gets hit for
// most queries most of the time; only the exact subset the viewer sees
// shifts.
function requestSeed(): number {
  return (Math.random() * 0x7fffffff) | 0;
}

// Preferred hero cities — visually striking, well-represented on Pexels.
// Used as a priority tier; if the full `cities` list is bigger we fill the
// rest of the pool from there, so every refresh can draw from dozens of
// candidates (not the same handful repeating).
const HERO_PREFERRED_IDS = [
  "bangkok", "istanbul", "mexico-city", "cape-town",
  "lisbon", "hanoi", "medellin", "tbilisi",
  "marrakech", "budapest", "kyoto", "buenos-aires",
];

export default async function HomePage() {
  const [cities, templates] = await Promise.all([
    fetchCities(),
    fetchTripTemplates(),
  ]);

  const featured =
    cities.find((c) => c.id === DEFAULT_CITY_ID) ?? cities[0] ?? null;

  // Hero selection: pick 4 random cities per request from a candidate pool
  // of up to 80 cities (preferred ids first, the rest of the catalogue
  // behind them). We only fetch Pexels for the 4 we'll actually show —
  // fetching 80 videos per request would blow past Pexels rate limits —
  // and the random seed re-rolls per request, so every refresh calls
  // another 4 videos.
  const HERO_FETCH_COUNT = 4;
  const HERO_POOL_CAP = 80;
  const preferred = HERO_PREFERRED_IDS.map((id) =>
    cities.find((c) => c.id === id)
  ).filter((c): c is (typeof cities)[number] => Boolean(c));
  const preferredIds = new Set(preferred.map((c) => c.id));
  const rest = cities.filter((c) => !preferredIds.has(c.id));
  const fullPool = [...preferred, ...rest].slice(0, HERO_POOL_CAP);
  const heroCities =
    fullPool.length >= HERO_FETCH_COUNT
      ? seededShuffle(fullPool, requestSeed()).slice(0, HERO_FETCH_COUNT)
      : fullPool.slice(0, HERO_FETCH_COUNT);

  // A Pexels video per hero city, with a same-query Unsplash photo as the
  // <video poster> / no-video-configured fallback.
  const [videoResults, videoPhotos] = await Promise.all([
    isPexelsConfigured
      ? Promise.all(
        heroCities.map((c) => fetchOneVideo(`${c.name} ${c.country} city`))
      )
      : Promise.resolve(heroCities.map(() => null)),
    isUnsplashConfigured
      ? fetchPhotosByQueries(
        heroCities.map((c) => `${c.name} ${c.country} travel`)
      )
      : Promise.resolve(heroCities.map(() => null)),
  ]);

  // Second-chance lookup: any slide that got neither a video nor a photo
  // (e.g. Panaji — Pexels/Unsplash have no hit for the exact city query)
  // retries with broader queries so the hero never falls back to the plain
  // gradient placeholder.
  const needsFallback = heroCities
    .map((_, i) => (!videoResults[i] && !videoPhotos[i] ? i : -1))
    .filter((i) => i >= 0);
  if (needsFallback.length > 0) {
    const [fbVideos, fbPhotos] = await Promise.all([
      isPexelsConfigured
        ? Promise.all(
          needsFallback.map((i) =>
            fetchOneVideo(`${heroCities[i].country} cityscape`).then(
              (v) => v ?? fetchOneVideo("travel cityscape")
            )
          )
        )
        : Promise.resolve(needsFallback.map(() => null)),
      isUnsplashConfigured
        ? fetchPhotosByQueries(
          needsFallback.map((i) => `${heroCities[i].country} city skyline`)
        )
        : Promise.resolve(needsFallback.map(() => null)),
    ]);
    needsFallback.forEach((heroIdx, fbIdx) => {
      videoResults[heroIdx] = videoResults[heroIdx] ?? fbVideos[fbIdx] ?? null;
      videoPhotos[heroIdx] = videoPhotos[heroIdx] ?? fbPhotos[fbIdx] ?? null;
    });
  }

  const slides: HeroSlide[] = heroCities.map((city, idx) => ({
    city,
    photo: videoPhotos[idx] ?? null,
    video: videoResults[idx] ?? null,
  }));

  // Workflow showcase card backdrops — themed to what each card is actually
  // about, rather than reusing arbitrary city photos.
  const workflowQueries = [
    "travel photography camera",
    "travel planning notebook desk",
    "city map navigation",
  ];
  const workflowPhotos = isUnsplashConfigured
    ? await fetchPhotosByQueries(workflowQueries)
    : workflowQueries.map(() => null);
  const workflowImages = {
    shoot: workflowPhotos[0] ?? null,
    "call-sheets": workflowPhotos[1] ?? null,
    locations: workflowPhotos[2] ?? null,
  };

  return (
    <div>
      {/* Cinematic hero carousel */}
      <HeroCarousel slides={slides} />

      {/* Booking-style picker overlapping the hero */}
      <div className="relative z-20 mx-auto -mt-16 max-w-6xl px-6 sm:-mt-12">
        <CityPicker
          cities={cities}
          defaultCityId={featured?.id}
          ctaLabel="Plan trip"
        />
      </div>

      {/* Tagline + value props */}
      <section className="mx-auto mt-24 max-w-7xl px-6">
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <span className="inline-block rounded-full bg-coral-100 px-4 py-1.5 text-xs font-semibold uppercase tracking-widest text-coral-600">
            Why Traveler
          </span>
          <h2 className="mt-5 font-display text-3xl font-semibold text-cocoa-800 sm:text-4xl lg:text-5xl">
            Travel further on a smaller budget.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-cocoa-500 sm:text-lg">
            {APP_NAME} helps budget travellers plan with free activities, cheap
            food, walking routes, and honest local tips — on a simple 2D map.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {[
            {
              title: "Free activities",
              body: "Walks, viewpoints, and free attractions in every city.",
              icon: (
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z" />
                </svg>
              ),
              accent: "from-emerald-400 to-emerald-600",
            },
            {
              title: "Cheap food",
              body: "Honest budget ranges and dish-level local tips.",
              icon: (
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8.25v-1.5m0 1.5c-1.355 0-2.697.056-4.024.166C6.845 8.51 6 9.473 6 10.608v2.513m6-4.87c1.355 0 2.697.055 4.024.165C17.155 8.51 18 9.473 18 10.608v2.513m-3-4.87v-1.5m-6 1.5v-1.5m12 9.75l-1.5.75a3.354 3.354 0 01-3 0 3.354 3.354 0 00-3 0 3.354 3.354 0 01-3 0 3.354 3.354 0 00-3 0 3.354 3.354 0 01-3 0L3 16.5m15-3.38a48.474 48.474 0 00-6-.37c-2.032 0-4.034.125-6 .37" />
                </svg>
              ),
              accent: "from-amber-400 to-orange-500",
            },
            {
              title: "Safety + scams",
              body: "Crowd-sourced warnings about scams in the city centre.",
              icon: (
                <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
                </svg>
              ),
              accent: "from-blue-400 to-indigo-500",
            },
          ].map((item) => (
            <article
              key={item.title}
              className="group relative overflow-hidden rounded-3xl bg-white p-7 shadow-soft ring-1 ring-cocoa-100/60 transition-all duration-300 hover:-translate-y-1 hover:shadow-card hover:ring-coral-200"
            >
              <div className={`mb-5 inline-flex rounded-2xl bg-gradient-to-br ${item.accent} p-3 text-white shadow-sm`}>
                {item.icon}
              </div>
              <p className="font-display text-xl font-semibold text-cocoa-800 sm:text-2xl">
                {item.title}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-cocoa-500">{item.body}</p>
              <div className="absolute -bottom-1 -right-1 h-24 w-24 rounded-full bg-coral-50 opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
            </article>
          ))}
        </div>
      </section>

      <WorkflowShowcase images={workflowImages} />

      <DestinationGallery cities={cities} />

      <TripPlannerSection templates={templates} cities={cities} />
    </div>
  );
}
