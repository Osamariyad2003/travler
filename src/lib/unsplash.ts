import type { Photo } from "./types";

/**
 * Unsplash — high-quality stock photography. Server-side only — the access
 * key is read from process.env, never bundled into the client. Only the
 * Access Key is required; the Secret Key is for OAuth flows we don't use,
 * and putting it in this app would broaden the blast radius if leaked.
 *
 * Free tier: 50 requests/hour on demo apps, 5,000/hour on production-approved
 * apps. Results are cached for 24h via Next's fetch cache so the same query
 * hits Unsplash at most once per day.
 *
 * Attribution requirement: every rendered photo must credit the
 * photographer with a UTM-tagged link. The `Photo` shape we return covers it.
 */

const RAW_TOKEN = process.env.UNSPLASH_ACCESS_KEY?.trim();
const TOKEN = RAW_TOKEN ? RAW_TOKEN.replace(/^['"]|['"]$/g, "") : undefined;
const SOURCE = "Unsplash";
const UTM = "?utm_source=traveler&utm_medium=referral";
const REQUEST_TIMEOUT_MS = 8000;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_CONCURRENCY = 5;
const BULK_RESERVE_QUOTA = 8;

export const isUnsplashConfigured = Boolean(TOKEN);

// Circuit breaker: once Unsplash tells us the key is invalid (401/403) or
// we're rate-limited (429 / 403 rate limit), stop firing further requests until
// this expires instead of letting every one of the ~100+ per-page photo
// lookups round-trip and time out individually.
let unavailableUntil = 0;
const AUTH_ERROR_BACKOFF_MS = 10 * 60 * 1000; // invalid key — retry occasionally in case it's fixed
const RATE_LIMIT_BACKOFF_MS = 60 * 60 * 1000; // 429 / quota exhausted — Unsplash resets hourly

// Track Unsplash's remaining hourly quota from response headers so bulk
// pages never blow past the 50 req/hr demo cap on a cold boot (e.g. Render).
let rateLimitRemaining: number | null = null;
let rateLimitWindowResetAt = 0;

interface CacheEntry {
  photos: Photo[];
  expiresAt: number;
}

const memCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<Photo[]>>();

interface SearchOptions {
  /** Minimum remaining hourly quota required before issuing a live request. */
  reserveQuota?: number;
}

export interface BatchPhotoOptions {
  /**
   * Maximum number of uncached live API calls this batch may trigger.
   * Cached queries are still returned without counting toward this limit.
   */
  maxLive?: number;
  /** Keep this many hourly requests in reserve for detail pages. */
  reserveQuota?: number;
  /** Max concurrent live requests in flight for this batch. */
  concurrency?: number;
}

interface UnsplashRaw {
  id: string;
  alt_description: string | null;
  description: string | null;
  urls: { small: string; regular: string; full: string };
  user: { name: string; links: { html: string } };
  links: { html: string };
}

function adapt(raw: UnsplashRaw, fallbackAlt: string): Photo {
  return {
    id: raw.id,
    url: raw.urls.regular,
    alt: raw.alt_description ?? raw.description ?? fallbackAlt,
    credit: {
      name: raw.user.name,
      profileUrl: `${raw.user.links.html}${UTM}`,
    },
    sourceName: SOURCE,
    sourceUrl: `${raw.links.html}${UTM}`,
  };
}

function cacheKeyFor(query: string, count: number): string {
  return `${query.trim().toLowerCase()}|${count}`;
}

function getCached(query: string, count: number): Photo[] | null {
  const entry = memCache.get(cacheKeyFor(query, count));
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    memCache.delete(cacheKeyFor(query, count));
    return null;
  }
  return entry.photos;
}

function hasQuota(reserveQuota: number): boolean {
  if (rateLimitRemaining === null) return true;
  if (Date.now() >= rateLimitWindowResetAt) {
    rateLimitRemaining = null;
    return true;
  }
  return rateLimitRemaining > reserveQuota;
}

function updateRateLimitFromHeaders(res: Response): void {
  const remainingHeader = res.headers.get("x-ratelimit-remaining");
  if (remainingHeader !== null) {
    const parsed = Number.parseInt(remainingHeader, 10);
    if (Number.isFinite(parsed)) {
      rateLimitRemaining = parsed;
      rateLimitWindowResetAt = Date.now() + RATE_LIMIT_BACKOFF_MS;
    }
  }
}

export async function searchUnsplash(
  query: string,
  count = 1,
  options: SearchOptions = {}
): Promise<Photo[]> {
  if (!TOKEN) return [];

  const perPage = Math.max(1, Math.min(30, count));
  const cached = getCached(query, perPage);
  if (cached) return cached;

  const key = cacheKeyFor(query, perPage);
  const existing = inFlight.get(key);
  if (existing) return existing;

  const reserveQuota = options.reserveQuota ?? 0;
  if (Date.now() < unavailableUntil || !hasQuota(reserveQuota)) {
    return [];
  }

  const task = (async (): Promise<Photo[]> => {
    const url = new URL("https://api.unsplash.com/search/photos");
    url.searchParams.set("query", query);
    url.searchParams.set("per_page", String(perPage));
    url.searchParams.set("orientation", "landscape");
    url.searchParams.set("content_filter", "high");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        headers: {
          Authorization: `Client-ID ${TOKEN}`,
          "Accept-Version": "v1",
        },
        next: { revalidate: 60 * 60 * 24 },
        signal: controller.signal,
      });
      updateRateLimitFromHeaders(res);

      if (!res.ok) {
        console.warn(`Unsplash ${res.status} for "${query}"`);
        if (res.status === 429 || (res.status === 403 && rateLimitRemaining === 0)) {
          rateLimitRemaining = 0;
          rateLimitWindowResetAt = Date.now() + RATE_LIMIT_BACKOFF_MS;
          unavailableUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
        } else if (res.status === 401 || res.status === 403) {
          unavailableUntil = Date.now() + AUTH_ERROR_BACKOFF_MS;
        }
        return [];
      }

      const data = (await res.json()) as { results?: UnsplashRaw[] };
      const photos = (data.results ?? []).map((p) => adapt(p, query));
      memCache.set(key, { photos, expiresAt: Date.now() + CACHE_TTL_MS });
      return photos;
    } catch (err) {
      console.warn("Unsplash request failed", err);
      return [];
    } finally {
      clearTimeout(timeout);
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, task);
  return task;
}

export async function fetchOnePhoto(
  query: string,
  options: SearchOptions = {}
): Promise<Photo | null> {
  const [first] = await searchUnsplash(query, 1, options);
  return first ?? null;
}

export async function fetchPhotosByQueries(
  queries: string[],
  options: BatchPhotoOptions = {}
): Promise<Array<Photo | null>> {
  if (!TOKEN || queries.length === 0) {
    return queries.map(() => null);
  }

  const maxLive = options.maxLive ?? queries.length;
  const reserveQuota = options.reserveQuota ?? 0;
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);

  const results: Array<Photo | null> = new Array(queries.length).fill(null);
  const pendingIndices: number[] = [];
  const seenUncachedKeys = new Set<string>();

  for (let i = 0; i < queries.length; i++) {
    const cached = getCached(queries[i], 1);
    if (cached) {
      results[i] = cached[0] ?? null;
    } else {
      pendingIndices.push(i);
    }
  }

  let liveIssued = 0;
  let cursor = 0;

  async function worker() {
    while (cursor < pendingIndices.length) {
      const idx = pendingIndices[cursor++];
      const query = queries[idx];
      const key = cacheKeyFor(query, 1);

      const isAlreadyInFlight = inFlight.has(key) || seenUncachedKeys.has(key);
      if (!isAlreadyInFlight) {
        if (liveIssued >= maxLive || !hasQuota(reserveQuota)) {
          continue;
        }
        seenUncachedKeys.add(key);
        liveIssued++;
      }

      results[idx] = await fetchOnePhoto(query, { reserveQuota });
    }
  }

  const workerCount = Math.min(concurrency, pendingIndices.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

export { BULK_RESERVE_QUOTA };
