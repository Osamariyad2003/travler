import { NextResponse } from "next/server";

import type { Hotel } from "@/lib/types";
import { geocodeCity } from "@/lib/geo";
import { fetchOnePhoto } from "@/lib/unsplash";

export const dynamic = "force-dynamic";

const USER_AGENT = "Traveler-App/0.1 (https://github.com/traveler)";

async function ensureHotelMedia(hotels: Hotel[], query: string): Promise<Hotel[]> {
  return Promise.all(
    hotels.map(async (hotel, index) => {
      if (hotel.photoUrl) return hotel;
      const photo = await fetchOnePhoto(
        `${hotel.name} ${query} hotel`,
        { reserveQuota: index === 0 ? 1 : 0 }
      );
      return {
        ...hotel,
        photoUrl:
          photo?.url ??
          "https://images.unsplash.com/photo-1566073771259-6a8506099945",
        sourceUrl:
          hotel.sourceUrl ||
          `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(hotel.name)}`,
      };
    })
  );
}

async function rapidApiTripAdvisorSearch(
  query: string,
  checkIn: string | null,
  checkOut: string | null,
  guests: number
): Promise<Hotel[]> {
  const key =
    process.env.RAPIDAPI_HOTEL_KEY?.trim() ||
    process.env.RAPIDAPI_BOOKING_KEY?.trim() ||
    process.env.RAPIDAPI_KEY?.trim();
  if (!key) return [];

  const host =
    process.env.RAPIDAPI_HOTEL_HOST?.trim() ||
    process.env.RAPIDAPI_BOOKING_HOST?.trim() ||
    process.env.RAPIDAPI_HOST?.trim() ||
    "tripadvisor16.p.rapidapi.com";
  const headers = {
    "X-RapidAPI-Key": key,
    "X-RapidAPI-Host": host,
  };

  const cleanedQuery = query
    .replace(/^hotel(?: near| in)?\s*/i, "")
    .replace(/,\s*[A-Z]{2}$/i, "");
  const locationUrl = new URL(`https://${host}/api/v1/hotels/searchLocation`);
  locationUrl.searchParams.set("query", cleanedQuery);
  const locationResponse = await fetch(locationUrl, {
    headers,
    next: { revalidate: 300 },
  });
  if (!locationResponse.ok) return [];
  const locationData = (await locationResponse.json()) as {
    data?: Array<Record<string, unknown>>;
  };
  const location = locationData.data?.[0];
  if (!location?.geoId) return [];

  const searchUrl = new URL(`https://${host}/api/v1/hotels/searchHotels`);
  searchUrl.searchParams.set("geoId", String(location.geoId));
  if (checkIn) searchUrl.searchParams.set("checkIn", checkIn);
  if (checkOut) searchUrl.searchParams.set("checkOut", checkOut);
  searchUrl.searchParams.set("pageNumber", "1");
  searchUrl.searchParams.set("currencyCode", "USD");
  searchUrl.searchParams.set("adults", String(Math.max(1, guests)));

  const searchResponse = await fetch(searchUrl, {
    headers,
    next: { revalidate: 60 },
  });
  if (!searchResponse.ok) return [];

  const searchData = (await searchResponse.json()) as {
    data?: {
      data?: Array<Record<string, unknown>>;
    };
  };
  const rawHotels = searchData.data?.data ?? [];

  return rawHotels
    .map((item) => {
      const name = String(item.title ?? "Unnamed stay").replace(/^\d+\.\s*/, "");
      const bubbleRating = item.bubbleRating as Record<string, unknown> | undefined;
      const commerce = item.commerceInfo as Record<string, unknown> | undefined;
      const photos = item.cardPhotos as Array<Record<string, unknown>> | undefined;
      const firstPhoto = photos?.[0]?.sizes as Record<string, unknown> | undefined;
      const template = String(firstPhoto?.urlTemplate ?? "");
      const photoUrl = template
        ? template.replace("{width}", "800").replace("{height}", "500")
        : undefined;
      const priceText = String(item.priceForDisplay ?? "").replace(/[^0-9.]/g, "");
      const bookingUrl =
        typeof commerce?.externalUrl === "string"
          ? commerce.externalUrl
          : `https://www.tripadvisor.com/Hotel_Review-g${String(location.geoId)}-d${String(item.id)}-Reviews`;

      return {
        id: String(item.id ?? name),
        name,
        photoUrl,
        latitude: 31.9534,
        longitude: 35.945,
        address: String(location.secondaryText ?? cleanedQuery),
        category: "hotel",
        sourceUrl: bookingUrl,
        rating: Number(bubbleRating?.rating) || undefined,
        reviewCount: Number(String(bubbleRating?.count ?? "").replace(/[^0-9]/g, "")) || undefined,
        pricePerNight: priceText || undefined,
        currency: "USD",
        available: true,
      } satisfies Hotel;
    });
}

// ── Foursquare Places API ──────────────────────────────────────────────────
async function foursquareHotelSearch(query: string): Promise<Hotel[]> {
  const key = process.env.FOURSQUARE_API_KEY?.trim();
  if (!key) return [];

  const geo = await geocodeCity(query);
  if (!geo) return [];

  const url = new URL("https://api.foursquare.com/v3/places/search");
  url.searchParams.set("ll", `${geo.latitude},${geo.longitude}`);
  url.searchParams.set("radius", "8000");
  url.searchParams.set("categories", "19014,19013,19012,19011,19009,19010");
  url.searchParams.set("limit", "20");
  url.searchParams.set("fields", "fsq_id,name,geocodes,location,rating,photos,website,categories");

  const res = await fetch(url, {
    headers: {
      Authorization: key,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    results?: Array<{
      fsq_id: string;
      name: string;
      geocodes?: { main?: { latitude: number; longitude: number } };
      location?: { formatted_address?: string; address?: string; locality?: string; country?: string };
      rating?: number;
      photos?: Array<{ prefix: string; suffix: string }>;
      website?: string;
      categories?: Array<{ name: string }>;
    }>;
  };

  return (data.results ?? [])
    .map((place) => {
      const coords = place.geocodes?.main;
      if (!coords) return null;
      const photo = place.photos?.[0];
      const photoUrl = photo ? `${photo.prefix}800x500${photo.suffix}` : undefined;
      const category = place.categories?.[0]?.name ?? "hotel";

      return {
        id: `fsq-${place.fsq_id}`,
        name: place.name,
        photoUrl,
        latitude: coords.latitude,
        longitude: coords.longitude,
        address:
          place.location?.formatted_address ??
          [place.location?.address, place.location?.locality, place.location?.country].filter(Boolean).join(", ") ??
          geo.name,
        category,
        sourceUrl:
          place.website ??
          `https://foursquare.com/v/${place.fsq_id}`,
        rating: place.rating ? place.rating / 2 : undefined,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

// ── Google Places (Nearby Search) ──────────────────────────────────────────
async function googlePlacesHotelSearch(query: string): Promise<Hotel[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!key) return [];

  const geo = await geocodeCity(query);
  if (!geo) return [];

  const url = new URL("https://maps.googleapis.com/maps/api/place/nearbysearch/json");
  url.searchParams.set("location", `${geo.latitude},${geo.longitude}`);
  url.searchParams.set("radius", "8000");
  url.searchParams.set("type", "lodging");
  url.searchParams.set("key", key);

  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    results?: Array<{
      place_id: string;
      name: string;
      geometry?: { location?: { lat: number; lng: number } };
      vicinity?: string;
      rating?: number;
      user_ratings_total?: number;
      photos?: Array<{ photo_reference: string }>;
      price_level?: number;
      business_status?: string;
    }>;
  };

  return (data.results ?? [])
    .filter((p) => p.business_status !== "CLOSED_PERMANENTLY")
    .slice(0, 20)
    .map((place) => {
      const loc = place.geometry?.location;
      if (!loc) return null;
      const photoRef = place.photos?.[0]?.photo_reference;
      const photoUrl = photoRef
        ? `https://maps.googleapis.com/maps/api/place/photo?maxwidth=800&photo_reference=${photoRef}&key=${key}`
        : undefined;
      const priceTier = place.price_level != null
        ? ["Budget", "Economy", "Mid-range", "Upscale", "Luxury"][place.price_level]
        : undefined;

      return {
        id: `gp-${place.place_id}`,
        name: place.name,
        photoUrl,
        latitude: loc.lat,
        longitude: loc.lng,
        address: place.vicinity ?? geo.name,
        category: priceTier ?? "lodging",
        sourceUrl: `https://www.google.com/maps/place/?q=place_id:${place.place_id}`,
        rating: place.rating,
        reviewCount: place.user_ratings_total,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

// ── Amadeus Hotel List API ─────────────────────────────────────────────────
let amadeusToken: { token: string; expiresAt: number } | null = null;

async function getAmadeusToken(): Promise<string | null> {
  const clientId = process.env.AMADEUS_API_KEY?.trim();
  const clientSecret = process.env.AMADEUS_API_SECRET?.trim();
  if (!clientId || !clientSecret) return null;

  if (amadeusToken && Date.now() < amadeusToken.expiresAt) {
    return amadeusToken.token;
  }

  const baseUrl = process.env.AMADEUS_BASE_URL?.trim() || "https://test.api.amadeus.com";
  const res = await fetch(`${baseUrl}/v1/security/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
    }),
    signal: AbortSignal.timeout(5_000),
  });
  if (!res.ok) return null;

  const data = (await res.json()) as { access_token: string; expires_in: number };
  amadeusToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in - 60) * 1000,
  };
  return amadeusToken.token;
}

async function amadeusHotelSearch(query: string): Promise<Hotel[]> {
  const token = await getAmadeusToken();
  if (!token) return [];

  const geo = await geocodeCity(query);
  if (!geo) return [];

  const baseUrl = process.env.AMADEUS_BASE_URL?.trim() || "https://test.api.amadeus.com";
  const url = new URL(`${baseUrl}/v1/reference-data/locations/hotels/by-geocode`);
  url.searchParams.set("latitude", String(geo.latitude));
  url.searchParams.set("longitude", String(geo.longitude));
  url.searchParams.set("radius", "8");
  url.searchParams.set("radiusUnit", "KM");
  url.searchParams.set("hotelSource", "ALL");

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    data?: Array<{
      hotelId: string;
      name: string;
      geoCode?: { latitude: number; longitude: number };
      address?: { countryCode?: string };
      distance?: { value: number; unit: string };
    }>;
  };

  return (data.data ?? [])
    .slice(0, 20)
    .map((hotel) => {
      const coords = hotel.geoCode;
      if (!coords) return null;

      return {
        id: `amadeus-${hotel.hotelId}`,
        name: hotel.name.replace(/\b\w/g, (c) => c.toUpperCase()),
        latitude: coords.latitude,
        longitude: coords.longitude,
        address: hotel.address?.countryCode
          ? `${geo.name}, ${hotel.address.countryCode}`
          : geo.name,
        category: "hotel",
        sourceUrl: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(hotel.name + " " + geo.name)}`,
        available: true,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

// ── Geoapify Places API ────────────────────────────────────────────────────
async function geoapifyHotelSearch(query: string): Promise<Hotel[]> {
  const key = process.env.GEOAPIFY_API_KEY?.trim();
  if (!key) return [];

  const geo = await geocodeCity(query);
  if (!geo) return [];

  const url = new URL("https://api.geoapify.com/v2/places");
  url.searchParams.set("categories", "accommodation.hotel,accommodation.hostel,accommodation.motel,accommodation.guest_house,accommodation.apartment");
  url.searchParams.set("filter", `circle:${geo.longitude},${geo.latitude},8000`);
  url.searchParams.set("limit", "20");
  url.searchParams.set("apiKey", key);

  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    features?: Array<{
      properties: {
        place_id: string;
        name?: string;
        lat: number;
        lon: number;
        formatted?: string;
        address_line1?: string;
        address_line2?: string;
        categories?: string[];
        website?: string;
        datasource?: { raw?: { stars?: string; rooms?: string } };
      };
    }>;
  };

  return (data.features ?? [])
    .map((f) => {
      const p = f.properties;
      if (!p.name) return null;

      const stars = p.datasource?.raw?.stars;
      const category = p.categories?.[0]?.replace("accommodation.", "") ?? "hotel";

      return {
        id: `geo-${p.place_id}`,
        name: stars ? `${p.name} (${stars}-star)` : p.name,
        latitude: p.lat,
        longitude: p.lon,
        address: p.address_line2 ?? p.formatted ?? geo.name,
        category: category.replace(/_/g, " "),
        sourceUrl:
          p.website ??
          `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(p.name + " " + geo.name)}`,
        rating: stars ? Number(stars) : undefined,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

// ── OpenTripMap API ────────────────────────────────────────────────────────
async function openTripMapHotelSearch(query: string): Promise<Hotel[]> {
  const key = process.env.OPENTRIPMAP_API_KEY?.trim();
  if (!key) return [];

  const geo = await geocodeCity(query);
  if (!geo) return [];

  const url = new URL("https://api.opentripmap.com/0.1/en/places/radius");
  url.searchParams.set("radius", "8000");
  url.searchParams.set("lon", String(geo.longitude));
  url.searchParams.set("lat", String(geo.latitude));
  url.searchParams.set("kinds", "accomodations");
  url.searchParams.set("rate", "3");
  url.searchParams.set("limit", "20");
  url.searchParams.set("apikey", key);

  const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) return [];

  const data = (await res.json()) as Array<{
    xid: string;
    name: string;
    point: { lon: number; lat: number };
    rate?: number;
    kinds?: string;
  }>;

  return (Array.isArray(data) ? data : [])
    .filter((p) => p.name)
    .map((place) => {
      const kinds = place.kinds ?? "";
      const category = kinds.includes("hotel")
        ? "hotel"
        : kinds.includes("hostel")
          ? "hostel"
          : kinds.includes("guest_house")
            ? "guest house"
            : "accommodation";

      return {
        id: `otm-${place.xid}`,
        name: place.name,
        latitude: place.point.lat,
        longitude: place.point.lon,
        address: geo.name,
        category,
        sourceUrl: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(place.name + " " + geo.name)}`,
        rating: place.rate ? Math.min(place.rate, 5) : undefined,
      } satisfies Hotel;
    });
}

// ── Booking.com via RapidAPI ───────────────────────────────────────────────
async function bookingComSearch(query: string): Promise<Hotel[]> {
  const key = process.env.RAPIDAPI_BOOKING_COM_KEY?.trim();
  if (!key) return [];

  const host = "booking-com15.p.rapidapi.com";
  const headers = { "X-RapidAPI-Key": key, "X-RapidAPI-Host": host };

  const destUrl = new URL(`https://${host}/api/v1/hotels/searchDestination`);
  destUrl.searchParams.set("query", query);
  const destRes = await fetch(destUrl, {
    headers,
    signal: AbortSignal.timeout(6_000),
  });
  if (!destRes.ok) return [];

  const destData = (await destRes.json()) as {
    data?: Array<{ dest_id?: string; search_type?: string; city_name?: string }>;
  };
  const dest = destData.data?.[0];
  if (!dest?.dest_id) return [];

  const searchUrl = new URL(`https://${host}/api/v1/hotels/searchHotels`);
  searchUrl.searchParams.set("dest_id", dest.dest_id);
  searchUrl.searchParams.set("search_type", dest.search_type ?? "CITY");
  searchUrl.searchParams.set("arrival_date", futureDate(1));
  searchUrl.searchParams.set("departure_date", futureDate(2));
  searchUrl.searchParams.set("adults", "2");
  searchUrl.searchParams.set("room_qty", "1");
  searchUrl.searchParams.set("page_number", "1");
  searchUrl.searchParams.set("currency_code", "USD");

  const searchRes = await fetch(searchUrl, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!searchRes.ok) return [];

  const searchData = (await searchRes.json()) as {
    data?: {
      hotels?: Array<{
        hotel_id?: number;
        property?: {
          name?: string;
          photoUrls?: string[];
          latitude?: number;
          longitude?: number;
          reviewScore?: number;
          reviewCount?: number;
          priceBreakdown?: { grossPrice?: { value?: number; currency?: string } };
        };
        accessibilityLabel?: string;
      }>;
    };
  };

  return (searchData.data?.hotels ?? [])
    .map((h) => {
      const p = h.property;
      if (!p?.name || !p.latitude || !p.longitude) return null;
      const price = p.priceBreakdown?.grossPrice;

      return {
        id: `bcom-${h.hotel_id}`,
        name: p.name,
        photoUrl: p.photoUrls?.[0],
        latitude: p.latitude,
        longitude: p.longitude,
        address: dest.city_name ?? query,
        category: "hotel",
        sourceUrl: `https://www.booking.com/hotel/index.html?hotel_id=${h.hotel_id}`,
        rating: p.reviewScore ? p.reviewScore / 2 : undefined,
        reviewCount: p.reviewCount,
        pricePerNight: price?.value ? String(Math.round(price.value)) : undefined,
        currency: price?.currency ?? "USD",
        available: true,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

// ── Makcorps Hotel Price Comparison (RapidAPI) ─────────────────────────────
async function makcorpsHotelSearch(query: string): Promise<Hotel[]> {
  const key = process.env.RAPIDAPI_MAKCORPS_KEY?.trim();
  if (!key) return [];

  const host = "makcorps-hotels.p.rapidapi.com";
  const headers = { "X-RapidAPI-Key": key, "X-RapidAPI-Host": host };

  const url = new URL(`https://${host}/api/mapping`);
  url.searchParams.set("name", query);

  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as Array<{
    hotel_id?: string;
    hotel_name?: string;
    latitude?: number;
    longitude?: number;
    address?: string;
    star_rating?: number;
    city_name?: string;
  }>;

  return (Array.isArray(data) ? data : [])
    .slice(0, 20)
    .map((h) => {
      if (!h.hotel_name || !h.latitude || !h.longitude) return null;

      return {
        id: `mkc-${h.hotel_id ?? h.hotel_name}`,
        name: h.star_rating ? `${h.hotel_name} (${h.star_rating}-star)` : h.hotel_name,
        latitude: h.latitude,
        longitude: h.longitude,
        address: h.address ?? h.city_name ?? query,
        category: "hotel",
        sourceUrl: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(h.hotel_name + " " + query)}`,
        rating: h.star_rating,
        available: true,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

function futureDate(daysAhead: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  return d.toISOString().slice(0, 10);
}

const ACCOMMODATION_TYPES = [
  "hotel",
  "hostel",
  "guest_house",
  "motel",
  "apartment",
  "chalet",
  "camp_site",
] as const;

async function overpassHotelSearch(query: string): Promise<Hotel[]> {
  const geo = await geocodeCity(query);
  if (!geo) return [];

  const radius = 8000;
  const tourismFilter = ACCOMMODATION_TYPES.map(
    (t) => `node["tourism"="${t}"](around:${radius},${geo.latitude},${geo.longitude});way["tourism"="${t}"](around:${radius},${geo.latitude},${geo.longitude});`
  ).join("");

  const overpassQuery = `[out:json][timeout:8];(${tourismFilter});out center qt 30;`;

  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": USER_AGENT,
    },
    body: `data=${encodeURIComponent(overpassQuery)}`,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    elements?: Array<{
      type: string;
      id: number;
      lat?: number;
      lon?: number;
      center?: { lat: number; lon: number };
      tags?: Record<string, string>;
    }>;
  };

  const elements = data.elements ?? [];

  return elements
    .map((el) => {
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!lat || !lon || !el.tags) return null;

      const name =
        el.tags.name ?? el.tags["name:en"] ?? el.tags["int_name"];
      if (!name) return null;

      const tourism = el.tags.tourism ?? "hotel";
      const stars = el.tags.stars ? `${el.tags.stars}-star` : undefined;
      const website = el.tags.website ?? el.tags["contact:website"];
      const addressParts = [
        el.tags["addr:street"],
        el.tags["addr:housenumber"],
        el.tags["addr:city"] ?? geo.name,
        el.tags["addr:country"] ?? geo.country,
      ].filter(Boolean);

      return {
        id: `osm-${el.type}-${el.id}`,
        name: stars ? `${name} (${stars})` : name,
        latitude: lat,
        longitude: lon,
        address: addressParts.length > 0 ? addressParts.join(", ") : geo.name,
        category: tourism.replace(/_/g, " "),
        sourceUrl:
          website ||
          `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(name + " " + geo.name)}`,
        rating: el.tags["stars"] ? Number(el.tags["stars"]) : undefined,
      } satisfies Hotel;
    })
    .filter((h): h is Hotel => h !== null);
}

function deduplicateHotels(hotels: Hotel[]): Hotel[] {
  const seen = new Map<string, Hotel>();

  for (const hotel of hotels) {
    const nameKey = hotel.name
      .toLowerCase()
      .replace(/\s*\(\d+-star\)\s*/g, "")
      .replace(/[^a-z0-9]/g, "")
      .trim();

    const existing = seen.get(nameKey);
    if (!existing) {
      seen.set(nameKey, hotel);
      continue;
    }

    // Merge: prefer the entry with more data
    seen.set(nameKey, {
      ...existing,
      photoUrl: existing.photoUrl ?? hotel.photoUrl,
      rating: existing.rating ?? hotel.rating,
      reviewCount: existing.reviewCount ?? hotel.reviewCount,
      pricePerNight: existing.pricePerNight ?? hotel.pricePerNight,
      currency: existing.currency ?? hotel.currency,
      available: existing.available ?? hotel.available,
      sourceUrl: existing.sourceUrl.includes("booking.com/searchresults")
        ? (hotel.sourceUrl.includes("booking.com/searchresults") ? existing.sourceUrl : hotel.sourceUrl)
        : existing.sourceUrl,
    });
  }

  return [...seen.values()];
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim();
  if (!query) {
    return NextResponse.json({ hotels: [] });
  }
  const checkIn = searchParams.get("checkIn");
  const checkOut = searchParams.get("checkOut");
  const guests = Number(searchParams.get("guests") ?? "2");

  const sources: Array<{
    name: string;
    fn: () => Promise<Hotel[]>;
  }> = [
    {
      name: "tripadvisor",
      fn: () => rapidApiTripAdvisorSearch(query, checkIn, checkOut, Number.isFinite(guests) ? guests : 2),
    },
    { name: "booking.com", fn: () => bookingComSearch(query) },
    { name: "foursquare", fn: () => foursquareHotelSearch(query) },
    { name: "google", fn: () => googlePlacesHotelSearch(query) },
    { name: "geoapify", fn: () => geoapifyHotelSearch(query) },
    { name: "amadeus", fn: () => amadeusHotelSearch(query) },
    { name: "makcorps", fn: () => makcorpsHotelSearch(query) },
    { name: "opentripmap", fn: () => openTripMapHotelSearch(query) },
    { name: "osm", fn: () => overpassHotelSearch(query) },
  ];

  const results = await Promise.allSettled(
    sources.map(async (source) => {
      try {
        const hotels = await source.fn();
        return { name: source.name, hotels };
      } catch (err) {
        console.warn(`Hotel source "${source.name}" failed`, err);
        return { name: source.name, hotels: [] as Hotel[] };
      }
    })
  );

  const allHotels: Hotel[] = [];
  const activeSources: string[] = [];

  for (const result of results) {
    if (result.status === "fulfilled" && result.value.hotels.length > 0) {
      allHotels.push(...result.value.hotels);
      activeSources.push(result.value.name);
    }
  }

  if (allHotels.length === 0) {
    return NextResponse.json({ hotels: [], sources: [] });
  }

  const merged = deduplicateHotels(allHotels);
  const completeHotels = await ensureHotelMedia(merged, query);

  // Sort: hotels with ratings + prices first, then rated, then the rest
  completeHotels.sort((a, b) => {
    const scoreA = (a.rating ? 2 : 0) + (a.pricePerNight ? 1 : 0) + (a.photoUrl ? 0.5 : 0);
    const scoreB = (b.rating ? 2 : 0) + (b.pricePerNight ? 1 : 0) + (b.photoUrl ? 0.5 : 0);
    if (scoreB !== scoreA) return scoreB - scoreA;
    return (b.rating ?? 0) - (a.rating ?? 0);
  });

  return NextResponse.json({
    hotels: completeHotels,
    sources: activeSources,
  });
}
