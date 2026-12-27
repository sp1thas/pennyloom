/** Settings: appearance, model endpoint, key and models, privacy, review, usage, backups. */
export const settings = {
  metaTitle: "Settings · Pennyloom",
  eyebrow: "Settings",
  title: "Models, key, and how much rope",
  description:
    "Everything here is local. The key never leaves this machine except in a request to the model endpoint you configure.",
  modelsError: "Could not list models",
  statModelCalls: "Model calls",
  statSpent: "{amount} spent",
  statNoCost: "No cost recorded yet",
  statApproved: "Approved rows",
  statApprovedHint: "Categorised and settled",
  statDatabase: "Database",

  // Appearance
  appearanceTitle: "Language and appearance",
  appearanceDescription: "Saved in this browser and in the database, so the next page already opens in your choice.",
  language: "Language",
  languageHint: "Category paths stay in English in every language.",
  theme: "Theme",
  "theme.system": "System",
  "theme.light": "Light",
  "theme.dark": "Dark",
  themeHint: "System follows your operating system's light or dark setting.",

  // Sign-in and sessions
  securityTitle: "Sign-in and sessions",
  securityDescription:
    "Every browser that signs in gets its own session, stored on the server. Signing out ends it there too, so a copied cookie stops working.",
  sessionCount_one: "{count} session",
  sessionCount_other: "{count} sessions",
  sessionsTitle: "Active sessions",
  sessionUnknownDevice: "Unknown device",
  sessionThisBrowser: "This browser",
  sessionTimes: "Signed in {created} · last seen {seen}",
  signOutEverywhere: "Sign out everywhere",
  signOutEverywhereHint:
    "Ends every session, this one included. Your password stays the same; you sign in again here.",
  signOutEverywhereConfirm: "Sign out every browser, including this one?",
  signOutEverywhereFailed: "Could not sign out everywhere",
  changePasswordTitle: "Change password",
  changePasswordHint: "Signs out every other browser. This one stays signed in.",
  currentPassword: "Current password",
  newPassword: "New password",
  newPasswordHint: "At least {min} characters.",
  confirmNewPassword: "Confirm new password",
  passwordMismatch: "Passwords do not match.",
  changePassword: "Change password",
  passwordChanged: "Password changed. Every other browser has been signed out.",
  passwordChangeFailed: "Could not change the password",

  // Data location
  dataTitle: "Where the data lives",
  dataDescription: "Keep this outside the repo and outside any sync folder.",
  dataDirectory: "Data directory",
  dataNote:
    "Override with {env}. Statements are stored with the ledger so an import can always be reproduced from its original file. Do not copy the database file by hand while the app runs; use the backups below.",

  // Safety
  safetyTitle: "Safety defaults",
  safety1: "A model can only choose a category that already exists in the tree.",
  safety2: "Rules are tested against history before approval and cannot silently rewrite the ledger.",
  safety3: "Duplicate detection never drops a possible match; suspects are imported and flagged.",
  safety4: "The key is only used server-side, in draft generation and categorisation.",
  safety5:
    "The API key resolution order is settings, then {openRouterEnv} (OpenRouter only) or {llmEnv} (a custom endpoint).",
  safety6:
    "The endpoint is settings, then {baseUrlEnv}, then OpenRouter. Only http(s) URLs without credentials are accepted.",

  // Form feedback
  saveFailed: "Could not save settings",
  keyCleared:
    "The endpoint moved to another server, so the stored API key was cleared. Add the key for the new endpoint if it needs one.",
  badOpenRouterKey: "That does not look like an OpenRouter key",
  enterKey: "Enter a key, or leave it empty if the server needs none",

  // Endpoint
  endpointTitle: "Model endpoint",
  endpointDescription:
    "Any OpenAI-compatible server. OpenRouter is the default; point this at Ollama or LM Studio to keep every request on your machine.",
  customEndpoint: "custom endpoint",
  baseUrl: "Base URL",
  baseUrlHint:
    "The part before /chat/completions, e.g. http://localhost:11434/v1. Only http and https; no credentials in the URL. Changing the server clears the stored key.",
  saveEndpoint: "Save endpoint",
  inUse: "In use: {url}.",
  requestsOpenRouter: "Requests go to OpenRouter and the upstream provider of the model you pick.",
  requestsLocal:
    "Requests go only to this server. A local server usually needs no key, and reports no prices, so cost shows as unknown.",

  // Key and models
  keyAndModels: "Key and models",
  keyDescriptionOpenRouter:
    "One key, three model choices. The key is stored locally in SQLite; the environment variable is used as a fallback.",
  keyDescriptionLocal:
    "The key is optional for a local server. Model ids are whatever the server serves, e.g. llama3.1:8b on Ollama.",
  keyInSettings: "key in settings",
  keyInEnvironment: "key in environment",
  noKey: "no key",
  noKeyNeeded: "no key needed",
  appName: "App name",
  appNameHint: "Sent as X-OpenRouter-Title, so this app is attributed in OpenRouter's analytics and rankings.",
  apiKey: "API key",
  apiKeyHintOpenRouter: "Get one at openrouter.ai/keys. Leave blank to keep the current key.",
  apiKeyHintLocal: "Optional. Only sent to the endpoint above.",
  keyConfigured: "•••••••••••••••• (configured)",
  keyNone: "(none)",
  saveKey: "Save key",
  clearKey: "Clear the stored key",
  catalogueUnavailable: "Model catalogue unavailable: {error}. You can still type a model id by hand.",
  pricingUnknown: "Pricing unknown",
  pricePerMillion: "{input} in / {output} out per M",
  notInCatalogueOpenRouter: "Not in the catalogue; it will still be sent to OpenRouter.",
  notInCatalogueEndpoint: "Not in the catalogue; it will still be sent to the endpoint.",
  modelsAvailable_one: "{count} model available",
  modelsAvailable_other: "{count} models available",
  saveModels: "Save model settings",
  "task.parser": "Parser author",
  "task.parser.description": "Reads a statement header and writes the parser prompt and spec.",
  "task.categorize": "Categorizer",
  "task.categorize.description": "Assigns a COICOP category to batches of unmatched transactions.",
  "task.rule": "Rule compiler",
  "task.rule.description": "Turns a plain-language rule into a matcher and tests its scope.",

  // Privacy
  privacyTitle: "Privacy",
  privacyDescription: "What leaves this machine. Every AI button shows the exact request before it is sent.",
  redactionOn: "redaction on",
  redactionOff: "redaction off",
  redactLabel: "Redact IBANs, account numbers and names before sending",
  redactHint:
    "IBANs, card- and account-number-like digit runs, and the names you entered for accounts, people and the household are replaced with placeholders such as [IBAN_1] or [NAME_1]; the model's answer is restored locally. Merchant names stay visible. Transfers to family members become harder for the model to recognise, so expect a few more of them in the review queue.",

  // Veilkeep (optional MCP household facts)
  veilkeepTitle: "Veilkeep",
  veilkeepDescription:
    "Optionally read household facts from Veilkeep over MCP. Off by default; nothing is started while it is off.",
  veilkeepOn: "on",
  veilkeepOff: "off",
  veilkeepEnable: "Use Veilkeep",
  veilkeepEnableHint:
    "When on, Pennyloom launches the command below as the server's user and reads only the allowed topics. Facts stay in memory and are never written to the database, backups or exports.",
  veilkeepCommand: "Command",
  veilkeepCommandHint:
    "An absolute path is recommended (the one veilkeep doctor reports); uvx works too. Passed to the system directly, without a shell.",
  veilkeepArgs: "Arguments",
  veilkeepArgsHint:
    "Separated on whitespace. Default serve; veilkeep-mcp with no arguments is equivalent.",
  veilkeepTopics: "Allowed topics",
  veilkeepTopicsHint:
    "Comma-separated, e.g. family, finance, home. Pennyloom never reads a topic outside this list.",
  veilkeepSave: "Save Veilkeep settings",
  veilkeepSaved: "Saved",
  veilkeepStatusTitle: "Status",
  veilkeepLastError: "Last error: {error}",
  veilkeepNoError: "No error recorded.",
  veilkeepLastRead: "Last facts read {when}.",
  veilkeepNeverRead: "No facts read yet.",
  veilkeepCouldNotSave: "Could not save the Veilkeep settings",

  // Review behaviour
  reviewTitle: "Review behaviour",
  reviewDescription: "Auto-acceptance is off by default: the first time a merchant appears, you decide.",
  autoAcceptLabel: "Auto-accept confident AI suggestions",
  autoAcceptHint:
    "Approved when confidence is at least the threshold and you have already approved that merchant under the same category; a merchant seen for the first time always waits for you. Off means every suggestion waits in the queue. Filter Transactions by source “AI” to review them.",
  threshold: "Auto-accept threshold",
  batchSize: "Transactions per review batch",
  batchSizeHint: "How many rows the queue loads and the AI call covers.",
  saveReview: "Save review settings",

  // Usage
  usageTitle: "Model usage and spend cap",
  usageDescription: "Totals come straight from the log of every model call. The month is the calendar month in UTC.",
  noCap: "no cap",
  capProgress: "{spent} of {cap} this month",
  capInvalid: "The cap must be a positive number of dollars, or empty for no cap",
  capSaveFailed: "Could not save the cap",
  capLabel: "Monthly spend cap (USD)",
  capHint:
    "When this month's known spend reaches the cap, or a call's estimated cost would pass it, the call is refused with a message and nothing is sent. Calls with unknown pricing (a local endpoint) are not counted and not blocked. Empty means no cap.",
  capPlaceholder: "No cap",
  saveCap: "Save cap",
  removeCap: "Remove cap",
  thisMonth: "This month",
  allTime: "All time",
  noCalls: "No model calls yet.",
  colTask: "Task",
  colCalls: "Calls",
  colTokens: "Tokens in / out",
  colCost: "Known cost",
  failed: "({count} failed)",
  unpriced: "+{count} unpriced",

  // Backups
  backupsTitle: "Backups",
  backupsDescription:
    "Snapshots are consistent copies of the whole database, safe to take while the app runs. They are written to the backups folder in the data directory.",
  schedule: "every {hours} h, keep {keep}",
  scheduleOff: "schedule off",
  snapshotWritten: "Snapshot written: {name}",
  snapshotFailed: "Could not write the snapshot",
  restoreAdded: "Added {items}. Existing rows were left as they were.",
  restoreNothing: "Nothing new to add.",
  "restored.accounts_one": "{count} account",
  "restored.accounts_other": "{count} accounts",
  "restored.categories_one": "{count} category",
  "restored.categories_other": "{count} categories",
  "restored.parsers_one": "{count} parser",
  "restored.parsers_other": "{count} parsers",
  "restored.rules_one": "{count} rule",
  "restored.rules_other": "{count} rules",
  "restored.person_context_one": "{count} person",
  "restored.person_context_other": "{count} people",
  "restored.household_context_one": "{count} household record",
  "restored.household_context_other": "{count} household records",
  "restored.budgets_one": "{count} budget",
  "restored.budgets_other": "{count} budgets",
  restoreFailed: "Could not restore the config",
  requestFailed: "Request failed ({status})",
  backUpNow: "Back up now",
  downloadConfig: "Download config (JSON)",
  restoreConfig: "Restore config",
  noSnapshots: "No snapshots yet.",
  "reason.manual": "manual",
  "reason.scheduled": "scheduled",
  "reason.pre-migration": "pre-migration",
  "reason.pre-restore": "pre-restore",
  backupsNote:
    "The config file holds accounts, parsers, rules, your own categories and context; restoring it only adds what is missing. To restore a full snapshot, stop the app and run {command}. See docs/backup.md.",
} satisfies Record<string, string>;
