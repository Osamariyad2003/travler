/**
 * Offline PDF export — day-by-day stops, addresses, budget summary, tips.
 *
 * Client-side only, via jsPDF (MIT). Nothing is uploaded: the file is built
 * in the browser and handed to the download, so export works on a plane and
 * sends no data anywhere. jsPDF is imported dynamically so its ~350 KB never
 * lands in the initial bundle of a page that doesn't export.
 *
 * Text is laid out by hand (no html2canvas) to keep the PDF as real,
 * selectable text — readable, searchable, and small enough to email.
 */

import type { BudgetPlan, BudgetSettings } from "./budget-plan";
import { totalCeilingEur } from "./budget-plan";
import type { CostRange } from "./budget";
import { CATEGORY_LABELS } from "./constants";
import {
  RATES_DISCLAIMER,
  formatMoneyAscii,
  formatRangeAscii,
  toPdfSafe,
} from "./currency";
import type { BudgetStatus } from "./budget-tracking";
import type { City } from "./types";

export interface TripPdfInput {
  tripName: string;
  city: City;
  plan: BudgetPlan;
  settings: BudgetSettings;
  status: BudgetStatus | null;
  tips: string[];
  /** Optional public link, printed so a paper copy can get back to the page. */
  shareUrl?: string | null;
}

// A4 portrait, in mm.
const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;

// Brand colours, matched to tailwind.config.ts.
const CORAL: [number, number, number] = [255, 119, 87];
const COCOA: [number, number, number] = [51, 24, 17];
const MUTED: [number, number, number] = [122, 61, 39];
const RULE: [number, number, number] = [220, 184, 168];

export async function exportTripPdf(input: TripPdfInput): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });

  let y = MARGIN;

  /** Move down, starting a new page when the next block wouldn't fit. */
  function advance(mm: number): void {
    if (y + mm > PAGE_H - MARGIN - 8) {
      pdf.addPage();
      y = MARGIN;
    }
    y += mm;
  }

  function ensure(mm: number): void {
    if (y + mm > PAGE_H - MARGIN - 8) {
      pdf.addPage();
      y = MARGIN;
    }
  }

  function setColor(rgb: [number, number, number]): void {
    pdf.setTextColor(rgb[0], rgb[1], rgb[2]);
  }

  /** Write wrapped text and return the height consumed. */
  function paragraph(
    text: string,
    opts: {
      size?: number;
      style?: "normal" | "bold" | "italic";
      color?: [number, number, number];
      indent?: number;
      font?: "times" | "helvetica";
      lead?: number;
    } = {}
  ): void {
    const size = opts.size ?? 10;
    const indent = opts.indent ?? 0;
    pdf.setFont(opts.font ?? "helvetica", opts.style ?? "normal");
    pdf.setFontSize(size);
    setColor(opts.color ?? COCOA);
    const lines = pdf.splitTextToSize(
      toPdfSafe(text),
      CONTENT_W - indent
    ) as string[];
    const lead = opts.lead ?? size * 0.42;
    for (const line of lines) {
      ensure(lead);
      pdf.text(line, MARGIN + indent, y + lead * 0.75);
      y += lead;
    }
  }

  function rule(): void {
    ensure(4);
    pdf.setDrawColor(RULE[0], RULE[1], RULE[2]);
    pdf.setLineWidth(0.3);
    pdf.line(MARGIN, y, PAGE_W - MARGIN, y);
    y += 3;
  }

  const { settings } = input;
  // ASCII-only money: jsPDF's standard fonts can't render "EUR" as "€"
  // or an en dash, and drop them silently rather than erroring.
  const range = (r: CostRange) =>
    formatRangeAscii(r.minEur, r.maxEur, settings.currency);

  // ── Cover block ───────────────────────────────────────────────────────────
  pdf.setFillColor(CORAL[0], CORAL[1], CORAL[2]);
  pdf.rect(MARGIN, y, 22, 1.6, "F");
  y += 8;

  // Playfair isn't embedded (that would bloat the file); Times is the closest
  // serif in jsPDF's built-in set and keeps the editorial feel.
  paragraph(
    // A trip or city named only in a non-Latin script sanitises to "", so
    // fall back rather than printing an empty heading.
    fallback(input.tripName, "Traveler trip"),
    { font: "times", style: "bold", size: 24, lead: 11 }
  );
  // Built from the parts that survive sanitising: a city named only in a
  // non-Latin script would otherwise print as a stray "City, -".
  const subtitle = [
    [toPdfSafe(input.city.name), toPdfSafe(input.city.country)]
      .filter(Boolean)
      .join(", "),
    `${settings.days} day${settings.days === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(" · ");
  paragraph(subtitle, { size: 10.5, color: MUTED });
  advance(2);
  rule();

  // ── Budget summary ────────────────────────────────────────────────────────
  paragraph("Budget summary", { font: "times", style: "bold", size: 14, lead: 7 });
  advance(1);

  const ceiling = totalCeilingEur(settings);
  const rows: Array<[string, string]> = [
    ["Estimated trip total", range(input.plan.total)],
    ["Activities (est.)", range(input.plan.activities)],
    ["Food (est.)", range(input.plan.food)],
    ["Transport (est.)", range(input.plan.transport)],
  ];
  if (ceiling !== null) {
    rows.unshift([
      "Your budget",
      formatMoneyAscii(ceiling, settings.currency),
    ]);
  }
  if (input.status) {
    rows.push([
      "Logged so far",
      formatMoneyAscii(input.status.spentEur, settings.currency),
    ]);
    if (input.status.remainingEur !== null) {
      rows.push([
        "Remaining",
        formatMoneyAscii(input.status.remainingEur, settings.currency),
      ]);
    }
    rows.push([
      "Projected total",
      range(input.status.projected),
    ]);
  }

  for (const [label, value] of rows) {
    ensure(5.4);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(10);
    setColor(MUTED);
    pdf.text(toPdfSafe(label), MARGIN, y + 3.6);
    pdf.setFont("helvetica", "bold");
    setColor(COCOA);
    pdf.text(toPdfSafe(value), PAGE_W - MARGIN, y + 3.6, { align: "right" });
    y += 5.4;
  }

  advance(2);
  paragraph(
    "All figures are estimates shown as ranges, derived from OpenStreetMap categories — not quoted prices.",
    { size: 8.2, style: "italic", color: MUTED }
  );
  paragraph(RATES_DISCLAIMER, { size: 8.2, style: "italic", color: MUTED });
  advance(2);
  rule();

  // ── Days ──────────────────────────────────────────────────────────────────
  for (const day of input.plan.days) {
    advance(3);
    ensure(24);
    paragraph(`Day ${day.day}`, {
      font: "times",
      style: "bold",
      size: 14,
      lead: 7,
    });
    paragraph(day.reason, { size: 9, color: MUTED });
    advance(1.5);

    if (day.stops.length === 0) {
      paragraph("No stops fit this day's budget.", {
        size: 9.5,
        style: "italic",
        color: MUTED,
      });
      continue;
    }

    day.stops.forEach((stop, idx) => {
      const place = stop.place;
      ensure(16);
      paragraph(`${idx + 1}. ${fallback(place.name, CATEGORY_LABELS[place.category])}`, {
        size: 10.5,
        style: "bold",
        lead: 5,
      });

      const meta = [
        CATEGORY_LABELS[place.category],
        `est. ${range(stop.cost)}`,
        place.openingHours ? `hours: ${place.openingHours}` : null,
      ]
        .filter(Boolean)
        .join("  ·  ");
      paragraph(meta, { size: 8.6, color: MUTED, indent: 5, lead: 4 });

      // No street addresses in OSM POI data, so coordinates are the honest
      // "address" — and they're what a offline map app can actually consume.
      paragraph(
        `Location: ${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)}`,
        { size: 8.6, color: MUTED, indent: 5, lead: 4 }
      );

      if (stop.hopKm > 0) {
        paragraph(
          stop.walkable
            ? `${stop.hopKm.toFixed(1)} km from the previous stop — walkable.`
            : `${stop.hopKm.toFixed(1)} km from the previous stop — transport est. ${range(
                stop.transport
              )}.`,
          { size: 8.6, color: MUTED, indent: 5, lead: 4 }
        );
      }

      const description = readable(place.description);
      if (description) {
        paragraph(description, { size: 9, indent: 5, lead: 4.2 });
      }
      if (place.localTip) {
        paragraph(`Tip: ${place.localTip}`, {
          size: 8.8,
          style: "italic",
          indent: 5,
          lead: 4.2,
        });
      }
      advance(2);
    });

    ensure(6);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9.5);
    setColor(CORAL);
    pdf.text(
      toPdfSafe(`Day ${day.day} estimated total: ${range(day.total)}`),
      MARGIN,
      y + 3.4
    );
    y += 6;
  }

  // ── Tips ──────────────────────────────────────────────────────────────────
  if (input.tips.length > 0) {
    advance(3);
    rule();
    paragraph("Local tips", { font: "times", style: "bold", size: 14, lead: 7 });
    for (const tip of input.tips) {
      paragraph(`• ${tip}`, { size: 9.2, indent: 2, lead: 4.4 });
    }
  }

  // ── Footer on every page ──────────────────────────────────────────────────
  const pageCount = pdf.getNumberOfPages();
  for (let page = 1; page <= pageCount; page++) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.6);
    setColor(MUTED);
    const left = input.shareUrl
      ? `Traveler · ${input.shareUrl}`
      : "Traveler · generated from OpenStreetMap data";
    pdf.text(toPdfSafe(left), MARGIN, PAGE_H - 9);
    pdf.text(`${page} / ${pageCount}`, PAGE_W - MARGIN, PAGE_H - 9, {
      align: "right",
    });
  }

  pdf.save(`${slugForFile(input.tripName)}.pdf`);
}

/**
 * The sanitised string, or `alt` when sanitising left nothing behind (a name
 * written entirely in a script the standard PDF fonts can't render).
 */
function fallback(value: string | undefined, alt: string): string {
  return toPdfSafe(value ?? "") || alt;
}

/**
 * The sanitised string, or "" when what survived isn't worth printing.
 *
 * Stripping a non-Latin script can leave only its punctuation and digits —
 * an Arabic address collapses to ", , , , 11180," — so anything without a
 * run of real letters is dropped rather than printed as comma soup.
 */
function readable(value: string | undefined): string {
  const clean = toPdfSafe(value ?? "");
  return /[A-Za-zÀ-ÿ]{3}/.test(clean) ? clean : "";
}

function slugForFile(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "traveler-trip"
  );
}
