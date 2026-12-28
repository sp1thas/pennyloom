import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { decodeText, fileToCsv, looksLikeSpreadsheet } from "@/lib/ingest/file-to-csv";
import { applyParserSpec, hasBlockingAnomalies } from "@/lib/parser/apply";
import { guessSpec } from "@/lib/parser/guess";
import { headerSignature, parserSpecSchema, type ParserSpec } from "@/lib/parser/spec";
import { DATE_FORMATS, parseAmountValue, parseDateValue } from "@/lib/parser/values";

/**
 * Property-based fuzzing of the riskiest inputs: the parser spec (written by a
 * model or a person) and the bytes of an uploaded statement. Runs are seeded
 * and bounded so CI time stays predictable; set FUZZ_RUNS to dig deeper
 * locally, and FUZZ_SEED to replay a failure.
 */
const RUNS = Number(process.env.FUZZ_RUNS) || 300;
const SEED = process.env.FUZZ_SEED ? Number(process.env.FUZZ_SEED) : undefined;
const params = (numRuns = RUNS): fc.Parameters<unknown> => ({ numRuns, seed: SEED });
const TIMEOUT = 20_000;

/** Characters a statement is made of, weighted towards structure. */
const csvChar = fc.oneof(
  { weight: 4, arbitrary: fc.constantFrom(",", ";", "\t", "|", '"', "'", "\n", "\r", "\r\n", " ", ".", "-", "/", "(", ")", "€", "\uFEFF", "\u00a0") },
  { weight: 3, arbitrary: fc.constantFrom(..."0123456789") },
  { weight: 2, arbitrary: fc.constantFrom("Date", "Amount", "Description", "Ημερομηνία", "Ποσό", "Περιγραφή", "Debit", "Credit", "Status", "COMPLETED") },
  { weight: 1, arbitrary: fc.string({ unit: "grapheme", maxLength: 3 }) },
);
const csvText = fc.array(csvChar, { maxLength: 400 }).map((parts) => parts.join(""));

const headerNames = ["Date", "Amount", "Description", "Debit", "Credit", "Balance", "Status", "Fee", "Currency", "Ποσό", ""];
const columnName = fc.oneof(fc.constantFrom(...headerNames), fc.string({ maxLength: 12 }));

/** Specs that pass validation, with hostile but legal values. */
const validSpec: fc.Arbitrary<ParserSpec> = fc
  .record({
    delimiter: fc.oneof(fc.constantFrom(",", ";", "\t", "|", '"', "\n", "\r\n", ",,", "\\", "."), fc.string({ minLength: 1, maxLength: 4 })),
    quoteChar: fc.oneof(fc.constantFrom('"', "'", ",", "\n"), fc.string({ minLength: 1, maxLength: 1 })),
    headerRow: fc.integer({ min: 0, max: 100 }),
    dataStartRow: fc.integer({ min: 0, max: 200 }),
    stopOnEmptyRow: fc.boolean(),
    columns: fc.record({
      date: columnName,
      description: fc.option(columnName),
      counterparty: fc.option(columnName),
      amount: fc.option(columnName),
      debit: fc.option(columnName),
      credit: fc.option(columnName),
      fee: fc.option(columnName),
      balance: fc.option(columnName),
      status: fc.option(columnName),
      currency: fc.option(columnName),
      valueDate: fc.option(columnName),
    }),
    dateFormat: fc.constantFrom(...DATE_FORMATS),
    decimalFormat: fc.constantFrom("dot", "comma"),
    thousandsSeparator: fc.constantFrom("none", "dot", "comma", "space"),
    signConvention: fc.constantFrom("as-is", "invert"),
    debitIsNegative: fc.boolean(),
    statusFilter: fc.option(fc.record({ keep: fc.array(fc.string({ maxLength: 10 }), { maxLength: 3 }) })),
    feeHandling: fc.constantFrom("ignore", "subtract"),
    descriptionTemplate: fc.option(fc.oneof(fc.constantFrom("{Description} {Amount}", "{", "}{", "{}", "{Nope}"), fc.string({ maxLength: 30 }))),
    currency: fc.option(fc.string({ maxLength: 4 })),
  })
  .map((raw) => parserSpecSchema.safeParse(raw))
  .filter((result) => result.success)
  .map((result) => result.data!);

describe("fuzz: parser spec validation", () => {
  it("never throws on arbitrary JSON, and anything it accepts is a usable spec", () => {
    fc.assert(
      fc.property(fc.oneof(fc.jsonValue(), fc.anything()), (input) => {
        const result = parserSpecSchema.safeParse(input);
        if (result.success) {
          expect(result.data.delimiter.length).toBeGreaterThan(0);
          expect(DATE_FORMATS).toContain(result.data.dateFormat);
        }
      }),
      params(),
    );
  }, TIMEOUT);

  it("never throws on near-valid specs with mutated fields", () => {
    const base = { delimiter: ",", columns: { date: "Date", description: "Description", amount: "Amount" }, dateFormat: "YYYY-MM-DD" };
    fc.assert(
      fc.property(fc.constantFrom(...Object.keys(base), "headerRow", "dataStartRow", "quoteChar", "statusFilter", "columns"), fc.anything(), (key, value) => {
        parserSpecSchema.safeParse({ ...base, [key]: value });
        parserSpecSchema.safeParse({ ...base, columns: { ...base.columns, [key]: value } });
      }),
      params(),
    );
  }, TIMEOUT);
});

describe("fuzz: applying a spec", () => {
  it("never throws or hangs on any valid spec and any text, and only emits well-formed rows", () => {
    fc.assert(
      fc.property(validSpec, csvText, (spec, csv) => {
        const result = applyParserSpec(csv, spec);
        hasBlockingAnomalies(result);
        headerSignature(result.header);
        for (const row of result.transactions) {
          expect(row.postedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(Number.isSafeInteger(row.amountCents)).toBe(true);
          expect(row.description).not.toBe("");
        }
        expect(result.stats.parsed).toBe(result.transactions.length);
      }),
      params(),
    );
  }, TIMEOUT);

  it("guesses a spec that validates for any text, and applying it never throws", () => {
    fc.assert(
      fc.property(csvText, (csv) => {
        const guess = guessSpec(csv);
        expect(parserSpecSchema.safeParse(guess.spec).success).toBe(true);
        applyParserSpec(csv, guess.spec);
      }),
      params(),
    );
  }, TIMEOUT);

  it("value parsers return null or a sane value, never throw", () => {
    const format = fc.record({ decimal: fc.constantFrom("dot", "comma"), thousands: fc.constantFrom("none", "dot", "comma", "space") }) as fc.Arbitrary<{
      decimal: "dot" | "comma";
      thousands: "none" | "dot" | "comma" | "space";
    }>;
    fc.assert(
      fc.property(csvText, format, fc.constantFrom(...DATE_FORMATS), (text, amountFormat, dateFormat) => {
        const cents = parseAmountValue(text, amountFormat);
        if (cents !== null) expect(Number.isSafeInteger(cents)).toBe(true);
        const date = parseDateValue(text, dateFormat);
        if (date !== null) expect(Number.isNaN(Date.parse(date))).toBe(false);
      }),
      params(),
    );
  }, TIMEOUT);
});

/** Windows-1253 encoder from the platform decoder, for round-trip properties. */
const WINDOWS_1253 = (() => {
  const decoder = new TextDecoder("windows-1253");
  const table = new Map<string, number>();
  for (let byte = 0; byte < 256; byte += 1) {
    const char = decoder.decode(Uint8Array.of(byte));
    if (char !== "\uFFFD" && !table.has(char)) table.set(char, byte);
  }
  return table;
})();
const greekChar = fc.constantFrom(...[...WINDOWS_1253.keys()].filter((char) => char.charCodeAt(0) >= 0x80));

describe("fuzz: CSV decoding", () => {
  it("never throws on arbitrary bytes and always reports a known encoding", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 512 }), (bytes) => {
        const { text, encoding } = decodeText(Buffer.from(bytes));
        expect(["utf-8", "windows-1253"]).toContain(encoding);
        expect(typeof text).toBe("string");
      }),
      params(),
    );
  }, TIMEOUT);

  it("keeps any valid UTF-8 text exactly, including a literal U+FFFD", () => {
    const text = fc.oneof(fc.string({ unit: "grapheme", maxLength: 60 }), fc.string({ unit: "grapheme", maxLength: 20 }).map((s) => `${s}\uFFFD${s}`));
    fc.assert(
      fc.property(text, (input) => {
        expect(decodeText(Buffer.from(input, "utf8"))).toEqual({ text: input, encoding: "utf-8" });
      }),
      params(),
    );
  }, TIMEOUT);

  it("recovers Greek windows-1253 text exactly", () => {
    const greek = fc
      .array(fc.oneof(greekChar, fc.constantFrom(";", ",", " ", "\n", "1", "2", ".", "-")), { minLength: 1, maxLength: 80 })
      .map((chars) => chars.join(""))
      .filter((s) => /[^\x00-\x7f]/.test(s));
    fc.assert(
      fc.property(greek, (input) => {
        const bytes = Buffer.from(Array.from(input, (char) => WINDOWS_1253.get(char)!));
        const decoded = decodeText(bytes);
        // A byte sequence that also happens to be valid UTF-8 stays UTF-8; otherwise it must be read as Greek.
        if (decoded.encoding === "windows-1253") expect(decoded.text).toBe(input);
        else expect(Buffer.from(decoded.text, "utf8").equals(bytes)).toBe(true);
      }),
      params(),
    );
  }, TIMEOUT);

  it("fileToCsv never throws an unexpected error on arbitrary uploads", async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 512 }), fc.constantFrom("a.csv", "a.txt", "statement", "a.xlsx", "a.xls", "a.xlsm"), async (bytes, name) => {
        try {
          const result = await fileToCsv(Buffer.from(bytes), name);
          expect(result.csv.startsWith("\uFEFF")).toBe(false);
        } catch (error) {
          // Spreadsheets that are not really spreadsheets may be refused; the upload route maps any
          // such failure to a readable 4xx. Plain text (no spreadsheet name or magic bytes) must decode.
          expect(looksLikeSpreadsheet(Buffer.from(bytes), name) !== null || name.endsWith(".xlsm")).toBe(true);
          expect(error).toBeInstanceOf(Error);
        }
      }),
      params(Math.min(RUNS, 150)),
    );
  }, TIMEOUT);
});

describe("regressions found by fuzzing", () => {
  it("decodeText keeps a valid UTF-8 file that contains U+FFFD instead of re-reading it as Greek", () => {
    expect(decodeText(Buffer.from("Date,Amount\n2026-01-02,�5", "utf8"))).toEqual({ text: "Date,Amount\n2026-01-02,�5", encoding: "utf-8" });
    expect(decodeText(Buffer.from([0xc1, 0xc3, 0xcf, 0xd1, 0xc1]))).toEqual({ text: "ΑΓΟΡΑ", encoding: "windows-1253" });
  });

  it.each([",", "one column\nvalue", "\r\n ", "\n\t,", "\r\n0", "Date\n" + "\n".repeat(300) + "2026-01-02"])(
    "guessSpec returns a valid spec for %j instead of throwing",
    (csv) => {
      const guess = guessSpec(csv);
      expect(parserSpecSchema.safeParse(guess.spec).success).toBe(true);
      // The placeholder columns surface as a blocking anomaly in the preview, never as a crash.
      expect(hasBlockingAnomalies(applyParserSpec(csv, guess.spec))).toBe(true);
    },
  );
});
