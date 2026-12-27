import Papa from "papaparse";

/**
 * Pricing hypothesis test (#43): a small, pure summariser for waitlist survey responses.
 * Input is a local CSV exported/filled from the survey; raw responses never go in the repository.
 */

export const PRICE_BANDS = ["0", "under-4", "4-6", "6-10", "over-10"] as const;
export type PriceBand = (typeof PRICE_BANDS)[number];

export const AT_SIX = ["yes", "no", "unsure"] as const;
export type AtSix = (typeof AT_SIX)[number];

export const BANK_SYNC_WILLINGNESS = ["none", "under-2", "2-4", "over-4"] as const;
export type BankSyncWillingness = (typeof BANK_SYNC_WILLINGNESS)[number];

export const SURVEY_COLUMNS = ["price_per_month", "at_6_eur", "bank_sync", "needs", "comment"] as const;

export type SurveyResponse = {
  pricePerMonth: PriceBand | "";
  atSixEur: AtSix | "";
  bankSync: BankSyncWillingness | "";
  needs: string[];
  comment: string;
};

export type SurveyOutcome = "confirmed" | "adjust-down" | "adjust-up" | "rejected" | "insufficient";

export type SurveySummary = {
  responses: number;
  qualified: number;
  priceCounts: Record<PriceBand, number>;
  paidShare: number;
  medianBand: PriceBand | null;
  atSix: Record<AtSix, number>;
  atSixYesShare: number;
  bankSyncExtraShare: number;
  supportsBankSyncTier: boolean;
  needs: { token: string; count: number }[];
  comments: number;
  outcome: SurveyOutcome;
  rationale: string[];
};

export const MIN_QUALIFIED_RESPONSES = 15;
export const PAID_SHARE_CONFIRM = 0.35;
export const PAID_SHARE_REJECT = 0.15;
export const SELF_HOST_REJECT = 0.5;
export const AT_SIX_REJECT = 0.1;
export const OVER_TEN_ADJUST_UP = 0.25;
export const BANK_SYNC_TIER_SUPPORT = 0.3;

function clean(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function oneOf<T extends string>(values: readonly T[], value: string, field: string, row: number): T | "" {
  if (!value) return "";
  if ((values as readonly string[]).includes(value)) return value as T;
  throw new Error(`Row ${row}: unknown ${field} value "${value}"`);
}

/** Parses the canonical survey CSV. Headers must be the five columns in SURVEY_COLUMNS. */
export function parseSurveyCsv(csv: string): SurveyResponse[] {
  const parsed = Papa.parse<Record<string, string>>(csv, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (header) => header.trim().toLowerCase(),
  });
  if (parsed.errors.length > 0) {
    throw new Error(`Could not parse survey CSV: ${parsed.errors[0].message}`);
  }
  const headers = parsed.meta.fields ?? [];
  for (const column of SURVEY_COLUMNS) {
    if (!headers.includes(column)) throw new Error(`Survey CSV is missing the "${column}" column`);
  }
  const rows = Array.isArray(parsed.data) ? parsed.data : [];
  return rows.map((row, index) => {
    const rowNumber = index + 2;
    return {
      pricePerMonth: oneOf(PRICE_BANDS, clean(row.price_per_month), "price_per_month", rowNumber),
      atSixEur: oneOf(AT_SIX, clean(row.at_6_eur), "at_6_eur", rowNumber),
      bankSync: oneOf(BANK_SYNC_WILLINGNESS, clean(row.bank_sync), "bank_sync", rowNumber),
      needs: clean(row.needs)
        .split(/[;|,]/)
        .map((token) => token.trim())
        .filter(Boolean),
      comment: String(row.comment ?? "").trim(),
    };
  });
}

function medianBand(counts: Record<PriceBand, number>, total: number): PriceBand | null {
  if (total === 0) return null;
  const middle = (total + 1) / 2;
  let seen = 0;
  for (const band of PRICE_BANDS) {
    seen += counts[band];
    if (seen >= middle) return band;
  }
  return PRICE_BANDS[PRICE_BANDS.length - 1];
}

const paid = (band: PriceBand) => band !== "0" && band !== "under-4";

/** Applies the pre-registered decision rule from docs/cloud/pricing-survey.md. */
export function summariseSurvey(responses: readonly SurveyResponse[]): SurveySummary {
  const qualifiedRows = responses.filter((row) => row.pricePerMonth !== "");
  const qualified = qualifiedRows.length;
  const priceCounts = Object.fromEntries(PRICE_BANDS.map((band) => [band, 0])) as Record<PriceBand, number>;
  for (const row of qualifiedRows) priceCounts[row.pricePerMonth as PriceBand] += 1;

  const paidCount = PRICE_BANDS.filter(paid).reduce((total, band) => total + priceCounts[band], 0);
  const paidShare = qualified > 0 ? paidCount / qualified : 0;
  const median = medianBand(priceCounts, qualified);

  const atSix = { yes: 0, no: 0, unsure: 0 } as Record<AtSix, number>;
  for (const row of qualifiedRows) if (row.atSixEur) atSix[row.atSixEur] += 1;
  const atSixYesShare = qualified > 0 ? atSix.yes / qualified : 0;

  const syncAnswered = qualifiedRows.filter((row) => row.bankSync !== "");
  const syncExtra = syncAnswered.filter((row) => row.bankSync === "2-4" || row.bankSync === "over-4").length;
  const bankSyncExtraShare = syncAnswered.length > 0 ? syncExtra / syncAnswered.length : 0;

  const needCounts = new Map<string, number>();
  for (const row of qualifiedRows) {
    for (const token of new Set(row.needs)) needCounts.set(token, (needCounts.get(token) ?? 0) + 1);
  }
  const needs = [...needCounts.entries()]
    .map(([token, count]) => ({ token, count }))
    .sort((a, b) => b.count - a.count || a.token.localeCompare(b.token));

  const overTenShare = qualified > 0 ? priceCounts["over-10"] / qualified : 0;
  const selfHostShare = qualified > 0 ? priceCounts["0"] / qualified : 0;
  const medianIndex = median ? PRICE_BANDS.indexOf(median) : -1;

  let outcome: SurveyOutcome;
  const rationale: string[] = [];

  if (qualified < MIN_QUALIFIED_RESPONSES) {
    outcome = "insufficient";
    rationale.push(`Only ${qualified} qualified responses (need at least ${MIN_QUALIFIED_RESPONSES}); treat as directional, not a verdict.`);
  } else if (paidShare < PAID_SHARE_REJECT || selfHostShare >= SELF_HOST_REJECT || atSixYesShare < AT_SIX_REJECT) {
    outcome = "rejected";
    rationale.push(
      `Paid share ${(paidShare * 100).toFixed(0)}% (reject below ${PAID_SHARE_REJECT * 100}%), ` +
        `"Nothing / self-host" ${(selfHostShare * 100).toFixed(0)}% (reject at ${SELF_HOST_REJECT * 100}% or more), ` +
        `"yes at €6" ${(atSixYesShare * 100).toFixed(0)}% (reject below ${AT_SIX_REJECT * 100}%).`,
    );
  } else if (medianIndex >= 3 || overTenShare >= OVER_TEN_ADJUST_UP) {
    outcome = "adjust-up";
    rationale.push(
      `Median band is ${median} and ${(overTenShare * 100).toFixed(0)}% would pay more than €10; test a higher cloud price.`,
    );
  } else if (paidShare >= PAID_SHARE_CONFIRM && medianIndex >= 2) {
    outcome = "confirmed";
    rationale.push(
      `${(paidShare * 100).toFixed(0)}% would pay at least €4 and the median band is €4–€6.`,
    );
  } else {
    outcome = "adjust-down";
    rationale.push(
      `Paid share ${(paidShare * 100).toFixed(0)}% or median band ${median ?? "none"} sits below the €4–€6 hypothesis; adjust the price or scope.`,
    );
  }

  const supportsBankSyncTier = bankSyncExtraShare >= BANK_SYNC_TIER_SUPPORT;
  rationale.push(
    `${(bankSyncExtraShare * 100).toFixed(0)}% of those answering would pay at least €2 more for bank sync ` +
      `(${supportsBankSyncTier ? "supports" : "does not yet support"} a later bank-sync tier at ${BANK_SYNC_TIER_SUPPORT * 100}%).`,
  );

  return {
    responses: responses.length,
    qualified,
    priceCounts,
    paidShare,
    medianBand: median,
    atSix,
    atSixYesShare,
    bankSyncExtraShare,
    supportsBankSyncTier,
    needs,
    comments: qualifiedRows.filter((row) => row.comment.length > 0).length,
    outcome,
    rationale,
  };
}

const pct = (value: number) => `${(value * 100).toFixed(0)}%`;

/** Markdown summary suitable for pasting into the issue, with no raw free-text comments. */
export function renderSurveySummary(summary: SurveySummary): string {
  const lines = [
    "## Pricing survey summary",
    "",
    `- Responses: ${summary.responses} (qualified for pricing: ${summary.qualified})`,
    `- Would pay at least €4/month: ${summary.paidShare ? pct(summary.paidShare) : "0%"} (median band: ${summary.medianBand ?? "—"})`,
    `- At €6/month: yes ${summary.atSix.yes}, unsure ${summary.atSix.unsure}, no ${summary.atSix.no} (yes share ${pct(summary.atSixYesShare)})`,
    `- Bank sync: ${pct(summary.bankSyncExtraShare)} would pay at least €2 more (${summary.supportsBankSyncTier ? "supports" : "does not support"} a sync tier)`,
    `- Comments given: ${summary.comments}`,
    "",
    "### Willingness to pay per household per month",
    "",
    "| Answer | Responses | Share |",
    "| --- | ---: | ---: |",
    ...PRICE_BANDS.map(
      (band) => `| ${band} | ${summary.priceCounts[band]} | ${summary.qualified ? pct(summary.priceCounts[band] / summary.qualified) : "—"} |`,
    ),
    "",
    "### Needs mentioned",
    "",
    ...(summary.needs.length > 0
      ? summary.needs.map((entry) => `- ${entry.token}: ${entry.count}`)
      : ["- none recorded"]),
    "",
    `### Outcome: **${summary.outcome}**`,
    "",
    ...summary.rationale.map((line) => `- ${line}`),
  ];
  return lines.join("\n");
}
