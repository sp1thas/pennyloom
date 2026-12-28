# Community parsers

Parsers that read one bank's statement export, shared as files. A parser is data, never code: a prose prompt that a person can audit, plus the JSON spec that Pennyloom applies deterministically. Import one in **Parsers → Import a parser file**, pick the account it is for, then upload a statement as usual. The import wizard offers the imported parser when it reads the file cleanly, and your first import with it approves it for that account.

## File format

One JSON file per parser, at most 64 KB:

```json
{
  "format": "pennyloom-parser",
  "version": 1,
  "name": "Bank name, export type",
  "prompt": "Prose description of how to read the file.",
  "spec": { "delimiter": ";", "columns": { "date": "...", "description": "...", "amount": "..." }, "dateFormat": "DD/MM/YYYY" }
}
```

- `format` and `version` must be exactly as above.
- `name` is optional, up to 120 characters: the bank and the export it reads ("Example Bank, CSV from online banking").
- `prompt` is required. Describe the delimiter, header row, which column means what, date and decimal formats, the sign convention and any rows to skip.
- `spec` must pass Pennyloom's parser spec validation (`parserSpecSchema` in `src/lib/parser/spec.ts`). Unknown keys are dropped. Any value under a key named like `pattern` or `regex` must pass the same guard as rule regexes (no nested repeats, no backreferences, at most 200 characters).

Files that are not JSON, are too large, have the wrong `format` or `version`, or fail validation are rejected with a message and nothing is stored.

Name contributed files `<bank>-<export>.json` in lower case with dashes, for example `example-bank-csv.json`. To contribute one, follow [Adding a bank parser](../CONTRIBUTING.md#adding-a-bank-parser): each file here comes with a synthetic sample statement in `fixtures/parsers/` and an entry in `src/lib/__tests__/community-parsers.test.ts`.

## Spec reference

The spec is validated by `parserSpecSchema` in `src/lib/parser/spec.ts`, which is the source of truth. Row numbers count from 0, on the file after it is decoded (and, for XLSX, flattened to CSV).

| field | default | meaning |
| --- | --- | --- |
| `delimiter` | required | field separator: `","`, `";"`, `"\t"` or `"\|"` |
| `quoteChar` | `"\""` | quote character around fields that contain the delimiter |
| `headerRow` | `0` | row of the header; raise it when the bank prints account details above the header |
| `dataStartRow` | `1` | first data row, usually `headerRow + 1` |
| `stopOnEmptyRow` | `true` | stop at the first blank row (use when a summary follows the transactions); `false` skips blank rows instead |
| `columns.date` | required | header of the booking or transaction date |
| `columns.valueDate` | none | header of the value date, if any |
| `columns.description` | see below | header of the narration; stored verbatim |
| `columns.counterparty` | none | header of the payee or payer name; used as the description when there is no description column |
| `columns.amount` | see below | header of a single signed amount column |
| `columns.debit`, `columns.credit` | see below | headers of separate money-out and money-in columns, used when there is no `amount` (or it is empty on a row) |
| `columns.fee` | none | header of a fee column, used with `feeHandling` |
| `columns.balance` | none | header of the running balance |
| `columns.status` | none | header of a status column, used with `statusFilter` |
| `columns.currency` | none | header of a per-row currency code |
| `columns.reference` | none | header of a bank reference |
| `dateFormat` | required | one of `YYYY-MM-DD`, `DD/MM/YYYY`, `DD-MM-YYYY`, `DD.MM.YYYY`, `MM/DD/YYYY`, `DD/MM/YY`, `DD.MM.YY`, `YYYY/MM/DD`. `YYYY` needs a four-digit year and `YY` a two-digit one (00-69 read as 20xx, 70-99 as 19xx); a date with the wrong number of year digits is a bad date |
| `decimalFormat` | `"dot"` | `"dot"` for `12.34`, `"comma"` for `12,34` |
| `thousandsSeparator` | `"none"` | `"none"`, `"dot"` (`1.234,56`), `"comma"` (`1,234.56`) or `"space"` (`1 234,56`) |
| `signConvention` | `"as-is"` | `"invert"` when the bank prints money out as positive and money in as negative |
| `debitIsNegative` | `true` | make values in the debit column negative even when printed without a minus sign |
| `statusFilter` | none | `{ "keep": ["Completed"] }` keeps only rows whose status equals one of these values (case-insensitive), for exports that include pending or declined rows |
| `feeHandling` | `"ignore"` | `"subtract"` takes the fee column off the amount |
| `descriptionTemplate` | none | build the description from several columns, for example `"{Payee} {Reference}"` |
| `currency` | none (EUR) | currency of the account when there is no currency column, for example `"GBP"` |

A spec needs a description source (`columns.description`, `columns.counterparty` or `descriptionTemplate`) and an amount source (`columns.amount`, or `columns.debit` and/or `columns.credit`). A row whose date does not match `dateFormat` or whose amount cannot be read is skipped and reported; a parser that skips more than a fifth of the rows for bad dates is rejected.

## Privacy checklist

Pennyloom's **Export** already leaves out the sample header, header signature, notes, model and account details, and removes values seen in your statements, IBANs, account-number-like digit runs and the names you entered from the prompt. Still read the file before you open a pull request:

- [ ] No names of people, households or employers, in any script or capitalisation.
- [ ] No IBANs, account, card or customer numbers, even partial ones.
- [ ] No real transaction descriptions, merchants, amounts, balances or dates in the prompt. Use invented examples if you need one.
- [ ] The column names in `spec.columns` are the bank's generic headers, not a data row that was mistaken for the header.
- [ ] No `sampleHeader`, `headerSignature`, `notes`, ids or other extra keys.
- [ ] You tested it: imported it on a fresh account and imported a statement with it.

## Examples

Each parser is tested with a synthetic statement:

- [`example-greek-windows-1253.json`](example-greek-windows-1253.json): Greek headers in windows-1253, semicolons, DD/MM/YYYY, `1.234,56` amounts and a running balance (`example-greek-windows-1253.csv`).
- [`example-debit-credit-semicolon.json`](example-debit-credit-semicolon.json): semicolons, separate debit and credit columns with decimal commas (`example-savings-2026-01.csv`).
- [`n26-csv.json`](n26-csv.json): N26 account activity export (current layout with English headers in observed exports). Uses `Booking Date`, optional `Value Date`, and signed `Amount (EUR)`. The description joins the partner name and payment reference.
