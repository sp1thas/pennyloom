import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fileToCsv } from "@/lib/ingest/file-to-csv";
import { applyParserSpec, hasBlockingAnomalies } from "@/lib/parser/apply";
import { readParserFile } from "@/lib/parser/share";

/**
 * Every file in `parsers/` must be a valid parser file that reads its
 * synthetic sample statement. Contributing a parser means adding one entry
 * here (see CONTRIBUTING.md, "Adding a bank parser"). Everything is synthetic.
 */
type Expected = {
  /** Path of the synthetic sample statement, relative to `fixtures/`. */
  fixture: string;
  /** Number of transactions the parser reads from it. */
  rows: number;
  /**
   * Data rows it skips on purpose (pending or declined rows filtered by status,
   * footers, totals). Blank lines do not count. Omit when every other row is a transaction.
   */
  skipped?: number;
  /** The first transaction, as Pennyloom stores it (ISO date, integer cents, bank text verbatim). */
  first: { postedAt: string; amountCents: number; description: string };
};

const COMMUNITY_PARSERS: Record<string, Expected> = {
  "starling-csv.json": {
    fixture: "parsers/starling-csv.csv",
    rows: 3,
    first: { postedAt: "2026-03-04", amountCents: -1235, description: "Sample Books, East Order A" },
  },
  "example-debit-credit-semicolon.json": {
    fixture: "statements/example-savings-2026-01.csv",
    rows: 3,
    first: { postedAt: "2026-01-06", amountCents: 20000, description: "TRANSFER FROM CHECKING 0000" },
  },
  "example-greek-windows-1253.json": {
    fixture: "statements/example-greek-windows-1253.csv",
    rows: 6,
    first: { postedAt: "2026-01-04", amountCents: -320, description: "ΑΓΟΡΑ ΚΑΡΤΑΣ ΦΟΥΡΝΟΣ ΓΕΙΤΟΝΙΑΣ" },
  },
};

const root = process.cwd();

describe("community parsers", () => {
  it("lists every file in parsers/ here, and nothing else", () => {
    const files = readdirSync(join(root, "parsers")).filter((name) => name.endsWith(".json"));
    expect(files.sort()).toEqual(Object.keys(COMMUNITY_PARSERS).sort());
  });

  it.each(Object.entries(COMMUNITY_PARSERS))("%s reads its synthetic sample", async (name, expected) => {
    expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*\.json$/);
    const file = readParserFile(readFileSync(join(root, "parsers", name), "utf8"));
    const bytes = readFileSync(join(root, "fixtures", expected.fixture));
    const { csv } = await fileToCsv(bytes, expected.fixture, {});
    const parsed = applyParserSpec(csv, file.spec);
    expect(hasBlockingAnomalies(parsed)).toBe(false);
    expect(parsed.transactions).toHaveLength(expected.rows);
    // Non-blank data rows that did not become a transaction.
    expect(parsed.stats.dataRows - parsed.stats.parsed).toBe(expected.skipped ?? 0);
    if (!expected.skipped) expect(parsed.anomalies).toEqual([]);
    const [first] = parsed.transactions;
    expect({ postedAt: first.postedAt, amountCents: first.amountCents, description: first.description }).toEqual(
      expected.first,
    );
  });
});
