import { describe, expect, it } from "vitest";
import {
  parseSurveyCsv,
  renderSurveySummary,
  summariseSurvey,
  type BankSyncWillingness,
  type PriceBand,
  type SurveyResponse,
} from "@/lib/cloud/pricing-survey";

const row = (price: PriceBand, overrides: Partial<SurveyResponse> = {}): SurveyResponse => ({
  pricePerMonth: price,
  atSixEur: price === "0" || price === "under-4" ? "no" : "yes",
  bankSync: price === "0" ? "none" : "2-4",
  needs: ["automatic-import"],
  comment: "",
  ...overrides,
});

const csv = (lines: string[]) =>
  ["price_per_month,at_6_eur,bank_sync,needs,comment", ...lines].join("\n");

describe("pricing survey CSV", () => {
  it("parses the canonical columns, trims values and splits needs", () => {
    const rows = parseSurveyCsv(
      csv(["4-6, YES ,2-4, bank-sync ; mobile-app ,Would pay for sync"]),
    );
    expect(rows).toEqual([
      {
        pricePerMonth: "4-6",
        atSixEur: "yes",
        bankSync: "2-4",
        needs: ["bank-sync", "mobile-app"],
        comment: "Would pay for sync",
      },
    ]);
  });

  it("reports a missing column or an unknown answer instead of guessing", () => {
    expect(() => parseSurveyCsv("price_per_month,at_6_eur\n4-6,yes")).toThrow(/missing the "bank_sync" column/);
    expect(() =>
      parseSurveyCsv(csv(["4-6,yes,2-4,,", "9-99,yes,none,,"])),
    ).toThrow(/Row 3: unknown price_per_month/);
    expect(() => parseSurveyCsv(csv(["4-6,maybe,2-4,,"]))).toThrow(/Row 2: unknown at_6_eur/);
    expect(() => parseSurveyCsv(csv(["4-6,yes,cheap,,"]))).toThrow(/Row 2: unknown bank_sync/);
  });
});

describe("pricing survey outcome", () => {
  it("treats fewer than 15 qualified answers as insufficient, not a verdict", () => {
    const summary = summariseSurvey(Array.from({ length: 10 }, () => row("4-6")));
    expect(summary.outcome).toBe("insufficient");
    expect(summary.rationale[0]).toContain("Only 10 qualified responses");
  });

  it("confirms the €4–€6 hypothesis with a paid majority and median in band", () => {
    const responses = [
      ...Array.from({ length: 10 }, () => row("4-6")),
      ...Array.from({ length: 2 }, () => row("6-10")),
      ...Array.from({ length: 2 }, () => row("over-10")),
      ...Array.from({ length: 2 }, () => row("under-4")),
      ...Array.from({ length: 4 }, () => row("0", { atSixEur: "no", bankSync: "none" })),
    ];
    const summary = summariseSurvey(responses);
    expect(summary.outcome).toBe("confirmed");
    expect(summary.medianBand).toBe("4-6");
    expect(summary.paidShare).toBeCloseTo(14 / 20);
    expect(summary.supportsBankSyncTier).toBe(true);
    expect(summary.needs[0]).toEqual({ token: "automatic-import", count: 20 });
  });

  it("adjusts down when willingness clusters below €4", () => {
    const responses = [
      ...Array.from({ length: 6 }, () => row("4-6")),
      ...Array.from({ length: 8 }, () => row("under-4", { atSixEur: "no" })),
      ...Array.from({ length: 6 }, () => row("0", { atSixEur: "no", bankSync: "none" })),
    ];
    const summary = summariseSurvey(responses);
    expect(summary.outcome).toBe("adjust-down");
    expect(summary.medianBand).toBe("under-4");
  });

  it("adjusts up when the median is above €6 or many pick more than €10", () => {
    const responses = [
      ...Array.from({ length: 4 }, () => row("4-6")),
      ...Array.from({ length: 8 }, () => row("6-10")),
      ...Array.from({ length: 8 }, () => row("over-10")),
    ];
    const summary = summariseSurvey(responses);
    expect(summary.outcome).toBe("adjust-up");
    expect(summary.medianBand).toBe("6-10");
  });

  it("rejects when self-hosting is the majority", () => {
    const responses = [
      ...Array.from({ length: 12 }, () => row("0", { atSixEur: "no", bankSync: "none" })),
      ...Array.from({ length: 4 }, () => row("under-4", { atSixEur: "no" })),
      ...Array.from({ length: 4 }, () => row("4-6")),
    ];
    expect(summariseSurvey(responses).outcome).toBe("rejected");
  });

  it("rejects when almost nobody would pay €6", () => {
    const responses = [
      ...Array.from({ length: 8 }, () => row("4-6", { atSixEur: "no" })),
      ...Array.from({ length: 8 }, () => row("6-10", { atSixEur: "no" })),
      ...Array.from({ length: 3 }, () => row("over-10", { atSixEur: "no" })),
      ...Array.from({ length: 1 }, () => row("over-10", { atSixEur: "yes" })),
    ];
    const summary = summariseSurvey(responses);
    expect(summary.outcome).toBe("rejected");
    expect(summary.atSixYesShare).toBeCloseTo(1 / 20);
  });

  it("does not claim bank-sync support from a small minority", () => {
    const weak: BankSyncWillingness[] = ["none", "under-2", "none", "under-2"];
    const responses = [
      ...Array.from({ length: 16 }, () => row("4-6", { bankSync: "none" })),
      ...weak.map((bankSync) => row("4-6", { bankSync })),
    ];
    const summary = summariseSurvey(responses);
    expect(summary.bankSyncExtraShare).toBe(0);
    expect(summary.supportsBankSyncTier).toBe(false);
  });

  it("renders a markdown summary without raw comments", () => {
    const summary = summariseSurvey([
      ...Array.from({ length: 15 }, () => row("4-6", { comment: "Private remark" })),
    ]);
    const markdown = renderSurveySummary(summary);
    expect(markdown).toContain("## Pricing survey summary");
    expect(markdown).toContain("Outcome: **confirmed**");
    expect(markdown).toContain("| 4-6 | 15 | 100% |");
    expect(markdown).not.toContain("Private remark");
  });
});
