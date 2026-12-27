# Pennyloom

Local-first app that turns bank statements — **CSV or Excel** — into one categorised CSV, using an LLM you choose on OpenRouter or on your own machine. The parser is not code — it is a prompt plus a compiled spec that you approve once per account and that then runs deterministically.

Docs and site: <https://sp1thas.github.io/pennyloom/>. Rather not run a server? Join the [hosted version waitlist](https://sp1thas.github.io/pennyloom/waitlist/).

![A March statement goes in, the stored parser reads it, approved rules categorise it, and the monthly report updates](docs/assets/main-flow.gif)

## Why Pennyloom

- **LLM-authored parsers, run as data.** A model (or a built-in heuristic) writes a parser once per account: a prose description you can audit plus a JSON spec. Every later import applies the spec deterministically, with no tokens and no model in the row-by-row path. There is no bank-specific code, so a new bank is a new parser file, not a release.
- **Rules before the LLM.** Approved rules categorise first for free, then merchant memory, and only what is left goes to the model, constrained to the COICOP tree. Every decision offers to become a rule, tested against history before you approve it.
- **Greek specifics.** A per-person tracker for the Greek 30% e-spending requirement, windows-1253 statements and Greek bank headers read correctly, and a Greek and English UI.
- **MCP, read-only.** An assistant can query the ledger, budgets and household context over MCP with a revocable token; every change still happens in the UI, where you approve it.
- **Local-first.** One SQLite file on your machine, loopback-only by default, no account anywhere. The model is optional and can be local (Ollama, LM Studio); you see the exact request and its cost before anything is sent.

## Demo video

[![Teaser: a statement from an unknown bank is uploaded, a model writes its parser after showing the cost, rules and model suggestions categorise the rows](docs/assets/demo-teaser.gif)](docs/assets/demo.mp4)

**[Watch the 2-minute demo (MP4)](docs/assets/demo.mp4)**: a CSV in, a categorised CSV out, and the cost of every model call. Synthetic data; the model answers are replayed from a recording, so it cost nothing. Shot list and how to re-render it: [docs/demo.md](docs/demo.md).

## Screenshots

All data is the synthetic demo set (**Load demo data**). Regenerate them, and the GIF, with `npm run build && npm run screenshots -- --gif` (see `scripts/screenshots.ts`).

| | |
| --- | --- |
| ![Overview with the getting-started checklist, totals and merchants waiting for a decision](docs/assets/screenshots/dashboard.webp) **Overview** | ![Analytics: spend by month stacked by category, with KPIs](docs/assets/screenshots/analytics.webp) **Analytics** |
| ![Import wizard: the stored parser prompt next to a preview of the parsed rows](docs/assets/screenshots/import-parser.webp) **Import with a parser** | ![Review queue: decide a category; the decision offers a rule](docs/assets/screenshots/review.webp) **Review** |
| ![Rules: a proposed rule waiting for approval and the rules in force with their hit counts](docs/assets/screenshots/rules.webp) **Rules** | ![Transactions categorised by rules, with status and source](docs/assets/screenshots/transactions.webp) **Categorised ledger** |
| ![Greek 30% e-spending tracker: required, counted so far, shortfall and the extra tax](docs/assets/screenshots/e-spending.webp) **Greek 30% e-spending** | ![Monthly report: weekly breakdown and budget versus actual](docs/assets/screenshots/reports.webp) **Reports** |
| ![Analytics in the light theme](docs/assets/screenshots/analytics-light.webp) **Light theme** | |

## Install

With Docker, using the release pinned in `docker-compose.yml` (`ghcr.io/sp1thas/pennyloom:0.9.0-beta.1`):

```bash
curl -fsSLO https://raw.githubusercontent.com/sp1thas/pennyloom/main/docker-compose.yml
docker compose up -d                 # then open http://localhost:3000 with the setup code from `docker compose logs`
```

Native Node, the full configuration and a Raspberry Pi guide are in [docs/install.md](docs/install.md); the hardened Docker setup is described under [Docker](#docker).

## Compared with Actual Budget, Firefly III, YNAB and Monarch

Pennyloom is a statement-to-ledger categoriser, not a full budgeting suite. Claims about other products are taken from their own sites and repositories on 2026-12-09 and linked; "not verified" means those pages did not settle it. Where the others are stronger, and why, is in [docs/comparison.md](docs/comparison.md#where-the-others-are-stronger): in short, bank sync, mobile apps, forward budgeting and maturity.

<!-- comparison:start -->
| | Pennyloom | Actual Budget | Firefly III | YNAB | Monarch Money |
| --- | --- | --- | --- | --- | --- |
| **Self-hosted** | Yes: Docker image or Node, one SQLite file | Yes, on your own server [A1] | Yes, "completely self-hosted" [F1] | No, hosted service on Heroku and AWS [Y1] | No self-hosting found; the company runs the service [M1] |
| **Open source licence** | AGPL-3.0 | MIT [A2] | AGPL-3.0 [F1] | Not verified | No; the terms forbid trying to discover the source code [M1] |
| **Where your data lives** | Your machine (`$TXN_HOME`); the ledger leaves it only when you call a model | On your device and your Actual server; optional end-to-end encryption [A3] | Your server [F1] | YNAB's cloud, operated from the United States [Y2] | Monarch's cloud; location not verified [M2] |
| **Bank import** | CSV or XLSX upload; a parser per account, written once by an LLM (or a heuristic) and then run as data. No bank sync | CSV, QIF, OFX, QFX and CAMT files [A4]; bank sync with your own credentials via GoCardless (EU, closed to new accounts), Enable Banking (EU), SimpleFIN (North America), Akahu (NZ) or Pluggy.ai (Brazil) [A5] | Separate Data Importer: CSV, CAMT.052 and CAMT.053 files, plus third-party data providers [F2] | Direct import for "select US, Canadian, UK, and EU Banks" via Plaid and MX; file import elsewhere [Y3] [Y1] | Plaid, Finicity, MX and Spinwheel [M2], 13,000+ institutions [M3], US and Canada [M4]; CSV import not verified |
| **LLM categorisation, and who sees the data** | Optional. A model you choose: OpenRouter or a local OpenAI-compatible server (Ollama, LM Studio). You see the exact request and its cost before it is sent; names and account numbers can be redacted | No AI feature found in the docs; categories are learned by rules [A6] | "No AI, no cloud" [F1] | The privacy policy says YNAB may use AI to categorise transactions; the provider is not verified [Y2] | AI Assistant on third-party models such as OpenAI, under agreements that they do not store data [M2] [M5]; AI categorisation not verified |
| **Rules engine** | A rule is a sentence plus a compiled matcher (text, regex, amount, direction, AND/OR), tested against history and approved by you. Rules run before any model | Conditions including regex, actions on category, payee, notes and more, pre/default/post stages, rules created from your edits [A6] | "Rule based transaction handling" with your own rules [F1] | Not verified | Rules that categorise transactions automatically [M6] |
| **Multi-currency** | A currency per account; no exchange-rate conversion | Not verified | "Supports any currency you want" [F1] | One currency per plan [Y3] | Not verified |
| **Budgeting style** | Tracking: monthly caps per category and budget versus actual in reports | Envelope budgeting [A7] | Budgets, categories, tags and piggy banks [F1] | Plan what every unit of money is for before spending it [Y4] | Flex budgeting or category budgeting [M6] |
| **API and MCP** | Read-only MCP endpoint with a revocable token per client; no write access by design | Node.js API package, no HTTP endpoints [A8]; MCP not verified | REST JSON API [F1]; MCP not verified | Mostly read-only REST API and an official MCP server [Y5] | Official Monarch MCP [M4]; public API not verified |
| **Greek specifics** | 30% e-spending tracker, Greek UI, windows-1253 statements, Greek bank headers | Not verified (none found) | Not verified (none found) | Not verified (none found) | Not verified (none found) |
| **Price** | Free | Free [A2]; hosted on PikaPods for about $1.50 a month [A9] | Free; donations and paid hosting partners [F1] | $14.99 a month or $109 a year, 34-day trial [Y3] | Core $14.99 a month or $99.99 a year, 7-day trial [M7] [M3] |
| **Mobile apps** | None; web UI only | Installable web app; official iOS app in beta, no Android app [A10] | Not verified | iPhone, iPad, Android and Apple Watch [Y6] | iPhone, iPad and Android [M4] |
| **Maturity** | Beta (0.9.0-beta.1), a young project | 30.8k GitHub stars [A2] | 25.4k GitHub stars [F1] | In business since 2004 [Y4] | SOC 2 certified [M5] |

Sources, all read on 2026-12-09:

- Actual Budget: A1 [Installing Actual][A1] · A2 [GitHub repository][A2] · A3 [Syncing across devices][A3] · A4 [Importing transactions][A4] · A5 [Bank sync][A5] · A6 [Rules][A6] · A7 [Home page][A7] · A8 [API][A8] · A9 [PikaPods][A9] · A10 [FAQ][A10]
- Firefly III: F1 [GitHub repository and README][F1] · F2 [Data Importer README][F2]. The firefly-iii.org documentation refused automated requests on that day, so only the repositories were read.
- YNAB: Y1 [Security][Y1] · Y2 [Privacy policy][Y2] · Y3 [Pricing][Y3] · Y4 [Home page][Y4] · Y5 [API][Y5] · Y6 [Features][Y6]
- Monarch Money: M1 [Terms][M1] · M2 [Privacy policy][M2] · M3 [Home page][M3] · M4 [Download][M4] · M5 [Security][M5] · M6 [Budgeting][M6] · M7 [Pricing][M7]. The help centre refused automated requests on that day.

[A1]: https://actualbudget.org/docs/install/
[A2]: https://github.com/actualbudget/actual
[A3]: https://actualbudget.org/docs/getting-started/sync
[A4]: https://actualbudget.org/docs/transactions/importing
[A5]: https://actualbudget.org/docs/advanced/bank-sync
[A6]: https://actualbudget.org/docs/budgeting/rules/
[A7]: https://actualbudget.org/
[A8]: https://actualbudget.org/docs/api/
[A9]: https://actualbudget.org/docs/install/pikapods
[A10]: https://actualbudget.org/docs/faq
[F1]: https://github.com/firefly-iii/firefly-iii
[F2]: https://github.com/firefly-iii/data-importer
[Y1]: https://www.ynab.com/security
[Y2]: https://www.ynab.com/privacy-policy
[Y3]: https://www.ynab.com/pricing
[Y4]: https://www.ynab.com/
[Y5]: https://api.ynab.com/
[Y6]: https://www.ynab.com/features
[M1]: https://www.monarch.com/terms
[M2]: https://www.monarch.com/privacy
[M3]: https://www.monarch.com/
[M4]: https://www.monarch.com/download
[M5]: https://www.monarch.com/security
[M6]: https://www.monarch.com/features/budgeting
[M7]: https://www.monarch.com/pricing
<!-- comparison:end -->

## What it does

1. **Upload** a CSV or XLSX with context: organisation, person, account type, currency, plus free-text notes.
2. **Parse**: a heuristic first pass plus an optional LLM pass writes a versioned parser — prose for humans, JSON spec for execution. You preview raw→parsed side by side, edit either half, approve.
3. **Deduplicate**: every row gets a ULID `id` and a fingerprint of account+date+amount+description. Re-importing an overlapping statement adds only what is new; same-day/same-amount rows with different text are imported and flagged as suspects.
4. **Categorise**: approved rules first (zero tokens), then merchant memory, then an LLM batch constrained to the COICOP tree, then you. Every decision offers to become a rule, tested against history before it is saved.
5. **Export** one CSV with stable ids, COICOP levels split out, and the rule prompt that made each decision.

## Quick start (native)

Requires Node 22 or newer and no database server. Running it on a Raspberry Pi 5? See [docs/raspberry-pi.md](docs/raspberry-pi.md).

```bash
npm install
cp .env.example .env.local     # set TXN_HOME and optionally OPENROUTER_API_KEY
npm run dev                    # http://localhost:3000
```

Then open **Settings**, paste an OpenRouter key, and pick a model per task. Parsing, dedup, manual categorisation, the rule engine and export all work **without** a key; only parser drafting, AI suggestions and prose→matcher compilation need one.

Default models are `openai/gpt-4o-mini` for all three tasks. Any OpenRouter model id works; the picker lists the live catalogue with prices.

**Local models.** OpenRouter is only the default. Any OpenAI-compatible server works, so Ollama (`http://localhost:11434/v1`) or LM Studio (`http://localhost:1234/v1`) keeps every request on your machine: set **Settings → Model endpoint → Base URL** (or `LLM_BASE_URL`). A local endpoint needs no key, and costs show as unknown. Only `http(s)` URLs without credentials are accepted. See [docs/llm-endpoints.md](docs/llm-endpoints.md).

**See what is sent, optionally redacted.** The same confirm dialog shows the exact request body that will go to the model. Settings → Privacy can replace IBANs, account and card numbers and the names you entered (account holders, people, household) with placeholders such as `[IBAN_1]` before sending, and restores them locally in the answer; merchants stay visible. Off by default; the data flow and the effect on categorisation quality are in [docs/ai-data-flow.md](docs/ai-data-flow.md).

**Cost before every call.** Each AI button first shows the estimated tokens and cost of the exact request (tokens only when the model's pricing is unknown) and waits for you to confirm. Settings shows per-task usage and cost totals from the call log, and an optional **monthly spend cap** refuses further calls with a clear message once reached; it counts known costs only, so local endpoints are never blocked. Details in [docs/llm-endpoints.md](docs/llm-endpoints.md#cost-estimates-usage-and-the-monthly-cap).

Every request to OpenRouter carries app attribution: `X-OpenRouter-Title` (editable as **App name** in Settings) plus `HTTP-Referer`, which defaults to `http://localhost:3000` and can be overridden with `OPENROUTER_APP_URL`. A localhost referer is only tracked when a title is sent, so both are always present.

## Docker

A multi-arch image (`linux/amd64`, `linux/arm64`) is published to `ghcr.io/sp1thas/pennyloom` for every release tag, and `docker-compose.yml` runs it hardened:

```bash
docker compose pull && docker compose up -d     # the published image
docker compose up -d --build                    # or build from this checkout
```

Then open `http://localhost:3000` and choose a password with the one-time setup code from `docker compose logs pennyloom`, or set `PENNYLOOM_PASSWORD` (and optionally `OPENROUTER_API_KEY`, or `LLM_BASE_URL`/`LLM_API_KEY` for a local model server) in a `.env` file next to the compose file before the first start. From inside the container, a model server on the Docker host is `http://host.docker.internal:<port>/v1`, not `localhost`. **Load demo data** works in the image too, because the synthetic fixtures are bundled.

- **Data** lives on the named volume `pennyloom-data`, mounted at `/data` (`TXN_HOME`). It survives `docker compose down`, upgrades and rebuilds; `docker compose down -v` deletes it.
- **Loopback only.** The port is published on `127.0.0.1:3000`. Inside the container the server listens on all interfaces, which is only reachable through that mapping. To use it from other devices, put an HTTPS reverse proxy in front (see [Network exposure](#network-exposure)) rather than publishing `0.0.0.0`.
- **Hardened.** Runs as the unprivileged `node` user (uid 1000) on a read-only root filesystem; only `/data` and two tmpfs mounts (`/tmp`, `/app/.next/cache`) are writable. All capabilities are dropped and `no-new-privileges` is set.
- **Health.** The image has a `HEALTHCHECK` on `GET /api/health`, which needs no sign-in and answers only `{"ok":true}` (503 `{"ok":false}` when the database cannot be opened). `docker compose ps` shows the state.
- **Backups.** Scheduled snapshots run inside the container as usual and land in `/data/backups`; take one on demand from Settings → Backups. The `npm run backup`/`restore` scripts are not in the image. To restore a snapshot, stop the app and swap the files on the volume, keeping the old ones:

  ```bash
  docker compose stop pennyloom
  docker compose run --rm --no-deps --entrypoint sh pennyloom -c \
    'cd /data && for f in db.sqlite db.sqlite-wal db.sqlite-shm; do [ -e "$f" ] && mv "$f" "$f.before-restore"; done; cp backups/<snapshot>.sqlite db.sqlite'
  docker compose start pennyloom
  ```

- **Upgrading.** Set the release in the compose file's `image:` line (images are tagged by version, such as `0.9.0-beta.1`; pre-releases get no `latest`), then `docker compose pull && docker compose up -d`. Migrations run on start, after a pre-migration snapshot. See [docs/upgrading.md](docs/upgrading.md).
- **Verify the image.** Release images are signed with cosign (keyless) and carry build provenance; the command is in [RELEASING.md](RELEASING.md#verifying-a-release).
- Run the same checks CI runs against any image with `scripts/docker-smoke.sh <image>` (read-only start, non-root, health, setup, persistence across a container replacement).
- **Home-server platforms.** An Unraid template, an Umbrel app package and a YunoHost manifest draft are in `deploy/`, all pinned to a release tag. Each sets the first password with `PENNYLOOM_PASSWORD`, so no setup code is needed. See [docs/distribution.md](docs/distribution.md).

## Where data lives

`$TXN_HOME` (default `~/finance-data`) holds `db.sqlite`. The normalised CSV of every statement is stored there too, so an import can always be reproduced; spreadsheets are flattened to CSV on upload. Keep this directory out of the repo and out of any file-sync folder — SQLite and Syncthing do not mix. Override with `TXN_HOME`; the Settings screen shows the resolved paths.

## Backup and restore

Do not copy `db.sqlite` by hand while the app runs (WAL mode makes that unsafe). Instead:

- **Snapshots** of the whole database are taken with SQLite `VACUUM INTO` into `$TXN_HOME/backups/`: on demand (Settings → Backups, or `npm run backup`), every 24 hours while the server runs (`PENNYLOOM_BACKUP_INTERVAL_HOURS`, `PENNYLOOM_BACKUP_KEEP`), and automatically before any schema migration.
- **Restore** a snapshot with the app stopped: `npm run restore -- <snapshot.sqlite>` into an empty `TXN_HOME`, or add `--force` to replace an existing database (which is saved as a `pre-restore` snapshot first).
- **Config backup**: accounts, parsers, rules, your own categories and context as JSON (Settings → Backups, `npm run backup -- --config out.json`). Restoring it only adds what is missing.
- A database written by a newer Pennyloom is refused with a clear message instead of being opened.

Details in [docs/backup.md](docs/backup.md).

## Demo data and first run

From a clean database the Overview shows a **Getting started** checklist (create an account, set an API key or a local model endpoint, import your first statement) that ticks itself from what is actually in the ledger; demo data does not count towards it.

**Load demo data** (on the Overview, on Accounts and on Import while there are no accounts) imports the synthetic statements in `fixtures/statements/` through the same upload and import code as a real file: guessed spec, approved parser per account, dedup, duplicate suspects. It needs no API key and makes no network call. The demo rows arrive pre-categorised as **suggestions** (source `demo`) for you to approve in Review, and the two internal transfers wait on the Transfers page; no rule is created. Demo accounts and statements carry a **Demo** badge (and `(demo)` in account labels).

**Remove demo data** (with a confirmation) deletes the demo accounts, statements and transactions together with their transfer pairs and decisions, and nothing else. A demo account that also holds a statement you uploaded yourself is kept, with that statement, and is no longer marked as demo. The API is `POST /api/demo` and `DELETE /api/demo`, behind the sign-in.

## How parsing works

A parser has two halves, stored together:

- `prompt` — a precise prose description of the file shape. This is the source of truth you audit and edit.
- `spec` — the machine form: delimiter, header row, column names, date format, decimal/thousands convention, sign convention, status filter, fee handling, description template.

Imports apply the spec deterministically, so they are free and reproducible. If a spec fails on a file (missing column, unparseable dates above a threshold), the import is blocked and the wizard offers to repair or regenerate. A new file with a changed header signature gets a new parser version; the previous one is archived.

Spreadsheets are read with `exceljs` in `src/lib/ingest/file-to-csv.ts`: the first non-empty sheet becomes CSV unless you pick another in the import wizard's **Sheet** picker (the workbook limits still apply), real Excel dates become ISO dates, and legacy `.xls` is refused with a clear message. From there a spreadsheet and a CSV are the same file.

CSV text is decoded as UTF-8 when it is valid UTF-8 and as windows-1253 otherwise. If letters look wrong in the preview, the **Encoding** picker re-reads the file as UTF-8, windows-1253, ISO-8859-7 or windows-1252. The chosen sheet or encoding is what gets stored and imported, and the earlier upload that was not imported is replaced.

`src/lib/parser/guess.ts` is the bootstrap: it detects the delimiter, header, columns (Greek and English headers), date format and decimal convention without a model. The LLM refines that guess rather than starting from nothing.

### Sharing parsers

**Parsers → Export** downloads a parser as a small JSON file (`GET /api/parsers/:id/export`) holding the prompt and the spec only: no sample header, header signature, notes, model, ids or account details. Values seen in the account's statements (every cell outside the header row, including any preamble above it), header cells the spec does not use, IBANs, account-number-like digit runs and the names you entered are replaced in the prompt, so read the file before sharing it. **Import a parser file** (`POST /api/parsers/import`) adds one to an account as a draft after checking it: at most 64 KB, JSON only, the right `format` and `version`, a spec that passes `parserSpecSchema`, and any `pattern`/`regex` value through the rule regex guard; anything else is rejected with a message and nothing is stored. The import wizard offers an imported parser when it reads the uploaded file cleanly, and importing with it approves a version for that account. Community parsers, their format and a privacy checklist live in [`parsers/`](parsers/README.md).

## Dedup

- `fingerprint = sha256(account | date | amount | normalised description)` — unique per account, enforced by an index.
- `similarityKey = account | date | amount` — used to flag suspects, never to drop rows.
- `statements.file_hash` refuses the same file twice.
- Exports carry both `id` and `fingerprint`, so merging two exports is a union keyed on `id`.

## Undoing an import

Deleting a statement (Accounts → **Delete**, or **Undo import** right after importing; both ask first, through `DELETE /api/statements/:id` behind the sign-in) removes its transactions and everything derived from them: decisions, categories and approvals on those rows, and every transfer pair they are a leg of. The other leg of a confirmed transfer goes back to uncategorised so it can be paired again. Dedup is then re-evaluated for the account: the remaining statements are re-applied with their parsers, so rows that had been skipped as duplicates of the deleted ones come back under their own statement (rows you deleted on purpose stay deleted). Suspects, transfer suggestions and analytics are derived from the ledger and follow. The rows are not tombstoned, so the same file can be uploaded again.

## Balance reconciliation

Each imported statement can carry an optional opening and closing balance, in integer cents. If the parser maps a balance column and every row agrees with its neighbour (previous balance plus amount, in file order, oldest or newest first), both are filled in from the file at import. Otherwise, or to correct them, type them right after the import or later on Accounts (`PATCH /api/statements/:id` with `openingCents` and `closingCents`, `null` to clear). Typed balances are never overwritten by the file.

Accounts then checks each account:

- **Mismatch**: the statement's transactions, as they stand in the ledger, do not add up to closing minus opening. The statement is re-parsed with the parser that imported it and each distinct row is looked up by fingerprint, so rows another overlapping statement brought in still count, while rows dedup skipped or you deleted do not. A same-day repeat that dedup kept only once shows up here.
- **Gap**: a statement's opening balance differs from the previous statement's balance. Statements are ordered by their first and last booking date; when two overlap they are not compared.
- **Running balance**: each statement's closing balance, or the last known balance carried forward with its transactions, and the account's latest balance with its date.

Transfers count in reconciliation: they move real money in and out of the account, even though they are excluded from spend and income totals.

## Transfers

An outflow from one account and an inflow to another are the same money twice. `/transfers` proposes pairs (same amount, opposite signs, different accounts, within three days) with a confidence score and the reasons behind it. Confirming a pair parks both legs under `Equity:Internal-transfer:Account-transfer` and they stop counting as spend or income — in the dashboard, in analytics and in coverage. Pairs you dismiss are remembered, and unlinking restores both rows to uncategorised.

This is what makes cross-account analytics honest: a top-up from checking into Revolut would otherwise appear as €300 of spending plus €300 of income.

## Context and MCP

`/context` holds the facts the transactions cannot tell: where the household lives, when its tax year starts, what housing costs, its goals and targets, each earner's employment and pay, and a **monthly cap per category** compared against actuals. People come from the accounts table — a family member without an account has no card yet.

The same data is exposed over MCP at `/api/mcp` (streamable HTTP). On the Context page create one named, read-only bearer token per client and revoke any of them individually; tokens are stored only as SHA-256 hashes and shown once, each shows when it was last used, calls are rate limited per token (120 a minute, `PENNYLOOM_MCP_RATE_LIMIT` to change) and the last ones are listed there, without their arguments. The surface is deliberately **read-only**:

- `get_context`, `list_accounts`, `list_categories`
- `query_transactions`, `summarize_spending`, `budget_status`
- `get_uncategorised`, `find_duplicates`, `list_rules`, `list_transfers`, `get_transaction`
- resources: `ledger://context`, `ledger://taxonomy`, `ledger://accounts`
- prompts: `monthly_review`, `family_budget_check`, `rule_from_merchants`

Connecting a client:

```json
{
  "mcp": {
    "pennyloom": {
      "type": "remote",
      "url": "http://localhost:3000/api/mcp",
      "headers": { "Authorization": "Bearer <token from /context>" }
    }
  }
}
```

An advisor can therefore see the household frame, the ledger and the budget positions, and can recommend — but every change still happens in the UI, where the owner approves it.

### Optional Veilkeep facts

If you keep household facts (who is in the household, rent, routines) in [Veilkeep](https://github.com/sp1thas/veilkeep), Pennyloom can read them over MCP stdio so you do not type them twice. It is **off by default** under **Settings → Veilkeep**: enable it, then set the command (default `veilkeep`, an absolute path is recommended), arguments (default `serve`) and allowed topics (default `family`, `finance`, `home`). While the switch is off, no process is spawned and prompts are unchanged.

- **Read-only and allow-listed.** Pennyloom only calls `read_persona(topic)` for topics on the list (`search(query, topic)` only with an allow-listed topic); write tools are never called.
- **Placeholders stay placeholders.** Facts are added to the categoriser and rule-prompt requests as a `Household facts (from Veilkeep)` block with `{{PARTNER}}`-style placeholders intact. What reaches the model vendor is revealed in the same **What will be sent to the model** preview: those facts plus your ledger data as before; Veilkeep's vault values never leave Veilkeep. See [docs/ai-data-flow.md](docs/ai-data-flow.md).
- **Shown and not stored.** The Context page lists the topics read under **From Veilkeep**; facts are cached in memory for five minutes and never written to `db.sqlite`, backups, exports or `/api/mcp`. Failures (missing command, timeout, crash) leave every AI task working without the facts and show the last error in Settings. Details in [docs/mcp.md](docs/mcp.md#optional-household-facts-from-veilkeep).

## Rules

A rule is `{ prompt text, matcher, category, priority, status, provenance }`. The matcher supports `contains`, `equals`, `starts_with`, `regex`, amount comparisons, direction, and AND/OR composition. Rules run in priority order, then specificity; the tester reports matches, conflicts and samples before approval, and can apply the rule to matching rows already in the ledger.

In Review, **Suggest** runs the approved rules over the batch first and only sends what is left to the model, so a settled merchant costs nothing. Every categorisation — in the review queue or the transactions table — proposes a widening rule locally (no tokens). “Sharpen with AI” asks the rule compiler for a better matcher.

Once a rule prompt is drafted, **Improve prompt** rewrites it against the project's own context — the taxonomy, the accounts, the rules already in force and the household conventions (bank text stays as printed, transfers and loan principal are not consumption, loan interest is a cost) — and lists what it clarified.

## Analytics

`/analytics` answers "where does the money go" over any range. Everything is derived from `transactions`; nothing is stored twice.

- **Range**: presets (this month, last month, last 3 months, year to date, last 12 months, all time) or explicit dates. "All time" starts at the first transaction on file.
- **Granularity**: day, week (ISO), month, quarter, year. A range too wide for daily bars steps the chart up to weeks or months and says so.
- **Category depth**: division, group, class or leaf, so the same spend rolls up at four levels.
- **Scopes**: `Everything` includes approved, suggested and uncategorised rows; `Settled only` keeps approved. `All outflows` includes transfers, cash and loan principal; `Consumption only` removes them and reports the excluded total separately.
- **Uncategorised** is always its own series, KPI and panel — including it in the totals is the point.
- Charts are Recharts: stacked spend bars with income on a dashed right-hand axis. Clicking a bar opens that period in Transactions; category rows and merchants link to their filtered lists.

Aggregation is a pure function in `src/lib/analytics/aggregate.ts`, covered by unit tests (bucketing across ISO week and year boundaries, gap filling, depth rollups, previous-period comparison). The page reads the filter state from the URL, so any view is linkable.

## Reports

`/reports` gives a **monthly** (`?month=YYYY-MM`) or **annual** (`?year=YYYY`) summary:

- income, spend, net and consumption;
- a weekly or monthly breakdown;
- spend by category and the top merchants;
- **budget versus actual**.

Budget versus actual uses the same monthly windows and category subtrees as the caps in Context. For an annual report, each monthly cap is multiplied by the number of months covered, so a year still in progress counts only up to the current month.

The figures come from the same rows and the same `aggregate` function as Analytics with its default options, so they reconcile with Analytics for the same range (tested). Matched internal transfers are never counted.

**Print or save as PDF** opens `/reports/print`. It renders without the sidebar or other app chrome, in light print colours, and is ready for the browser's print dialog. Printing `/reports` directly also hides the chrome. The logic is in `src/lib/reports/summary.ts`.

## Greek 30% e-spending

`/e-spending` estimates each person's progress toward the Greek requirement to spend 30% of real income electronically (at most €20,000 of spending), the shortfall, the 22% extra tax on it, and when it is due ("€X short, N weeks left"). Income comes from Context, spending from categorised card and e-banking outflows. Internal transfers, cash, taxes, loans, rent and vehicle purchases are left out, and outpatient health services count twice. Every row shows why it counted, and you can count or leave out any of them. It is an estimate, not tax advice. The parameters are kept per tax year, with sources, in `src/lib/tax/gr-espending-params.ts`. See [docs/greek-e-spending.md](docs/greek-e-spending.md).

## Categories

COICOP 2018 under `Expenses`: division, group, class, then an optional leaf. The first three levels are fixed. New categories can only be added as leaves, from the Categories screen, and are immediately available to rules, the categoriser and the export. Division **00 (Non-Consumption)** holds interest credited, direct taxes and transfers; `Expenses:Excluded` holds cash, loan principal and donations. Neither division counts as consumption.

## Language and theme

The UI is available in English (default) and Greek. Pick the language and a theme (system, light or dark) under **Settings → Language and appearance**; the login and setup screens also have a language switch. The choice is kept in a cookie, so the server renders the right language and theme on the first paint, and saved in the settings table, so another browser picks it up after signing in. Dates, numbers and money follow the language: `05 Mar 2026` and `€1,234.56` in English, `05 Μαρ 2026` and `1.234,56 €` in Greek. Category paths, bank text, the export, API errors and model prompts stay in English. The printable report (`/reports/print`) is always light.

The strings live in `src/lib/i18n/messages/{en,el}/`, one file per screen; see "Adding UI strings" in [AGENTS.md](AGENTS.md).

## Export columns

Text cells that start with `=`, `+`, `-` or `@` (or a tab or line break) are exported with a leading `'` so spreadsheets never evaluate bank text as a formula. Amounts are unchanged.


`id, account_id, org, person, account_type, date, value_date, amount, currency, direction, description_raw, counterparty, vendor, category_path, coicop_division, coicop_group, coicop_class, coicop_leaf, confidence, status, source, rule_id, rule_prompt, statement_file, statement_row, fingerprint`

UTF-8 with a BOM so Excel reads Greek text correctly. Amounts are signed decimal strings.

## Scripts

| command | what it does |
| --- | --- |
| `npm run dev` | dev server |
| `npm run build` / `npm start` | production build and server |
| `npm test` | vitest: parser, values, dedup, rules engine, import, every API route (including sign-in, session and same-origin behaviour), MCP auth, tools, resources and prompts, export, AI tasks against a mocked OpenRouter, transfers, analytics, context, ingest, synthetic bank fixtures. Tests never touch the network. |
| `node scripts/generate-fixtures.mjs` | regenerate the synthetic statements in `fixtures/statements/` |
| `npx tsx scripts/import-benchmark.ts --url <server>` | time real imports of the synthetic fixtures plus a generated 5,000-row statement against a fresh running server (native or Docker); CI runs it on arm64 |
| `npm run test:coverage` | the tests with a v8 coverage report; fails below the thresholds in `vitest.config.ts` (CI runs this) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run backup` | snapshot the database into `$TXN_HOME/backups/` (`-- --config out.json` also writes the config JSON) |
| `npm run restore -- <file>` | restore a snapshot (app stopped; `--force` to replace an existing database), or `-- --config in.json` to merge a config backup |

Migrations are applied automatically on first database access (`src/db/migrate.ts`); there is no separate step. The ordered migrations in `src/db/migrate.ts` are the single source of truth for the database shape; `src/db/schema.ts` mirrors them for Drizzle, and a test fails when the two drift apart. To change the schema, edit `schema.ts`, append a migration with the next `user_version`, and run `npm test`.

`fixtures/statements/` holds synthetic bank statements (invented names and amounts): CSV with signed amounts, semicolon CSV with debit and credit columns, a Greek-header file in windows-1253, an XLSX card statement, with internal transfers, duplicates and an overlapping export. `src/lib/fixtures/statements.ts` lists them in import order with a demo account each; tests import every one of them and the demo data seeds from the same list.

## Notes

- Tailwind is pinned to `4.3.0`; the Node minimum is now 22, so this pin can be revisited.
- Money is integer cents in the database and everywhere in code; format it with `src/lib/format.ts`.
- The app trusts nothing the model says: every response is zod-validated, retried once with the error appended, and constrained to existing category paths.

## Sign-in

The first time you open the app it asks for the one-time setup code from the server log and a password (at least 12 characters). It is stored only as a salted scrypt hash. After that every page and API route requires signing in, except `/api/mcp`, which has its own bearer token.

- Sessions last 7 days and use an `HttpOnly`, `SameSite=Strict` cookie (`Secure` behind HTTPS). Each session is also recorded on the server (only a hash of its id), so signing out ends it for good: a copy of the cookie stops working too.
- **Settings → Sign-in and sessions** lists the active sessions (device, signed in, last seen), has **Sign out everywhere** (ends every session, this one included, without changing the password) and changes the password, which signs out every other browser.
- Every state-changing request must come from the same origin, which blocks cross-site request forgery.
- Repeated wrong passwords are slowed down (5 free attempts, then growing delays up to 15 minutes).
- First-run setup needs a one-time **setup code** that the server prints to its log on start (the terminal running `npm start`, `docker logs pennyloom` or `journalctl`), as a line starting `Pennyloom first-run setup code:`. Only someone who can read that log can set the first password, from this machine or through a reverse proxy. The code works once; a restart before setup prints a new one. For a headless install, set `PENNYLOOM_PASSWORD` in the environment instead; it is used only when no password exists yet, and then no code is printed.
- Forgot the password? Stop the app and run `sqlite3 "$TXN_HOME/db.sqlite" "delete from settings where key in ('authPasswordHash','authSessionSecret')"`, then restart it and open `/setup` with the new setup code from the log.

## Network exposure

`npm run dev` and `npm start` bind to `127.0.0.1`, so the app is reachable only from the machine it runs on; the Docker setup publishes on `127.0.0.1` for the same reason. If you deliberately need other devices to reach it (for example a home server), run `npx next start -H 0.0.0.0` behind a reverse proxy that terminates HTTPS; the password and your ledger would otherwise cross the network in clear text. When a request arrives through a non-loopback host the UI shows a warning banner. The banner is a safeguard, not access control, and a proxy that rewrites the `Host` header can hide it.

## Licence

Released under the [GNU Affero General Public License v3.0](LICENSE) (`AGPL-3.0-only`). You may use, modify and self-host it freely; if you offer a modified version as a network service, you must make your source available to its users under the same licence.

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). What the app protects, from whom and what remains risky is in the [threat model](docs/threat-model.md). Changes are listed in [CHANGELOG.md](CHANGELOG.md); upgrading between releases is in [docs/upgrading.md](docs/upgrading.md) and the release process in [RELEASING.md](RELEASING.md).
