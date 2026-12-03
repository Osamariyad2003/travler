/**
 * Currency support with BUNDLED, STATIC approximate FX rates.
 *
 * Deliberately offline: Traveler is a zero-tracking, free-tier-only app, so we
 * don't call a paid FX API and we don't phone home on every page view. Rates
 * are hand-maintained, rounded, and clearly labelled as approximate in the UI
 * (see `RATES_AS_OF` / `RATES_DISCLAIMER`). They exist to give travellers a
 * rough sense of scale, never to quote a price.
 *
 * To refresh: update RATES_AS_OF and the table below from any public source
 * (e.g. the ECB reference rates, which are free to read).
 */

export type CurrencyCode =
  | "EUR"
  | "USD"
  | "GBP"
  | "JOD"
  | "TRY"
  | "EGP"
  | "AED"
  | "INR"
  | "THB"
  | "JPY"
  | "MXN"
  | "PLN"
  | "CZK"
  | "MAD";

export interface CurrencyMeta {
  code: CurrencyCode;
  label: string;
  symbol: string;
  /** Units of this currency per 1 EUR. Approximate, rounded. */
  perEur: number;
  /** Decimal places to show. Zero-decimal currencies (JPY) show none. */
  decimals: number;
}

/** Month the bundled rates were last refreshed by hand. */
export const RATES_AS_OF = "December 2026";

export const RATES_DISCLAIMER =
  `Approximate rates, bundled offline (${RATES_AS_OF}). Not live — check a bank before you travel.`;

/** Base currency for all internal maths. Every estimate is stored in EUR. */
export const BASE_CURRENCY: CurrencyCode = "EUR";

export const CURRENCIES: CurrencyMeta[] = [
  { code: "EUR", label: "Euro", symbol: "€", perEur: 1, decimals: 0 },
  { code: "USD", label: "US dollar", symbol: "$", perEur: 1.08, decimals: 0 },
  { code: "GBP", label: "British pound", symbol: "£", perEur: 0.85, decimals: 0 },
  { code: "JOD", label: "Jordanian dinar", symbol: "JD", perEur: 0.77, decimals: 1 },
  { code: "TRY", label: "Turkish lira", symbol: "₺", perEur: 38, decimals: 0 },
  { code: "EGP", label: "Egyptian pound", symbol: "E£", perEur: 53, decimals: 0 },
  { code: "AED", label: "UAE dirham", symbol: "AED", perEur: 3.97, decimals: 0 },
  { code: "INR", label: "Indian rupee", symbol: "₹", perEur: 92, decimals: 0 },
  { code: "THB", label: "Thai baht", symbol: "฿", perEur: 37, decimals: 0 },
  { code: "JPY", label: "Japanese yen", symbol: "¥", perEur: 168, decimals: 0 },
  { code: "MXN", label: "Mexican peso", symbol: "MX$", perEur: 20, decimals: 0 },
  { code: "PLN", label: "Polish złoty", symbol: "zł", perEur: 4.3, decimals: 0 },
  { code: "CZK", label: "Czech koruna", symbol: "Kč", perEur: 25, decimals: 0 },
  { code: "MAD", label: "Moroccan dirham", symbol: "DH", perEur: 10.6, decimals: 0 },
];

const BY_CODE: Record<string, CurrencyMeta> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c])
);

export function getCurrency(code: string | undefined): CurrencyMeta {
  return BY_CODE[code ?? ""] ?? BY_CODE.EUR;
}

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === "string" && value in BY_CODE;
}

/** Convert an amount held in EUR into the target currency. */
export function fromEur(amountEur: number, code: string | undefined): number {
  return amountEur * getCurrency(code).perEur;
}

/** Convert an amount in the given currency back into EUR (our storage unit). */
export function toEur(amount: number, code: string | undefined): number {
  const meta = getCurrency(code);
  return meta.perEur === 0 ? amount : amount / meta.perEur;
}

/**
 * Format an EUR-denominated amount in the user's chosen currency. Rounds to
 * the currency's own precision — we never show fake-precise cents on an
 * estimate.
 */
export function formatMoneyFromEur(
  amountEur: number,
  code: string | undefined
): string {
  const meta = getCurrency(code);
  return formatMoney(fromEur(amountEur, code), meta);
}

export function formatMoney(amount: number, meta: CurrencyMeta): string {
  const rounded = roundTo(amount, meta.decimals);
  // Keep the minus outside the symbol — "-€190", not "€-190", which reads as
  // a typo. Negatives show up whenever someone overshoots their budget.
  const sign = rounded < 0 ? "-" : "";
  const body = digits(Math.abs(rounded), meta);
  // Symbol-before for the familiar western symbols, symbol-after for codes.
  return symbolLeads(meta)
    ? `${sign}${meta.symbol}${body}`
    : `${sign}${body} ${meta.symbol}`;
}

function symbolLeads(meta: CurrencyMeta): boolean {
  return /^[€$£¥₺₹฿]/.test(meta.symbol);
}

/**
 * Format an estimate RANGE in the user's currency, collapsing to a single
 * figure only when min and max round to the same number. Always a range when
 * one genuinely exists — the point is to avoid implying a guaranteed price.
 */
export function formatRangeFromEur(
  minEur: number,
  maxEur: number,
  code: string | undefined
): string {
  const meta = getCurrency(code);
  const lo = roundTo(fromEur(minEur, code), meta.decimals);
  const hi = roundTo(fromEur(maxEur, code), meta.decimals);
  if (lo === hi) return lo === 0 ? "Free" : formatMoney(lo, meta);

  const body = `${digits(lo, meta)}–${digits(hi, meta)}`;
  return symbolLeads(meta) ? `${meta.symbol}${body}` : `${body} ${meta.symbol}`;
}

/**
 * Same as formatRangeFromEur, but for use mid-sentence: a zero range becomes
 * lowercase "free" so "est. free / day" reads like prose rather than a label.
 */
export function formatRangeInline(
  minEur: number,
  maxEur: number,
  code: string | undefined
): string {
  const formatted = formatRangeFromEur(minEur, maxEur, code);
  return formatted === "Free" ? "free" : formatted;
}

function digits(value: number, meta: CurrencyMeta): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  });
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// ─────────────────────────────────────────────────────────────────────────────
// ASCII output (PDF)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Money formatted with the ISO code instead of the symbol, and a plain
 * hyphen instead of an en dash.
 *
 * jsPDF's built-in fonts can't encode "€" or "–" — they are silently dropped,
 * which turned "€24–36" into "2436" in the exported PDF. Using the code
 * ("EUR 24-36") keeps every glyph inside the ASCII range the standard PDF
 * fonts do support, and is unambiguous on a printed page.
 */
export function formatMoneyAscii(
  amountEur: number,
  code: string | undefined
): string {
  const meta = getCurrency(code);
  const value = roundTo(fromEur(amountEur, code), meta.decimals);
  const sign = value < 0 ? "-" : "";
  return `${sign}${meta.code} ${digits(Math.abs(value), meta)}`;
}

export function formatRangeAscii(
  minEur: number,
  maxEur: number,
  code: string | undefined
): string {
  const meta = getCurrency(code);
  const lo = roundTo(fromEur(minEur, code), meta.decimals);
  const hi = roundTo(fromEur(maxEur, code), meta.decimals);
  if (lo === hi) return lo === 0 ? "Free" : formatMoneyAscii(minEur, code);
  return `${meta.code} ${digits(lo, meta)}-${digits(hi, meta)}`;
}

/**
 * Reduce a string to characters jsPDF's standard fonts can actually render.
 *
 * Those fonts cover Latin-1. Typographic punctuation above it (en dashes,
 * curly quotes, the euro sign) is mapped down to an equivalent; anything
 * still outside Latin-1 — Arabic, Greek or CJK place names straight from
 * OpenStreetMap — is dropped, because jsPDF would otherwise emit mojibake.
 * Callers must fall back to something meaningful when this returns "".
 */
export function toPdfSafe(input: string): string {
  return input
    .replace(/[‐-―]/g, "-")
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    // Currency symbols outside Latin-1 become their ISO code, so a Turkish
    // or Thai budget doesn't lose its unit entirely. $, £ and ¥ are
    // Latin-1 and pass through untouched.
    .replace(/€/g, "EUR ")
    .replace(/₺/g, "TRY ")
    .replace(/₹/g, "INR ")
    .replace(/฿/g, "THB ")
    .replace(/[    ]/g, " ")
    .replace(/[^ -~¡-ÿ]/g, "")
    .replace(/[ 	]{2,}/g, " ")
    .trim();
}
