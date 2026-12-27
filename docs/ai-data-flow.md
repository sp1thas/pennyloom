# What is sent to the model

Pennyloom calls a model only when you press an AI button, and only for three tasks. This page says exactly what each request contains, how to see it before it leaves, and what optional redaction changes.

## Data flow

```
 your ledger (SQLite, this machine)
        │  route builds the task input (rows, categories, rules, notes)
        ▼
 prepareChat()  ── redaction (optional) ──▶ exact request body
        │                                      │
        │ dryRun: true                         │ you press Run
        ▼                                      ▼
 preview + cost estimate in the UI       POST {base}/chat/completions
                                               │  (OpenRouter → upstream provider,
                                               │   or your own server, e.g. Ollama)
                                               ▼
                                         model answer
                                               │  zod-validated, placeholders restored locally
                                               ▼
                                   suggestion / draft (you approve it)
```

The preview and the real call come from the same function, `prepareChat` in `src/lib/ai/client.ts`: the dry run returns the bodies it built, and `chatJson` sends the body it builds from the same input. A test compares the previewed bodies with what reaches `fetch`, byte for byte as JSON.

## Per task

| task | sent | not sent |
| --- | --- | --- |
| Categorise (`/api/suggest`) | per transaction: date, absolute amount, currency, bank description, counterparty; the allowed category paths; up to 25 approved rules (sentence and category); your optional guidance; optional Veilkeep facts (see below) | account ids and names, balances, other transactions, anything your approved rules already settled |
| Parser draft (`/api/parsers/generate`) | the statement header and up to 25 sample rows (cells cut at 120 characters), delimiter, the account's bank, person, type and currency, your notes, the heuristic first guess | the rest of the file |
| Rules (`/api/rules/compile`, `improve`, `propose`) | the rule sentence, the category list, account labels, up to 20 existing rules, or up to 12 example descriptions, counterparties, vendors and amounts; optional Veilkeep facts (see below) | the ledger |

Each request also carries a fixed system prompt and the JSON Schema of the expected answer. Where it goes is set in Settings → Model endpoint ([llm-endpoints.md](llm-endpoints.md)).

## Optional Veilkeep facts

When **Settings → Veilkeep → Use Veilkeep** is on (off by default), Pennyloom launches the configured Veilkeep MCP server over stdio and reads the topics on the owner's allow-list (default `family`, `finance`, `home`). Only `read_persona(topic)` and `search(query, topic)` are ever called, and only with an allow-listed topic; write tools are never called. Facts arrive with placeholders such as `{{PARTNER}}` and are passed into the categoriser and rule-prompt requests (compile, improve, propose) verbatim as a `Household facts (from Veilkeep)` block. Pennyloom's own transaction data is sent exactly as before; nothing goes from Pennyloom to Veilkeep. With the switch off, no process starts and the requests are unchanged.

Veilkeep facts live in memory for five minutes and are never written to `db.sqlite`, config backups, exports or `/api/mcp`. The Context page shows them read-only under **From Veilkeep**, and Settings shows the last connection or tool error. A failed launch, crash or timeout leaves every AI task working without the facts.

## See it before it leaves

Every AI button opens a confirm dialog with the estimate and a **What will be sent to the model** section: for each request, the URL and the exact JSON body, after redaction when that is on. Nothing is sent until you press Run. API clients get the same with `dryRun: true` (`preflight.requests`).

## Optional redaction

Settings → Privacy → **Redact IBANs, account numbers and names before sending** (off by default, so nothing changes unless you opt in). When on, string values in the request are rewritten before the body is built:

- **IBANs** (two letters, two check digits, 4-character groups, spaced, dashed or compact, with at least eight digits) become `[IBAN_1]`, `[IBAN_2]`, …
- **Account and card numbers**: nine or more digits in a row, card-style 4-digit groups, or dotted/dashed/slashed groups with at least nine digits, become `[ACCOUNT_n]`. Dates (eight digits), amounts and short references are left alone.
- **Names** you entered yourself, the account holder on each account, the people on the Context screen (key and display name) and the household name, become `[NAME_n]`. Person names are matched as a whole and word by word (three letters or more), household names only as a whole; matching ignores case and accents, so "Μαρία" also catches "ΜΑΡΙΑ", and only whole words match.

The same value always gets the same placeholder within a request, so the model can still see that two rows share a counterparty. The mapping stays in memory on the server for the duration of the call; placeholders in the answer (a reason, a vendor, a rule's matcher value) are put back before anything is stored or shown. With redaction on, no IBAN-shaped text appears in the outbound payload (tested).

Not redacted, on purpose: merchant and employer names, amounts, dates and the rest of the description, because they are what categorisation needs. Redaction is pattern-based: a name nobody entered, or an account number written in an unusual way, can still pass. Check the preview when it matters.

## Effect on categorisation quality

Redaction removes information some decisions depend on, so expect a little more work in the review queue:

- **Transfers to people.** "TRANSFER TO [NAME_1]" no longer tells the model that the recipient is your partner or child, so family transfers are more often filed as generic transfers or left with low confidence. An approved rule on the real text ("transfers to Μαρία are household transfers") still applies, because rules run locally before the model is asked.
- **Own-account transfers.** Without the IBAN the model cannot recognise your own accounts in a description; the local transfer matcher (amount and date across accounts) is unaffected.
- **References.** Long reference numbers become `[ACCOUNT_n]`; they rarely matter for a category.
- **Name collisions.** A merchant that shares a whole word with a household name (a café named after a family member) is hidden too; add a rule for it.
- **Parser drafts.** Sample rows are redacted like descriptions. Headers almost never contain these patterns, so drafts are unaffected in practice.

Merchants, amounts and dates are untouched, so ordinary spending categorises as well as before. Using a local endpoint ([llm-endpoints.md](llm-endpoints.md)) keeps the raw text on your machine without any of these trade-offs.
