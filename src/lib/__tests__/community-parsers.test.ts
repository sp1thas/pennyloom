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
  "n26-csv.json": {
    fixture: "parsers/n26-csv.csv",
    rows: 8,
    skipped: 1,
    first: { postedAt: "2026-02-05", amountCents: -2340, description: "North Loop, Fictional Goods Example order 01" },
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

describe("N26 account activity CSV", () => {
  const name = "n26-csv.json";
  const { fixture } = COMMUNITY_PARSERS[name];

  async function parseN26(bytes: Buffer, filename: string) {
    const file = readParserFile(readFileSync(join(root, "parsers", name), "utf8"));
    const { csv } = await fileToCsv(bytes, filename, {});
    return applyParserSpec(csv, file.spec);
  }

  it("preserves signed EUR amounts and reports a blank booking date despite a valid value date", async () => {
    const { transactions, anomalies, stats } = await parseN26(readFileSync(join(root, "fixtures", fixture)), fixture);

    expect(stats).toMatchObject({ dataRows: 9, parsed: 8, badDate: 1, badAmount: 0 });
    expect(anomalies.map(({ kind }) => kind)).toEqual(["bad-date"]);
    expect(transactions.map(({ rowNumber }) => rowNumber)).toEqual([2, 3, 4, 5, 6, 7, 8, 10]);
    expect(transactions.map(({ amountCents }) => amountCents)).toEqual([-2340, 123456, 675, -105, -1840, 500, -205, -760]);
    expect(transactions[0]).toMatchObject({ valueDate: "2026-02-04", counterparty: "North Loop, Fictional Goods" });
    expect(transactions[2]).toMatchObject({ valueDate: null, description: "North Loop, Fictional Goods Refund for order 01" });
    expect(transactions[4].currency).toBe("EUR");
    expect(transactions[5].description).toBe("Reference only transfer");
    expect(transactions[6].description).toBe("Sample Transit");
    expect(transactions[7]).toMatchObject({
      postedAt: "2026-02-13",
      valueDate: "2026-02-12",
      amountCents: -760,
      currency: "EUR",
      description: "Fictional Workshop Example EUR purchase",
    });
  });

  it("reads the current layout with a UTF-8 BOM and CRLF line endings", async () => {
    const plain = readFileSync(join(root, "fixtures", fixture), "utf8");
    const bomCrlf = Buffer.from(`\uFEFF${plain.replace(/\r?\n/g, "\r\n")}`, "utf8");

    expect(await parseN26(bomCrlf, fixture)).toEqual(await parseN26(Buffer.from(plain), fixture));
  });

  it("currently accepts the older English layout while losing payee data", async () => {
    const legacy = [
      "Date,Payee,Account number,Transaction type,Payment reference,Amount (EUR),Amount (Foreign Currency),Type Foreign Currency,Exchange Rate",
      "2026-02-12,Invented Orchard,0000000000000000,Presentment,,-9.25,,,",
      "2026-02-13,Fictional Workshop,0000000000000000,Credit Transfer,Sample reimbursement,12.50,,,",
    ].join("\n");
    const parsed = await parseN26(Buffer.from(legacy), "n26-csv-legacy-english.csv");

    // Known engine defect. Update these expectations when exact matching and aliases land.
    // Substring matching uses Date for both dates and loses Payee without reporting an anomaly.
    expect(parsed.stats).toEqual({ dataRows: 2, parsed: 2, skipped: 0, badDate: 0, badAmount: 0 });
    expect(parsed.anomalies).toEqual([]);
    expect(parsed.transactions).toMatchObject([
      { rowNumber: 2, postedAt: "2026-02-12", valueDate: "2026-02-12", amountCents: -925, description: "", counterparty: "" },
      {
        rowNumber: 3,
        postedAt: "2026-02-13",
        valueDate: "2026-02-13",
        amountCents: 1250,
        description: "Sample reimbursement",
        counterparty: "Sample reimbursement",
      },
    ]);
  });
});
