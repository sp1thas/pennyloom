import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonRequest, readBody, useTempHome } from "./helpers";

/**
 * The optional Veilkeep MCP stdio integration (#99), against a synthetic fake stdio server
 * (fixtures/veilkeep/fake-server.mjs). No Veilkeep install is needed, and nothing is persisted.
 */

let home = "";
const FIXTURE = join(__dirname, "..", "..", "..", "fixtures", "veilkeep", "fake-server.mjs");
let logPath = "";

let settings: typeof import("@/lib/settings");
let client: typeof import("@/lib/veilkeep/client");
let facts: typeof import("@/lib/veilkeep/facts");
let tasks: typeof import("@/lib/ai/tasks");
let db: ReturnType<typeof import("@/db").getDb>;
let schema: typeof import("@/db/schema");
let backup: typeof import("@/lib/server/backup-config");

const logEntries = (): Record<string, unknown>[] => {
  if (!existsSync(logPath)) return [];
  return readFileSync(logPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
};

function configure(mode = "normal", overrides: Partial<Parameters<typeof settings.saveSettings>[0]> = {}) {
  settings.saveSettings({
    veilkeepEnabled: true,
    veilkeepCommand: process.execPath,
    veilkeepArgs: `${FIXTURE} ${logPath} ${mode}`,
    veilkeepTopics: ["family", "finance", "home"],
    ...overrides,
  });
}

beforeAll(async () => {
  home = useTempHome("veilkeep");
  logPath = join(home, "fake-server.log");
  settings = await import("@/lib/settings");
  client = await import("@/lib/veilkeep/client");
  facts = await import("@/lib/veilkeep/facts");
  tasks = await import("@/lib/ai/tasks");
  db = (await import("@/db")).getDb();
  schema = await import("@/db/schema");
  backup = await import("@/lib/server/backup-config");
});

beforeEach(async () => {
  await client.resetVeilkeepState();
  rmSync(logPath, { force: true });
  settings.saveSettings({
    veilkeepEnabled: false,
    veilkeepCommand: "veilkeep",
    veilkeepArgs: "serve",
    veilkeepTopics: ["family", "finance", "home"],
    baseUrl: "",
    apiKey: "",
  });
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await client.resetVeilkeepState();
});

afterAll(async () => {
  await client.resetVeilkeepState();
});

describe("veilkeep off by default", () => {
  it("spawns nothing and returns no facts while disabled", async () => {
    configure("normal", { veilkeepEnabled: false, veilkeepCommand: "/nonexistent-veilkeep" });
    const result = await client.getVeilkeepFacts();
    expect(result).toEqual({ enabled: false, topics: [], error: null, fetchedAt: null });
    expect(existsSync(logPath)).toBe(false);
    const status = client.getVeilkeepStatus();
    expect(status).toMatchObject({ enabled: false, lastError: null, calls: [] });

    // With no facts, AI requests are byte-for-byte the same shape as before (no facts key at all).
    const payload = JSON.parse(
      tasks.categorizeRequest({
        transactions: [],
        categoryPaths: ["Expenses:Food"],
        knownRules: [],
        veilkeepFacts: result.topics,
      }).user,
    ) as Record<string, unknown>;
    expect("householdFactsFromVeilkeep" in payload).toBe(false);
  });
});

describe("reading allow-listed topics", () => {
  it("calls read_persona only for the allow-listed topics, keeps placeholders, and caches in memory", async () => {
    configure("normal", { veilkeepTopics: ["family", "home"] });
    const result = await client.getVeilkeepFacts();
    expect(result.enabled).toBe(true);
    expect(result.error).toBeNull();
    expect(result.fetchedAt).toBeTruthy();
    expect(result.topics).toEqual([
      { topic: "family", text: "{{PARTNER}} works at a hospital." },
      { topic: "home", text: "Live near {{CITY}} with {{PARTNER}}." },
    ]);

    const calls = logEntries();
    expect(calls).toEqual([
      { tool: "read_persona", args: { topic: "family" } },
      { tool: "read_persona", args: { topic: "home" } },
    ]);
    expect(calls.some((call) => call.tool === "read_persona" && (call.args as { topic: string }).topic === "health")).toBe(false);
    for (const writeTool of ["remember", "correct", "write_for_real"]) {
      expect(calls.some((call) => call.tool === writeTool)).toBe(false);
    }

    // Second read inside the cache window does not touch the process again.
    const again = await client.getVeilkeepFacts();
    expect(again).toEqual(result);
    expect(logEntries()).toHaveLength(2);

    const status = client.getVeilkeepStatus();
    expect(status.calls).toHaveLength(2);
    expect(status.calls.every((entry) => entry.tool === "read_persona" && entry.ok)).toBe(true);
    expect(JSON.stringify(status)).not.toContain("{{PARTNER}}");
  });

  it("enforces the topic allow-list before any search call", async () => {
    configure("normal", { veilkeepTopics: ["family"] });
    const refused = await client.searchVeilkeep("hospital", "health");
    expect(refused).toBe("");
    expect(logEntries()).toEqual([]);

    const allowed = await client.searchVeilkeep("hospital", "family");
    expect(allowed).toContain("family");
    expect(logEntries()).toEqual([{ tool: "search", args: { query: "hospital", topic: "family" } }]);
  });

  it("disconnects when the switch is turned off", async () => {
    configure("normal");
    const first = await client.getVeilkeepFacts();
    expect(first.topics).toHaveLength(3);
    settings.saveSettings({ veilkeepEnabled: false });
    const off = await client.getVeilkeepFacts();
    expect(off).toEqual({ enabled: false, topics: [], error: null, fetchedAt: null });
    expect(client.getVeilkeepStatus()).toMatchObject({ enabled: false, lastError: null });
    const before = logEntries().length;
    await client.getVeilkeepFacts();
    expect(logEntries()).toHaveLength(before);
    expect(client.getVeilkeepStatus().calls).toHaveLength(3);
  });
});

describe("facts are never persisted", () => {
  it("leaves facts out of every database table, config backups and call records", async () => {
    configure("normal");
    const result = await client.getVeilkeepFacts();
    expect(result.topics.length).toBeGreaterThan(0);

    const tables = db.all<{ name: string }>(sql`SELECT name FROM sqlite_master WHERE type = 'table'`);
    const dump = tables
      .map(({ name }) => JSON.stringify(db.all(sql.raw(`SELECT * FROM "${name.replaceAll('"', '""')}"`))))
      .join("\n");
    for (const needle of ["{{PARTNER}}", "works at a hospital.", "for the flat.", "{{CITY}}"]) {
      expect(dump).not.toContain(needle);
    }

    const config = JSON.stringify(backup.exportConfig(db.$client));
    expect(config).not.toContain("{{PARTNER}}");
    expect(config).not.toContain("works at a hospital.");

    expect(JSON.stringify(client.getVeilkeepStatus().calls)).not.toContain("{{PARTNER}}");
    // Settings hold only the configuration, never the read facts.
    const settingRows = db.select().from(schema.settings).all().map((row) => row.value).join("\n");
    expect(settingRows).not.toContain("{{PARTNER}}");
  });
});

describe("failure modes degrade quietly", () => {
  it("reports a missing command and retries at most once a minute", async () => {
    configure("normal", { veilkeepCommand: "/nonexistent-veilkeep-binary", veilkeepArgs: "" });
    const result = await client.getVeilkeepFacts();
    expect(result).toMatchObject({ enabled: true, topics: [], fetchedAt: null });
    expect(result.error).toContain("Veilkeep command not found");
    expect(client.getVeilkeepStatus().lastError).toContain("Veilkeep command not found");
  });

  it("shows the first stderr line from a process that exits at start and throttles relaunch", async () => {
    configure("crash");
    const first = await client.getVeilkeepFacts();
    expect(first.topics).toEqual([]);
    expect(first.error).toBe("Veilkeep is not initialised yet: run veilkeep init first");
    const starts = () => logEntries().filter((entry) => entry.event === "start").length;
    expect(starts()).toBe(1);

    const second = await client.getVeilkeepFacts();
    expect(second.error).toBe(first.error);
    expect(starts()).toBe(1);
  });

  it("refuses a server without read_persona", async () => {
    configure("incompatible");
    const result = await client.getVeilkeepFacts();
    expect(result.topics).toEqual([]);
    expect(result.error).toContain("Incompatible Veilkeep version");
    expect(client.getVeilkeepStatus().lastError).toContain("Incompatible Veilkeep version");
  });

  it("treats an error reply as an empty topic and shows its text in Settings", async () => {
    configure("error", { veilkeepTopics: ["family"] });
    const result = await client.getVeilkeepFacts();
    expect(result.topics).toEqual([]);
    expect(result.error).toBe("Can't read: topic is in a newer data format");
    expect(client.getVeilkeepStatus().lastError).toBe(result.error);
  });

  it("treats a missing topic as empty without an error", async () => {
    configure("normal", { veilkeepTopics: ["missing"] });
    const result = await client.getVeilkeepFacts();
    expect(result).toMatchObject({ topics: [], error: null });
    expect(result.fetchedAt).toBeTruthy();
  });

  it("times out a hung call, returns no facts and can reconnect afterwards", async () => {
    configure("slow", { veilkeepTopics: ["family"] });
    const started = Date.now();
    const result = await client.getVeilkeepFacts(settings.getSettings(), { connectMs: 2000, callMs: 150 });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(result).toMatchObject({ topics: [], fetchedAt: null });
    expect(result.error).toContain("Timed out calling Veilkeep read_persona");
    expect(client.getVeilkeepStatus().lastError).toContain("Timed out");

    // Next use reconnects lazily once the timeout failure is cleared.
    configure("normal", { veilkeepTopics: ["family"] });
    const ok = await client.getVeilkeepFacts();
    expect(ok.topics).toEqual([{ topic: "family", text: "{{PARTNER}} works at a hospital." }]);
  });
});

describe("prompt integration", () => {
  const sample = [{ topic: "family", text: "{{PARTNER}} works at a hospital." }];

  it("adds a 'Household facts (from Veilkeep)' block to every rule and categoriser request", () => {
    expect(facts.formatVeilkeepFactsBlock(sample)).toBe(
      "Household facts (from Veilkeep):\n[family]\n{{PARTNER}} works at a hospital.",
    );
    const requests = [
      tasks.categorizeRequest({
        transactions: [{ index: 0, date: "2026-01-02", amount: 10, currency: "EUR", description: "x", counterparty: "" }],
        categoryPaths: ["Expenses:Food"],
        knownRules: [],
        veilkeepFacts: sample,
      }),
      tasks.compileRuleRequest({ instruction: "x is y", categoryPaths: ["Expenses:Food"], accounts: [], veilkeepFacts: sample }),
      tasks.proposeRuleRequest({ categoryPath: "Expenses:Food", examples: [], existingRules: [], veilkeepFacts: sample }),
      tasks.improveRuleRequest({ prompt: "x is y", categories: ["Expenses:Food"], accounts: [], existingRules: [], veilkeepFacts: sample }),
    ];
    for (const request of requests) {
      const payload = JSON.parse(request.user) as Record<string, unknown>;
      expect(payload.householdFactsFromVeilkeep).toBe(facts.formatVeilkeepFactsBlock(sample));
      expect(String(payload.householdFactsFromVeilkeep)).toContain("Household facts (from Veilkeep)");
      expect(String(payload.householdFactsFromVeilkeep)).toContain("{{PARTNER}}");
    }
  });

  it("wires the facts into the rule compiler and categoriser dry runs", async () => {
    settings.saveSettings({ baseUrl: "http://localhost:11434/v1" });
    configure("normal", { veilkeepTopics: ["family"] });
    const now = new Date().toISOString();
    db.insert(schema.accounts)
      .values({ id: "checking", org: "Example Bank", person: "Demo Person", type: "checking", currency: "EUR", createdAt: now })
      .run();
    db.insert(schema.transactions)
      .values({
        id: "tx1",
        accountId: "checking",
        fingerprint: "fp-tx1",
        similarityKey: "sk-tx1",
        postedAt: "2026-01-02",
        amountCents: -1000,
        currency: "EUR",
        description: "SYNTHETIC SHOP",
        counterparty: "Synthetic Shop",
        status: "uncategorized",
        createdAt: now,
        updatedAt: now,
      })
      .run();

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL | Request) => {
        if (!String(url).endsWith("/models")) throw new Error(`model call during a dry run: ${String(url)}`);
        return new Response(JSON.stringify({ data: [{ id: "llama3.1:8b" }] }));
      }),
    );

    const compileRoute = await import("@/app/api/rules/compile/route");
    const suggestRoute = await import("@/app/api/suggest/route");

    type Dry = {
      dryRun: boolean;
      preflight: { requests: { body: { messages: { role: string; content: string }[] } }[] };
    };
    const compiled = await readBody<Dry>(
      await compileRoute.POST(jsonRequest("POST", "/api/rules/compile", { instruction: "shop is groceries", dryRun: true })),
    );
    const suggested = await readBody<Dry>(
      await suggestRoute.POST(jsonRequest("POST", "/api/suggest", { ids: ["tx1"], dryRun: true })),
    );

    for (const response of [compiled, suggested]) {
      expect(response.preflight.requests.length).toBeGreaterThan(0);
      const user = response.preflight.requests[0].body.messages.find((message) => message.role === "user")!;
      const payload = JSON.parse(user.content) as Record<string, unknown>;
      expect(String(payload.householdFactsFromVeilkeep)).toContain("Household facts (from Veilkeep)");
      expect(String(payload.householdFactsFromVeilkeep)).toContain("{{PARTNER}} works at a hospital.");
    }
  });
});

describe("settings route", () => {
  it("stores, validates and returns the Veilkeep settings", async () => {
    const route = await import("@/app/api/settings/route");
    const bad = await route.PATCH(jsonRequest("PATCH", "/api/settings", { veilkeepTopics: ["../secrets"] }));
    expect(bad.status).toBe(422);

    const saved = await readBody<{ settings: Record<string, unknown> }>(
      await route.PATCH(
        jsonRequest("PATCH", "/api/settings", {
          veilkeepEnabled: true,
          veilkeepCommand: "/usr/local/bin/veilkeep",
          veilkeepArgs: "serve",
          veilkeepTopics: ["family", "finance", "family"],
        }),
      ),
    );
    expect(saved.settings).toMatchObject({
      veilkeepEnabled: true,
      veilkeepCommand: "/usr/local/bin/veilkeep",
      veilkeepArgs: "serve",
      veilkeepTopics: ["family", "finance"],
    });
    expect(settings.getSettings().veilkeepTopics).toEqual(["family", "finance"]);
    // Reset so no later test tries to launch a real binary.
    await route.PATCH(jsonRequest("PATCH", "/api/settings", { veilkeepEnabled: false }));
  });
});
