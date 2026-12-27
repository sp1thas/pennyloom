import packageJson from "../../../package.json";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { getSettings } from "@/lib/settings";
import { veilkeepArgsList, type Settings } from "@/lib/config";
import type {
  VeilkeepCallRecord,
  VeilkeepFact,
  VeilkeepFacts,
  VeilkeepStatus,
} from "./facts";

/**
 * The MCP stdio client for the optional Veilkeep integration (#99).
 *
 * Off by default: nothing is spawned while the switch is off. When on, Pennyloom launches the
 * configured command directly (no shell), keeps one connection open, and only ever calls
 * `read_persona(topic)` or `search(query, topic)` with a topic on the owner's allow-list. Facts
 * live in memory for a few minutes and are never persisted or exposed through /api/mcp.
 */

const CONNECT_TIMEOUT_MS = 5_000;
const CALL_TIMEOUT_MS = 5_000;
const CACHE_TTL_MS = 5 * 60_000;
const RETRY_AFTER_MS = 60_000;
const MAX_CALL_RECORDS = 50;
const CLIENT_INFO = { name: "pennyloom", version: packageJson.version };

type Timeouts = { connectMs: number; callMs: number };

type State = {
  client: Client | null;
  transport: StdioClientTransport | null;
  configKey: string | null;
  connecting: Promise<Client | null> | null;
  cache: { key: string; expiresAt: number; result: VeilkeepFacts } | null;
  lastFailureAt: number;
  lastError: string | null;
  lastSuccessAt: string | null;
  calls: VeilkeepCallRecord[];
  stderrLine: string | null;
  timeouts: Timeouts;
};

function freshState(): State {
  return {
    client: null,
    transport: null,
    configKey: null,
    connecting: null,
    cache: null,
    lastFailureAt: 0,
    lastError: null,
    lastSuccessAt: null,
    calls: [],
    stderrLine: null,
    timeouts: { connectMs: CONNECT_TIMEOUT_MS, callMs: CALL_TIMEOUT_MS },
  };
}

const STATE_KEY = Symbol.for("pennyloom.veilkeep");

/** Stored on globalThis so a dev-server reload keeps the same connection and cache. */
function state(): State {
  const store = globalThis as unknown as Record<symbol, State | undefined>;
  store[STATE_KEY] ??= freshState();
  return store[STATE_KEY]!;
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      // The abandoned promise may still settle later; its rejection is not useful.
      promise.catch(() => undefined);
      reject(new Error(message));
    }, ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

const isTimeout = (message: string) => /^Timed out /.test(message);

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function recordCall(
  st: State,
  tool: VeilkeepCallRecord["tool"],
  topic: string,
  ok: boolean,
  error: string | null = null,
) {
  st.calls = [...st.calls.slice(-(MAX_CALL_RECORDS - 1)), { at: new Date().toISOString(), tool, topic, ok, error }];
}

async function closeClient(st: State) {
  const client = st.client;
  st.client = null;
  st.transport = null;
  st.configKey = null;
  st.cache = null;
  if (!client) return;
  try {
    await withTimeout(client.close(), 1_500, "Timed out closing Veilkeep");
  } catch {
    // A process that will not close is abandoned; it cannot block the app.
  }
}

/** Closes the Veilkeep process (when running), drops the cache and clears any retry throttle. */
export async function disconnectVeilkeep(): Promise<void> {
  const st = state();
  await closeClient(st);
  st.lastFailureAt = 0;
  st.lastError = null;
}

/** Test hook: close any connection and start from a clean in-memory state. */
export async function resetVeilkeepState(): Promise<void> {
  const st = state();
  await closeClient(st);
  const store = globalThis as unknown as Record<symbol, State | undefined>;
  store[STATE_KEY] = freshState();
}

function configFor(settings: Settings) {
  return {
    command: settings.veilkeepCommand.trim() || "veilkeep",
    args: veilkeepArgsList(settings.veilkeepArgs),
    topics: settings.veilkeepTopics,
  };
}

function failureMessage(error: string, command: string, stderrLine: string | null): string {
  if (isTimeout(error)) return error;
  if (/Incompatible Veilkeep/i.test(error)) return error;
  if (/ENOENT/i.test(error)) return `Veilkeep command not found: ${command}`;
  if (stderrLine) return stderrLine;
  return error;
}

async function connectClient(st: State, config: { command: string; args: string[] }): Promise<Client | null> {
  const key = JSON.stringify([config.command, config.args]);
  if (st.client && st.configKey === key) return st.client;

  if (st.client && st.configKey !== key) await closeClient(st);
  if (st.connecting) return st.connecting;
  if (st.lastFailureAt > 0 && Date.now() - st.lastFailureAt < RETRY_AFTER_MS) return null;

  st.stderrLine = null;
  st.connecting = (async () => {
    const transport = new StdioClientTransport({
      command: config.command,
      args: config.args,
      stderr: "pipe",
    });
    transport.stderr?.on("data", (chunk: Buffer | string) => {
      if (st.stderrLine) return;
      const line = String(chunk)
        .split(/\r?\n/)
        .map((entry) => entry.trim())
        .find(Boolean);
      if (line) st.stderrLine = line;
    });

    const client = new Client(CLIENT_INFO, { capabilities: {} });
    let connected = false;
    let rejectOnClose: ((error: Error) => void) | null = null;
    const closed = new Promise<never>((_, reject) => {
      rejectOnClose = reject;
    });
    // Client.connect keeps the transport's existing onclose handler, so this runs on an early exit.
    transport.onclose = () => {
      if (!connected) rejectOnClose?.(new Error(st.stderrLine ?? "Veilkeep exited before connecting"));
    };

    try {
      await withTimeout(
        Promise.race([client.connect(transport), closed]),
        st.timeouts.connectMs,
        "Timed out connecting to Veilkeep",
      );
      const listed = await withTimeout(
        client.listTools(),
        st.timeouts.callMs,
        "Timed out waiting for Veilkeep",
      );
      const names = listed.tools.map((tool) => tool.name);
      if (!names.includes("read_persona")) {
        throw new Error("Incompatible Veilkeep version: read_persona is missing");
      }
      connected = true;
      st.client = client;
      st.transport = transport;
      st.configKey = key;
      st.lastFailureAt = 0;
      client.onclose = () => {
        if (st.client === client) {
          st.client = null;
          st.transport = null;
          st.configKey = null;
          st.cache = null;
        }
      };
      return client;
    } catch (error) {
      connected = false;
      let message = errorMessage(error);
      // Give stderr a moment to arrive when a misconfigured process exits at start.
      if (!isTimeout(message) && !/Incompatible/.test(message) && !st.stderrLine) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      message = failureMessage(message, config.command, st.stderrLine);
      st.lastError = message;
      st.lastFailureAt = Date.now();
      try {
        await withTimeout(client.close(), 500, "Timed out closing Veilkeep");
      } catch {
        // Ignore cleanup failures on a connection that never came up.
      }
      return null;
    }
  })();

  try {
    return await st.connecting;
  } finally {
    st.connecting = null;
  }
}

type ToolText = { text: string; isError: boolean };

function textFromResult(result: unknown): ToolText {
  const value = result as { content?: { type?: string; text?: string }[]; isError?: boolean } | undefined;
  const text = (value?.content ?? [])
    .filter((entry) => entry.type === "text" && typeof entry.text === "string")
    .map((entry) => entry.text as string)
    .join("\n")
    .trim();
  return { text, isError: Boolean(value?.isError) };
}

async function callTool(
  st: State,
  client: Client,
  name: "read_persona" | "search",
  args: Record<string, unknown>,
): Promise<ToolText> {
  try {
    const result = await withTimeout(
      client.callTool({ name, arguments: args }),
      st.timeouts.callMs,
      `Timed out calling Veilkeep ${name}`,
    );
    return textFromResult(result);
  } catch (error) {
    const message = errorMessage(error);
    if (isTimeout(message)) {
      // Abandon the hung call and restart the process on the next use.
      st.lastError = message;
      await closeClient(st);
    }
    throw new Error(message);
  }
}

function requireAllowedTopic(settings: Settings, topic: string): void {
  if (!settings.veilkeepTopics.includes(topic)) {
    throw new Error(`Topic "${topic}" is not on the Veilkeep allow-list`);
  }
}

type TopicRead = { text: string | null; error: string | null };

/** Reads one allow-listed topic; an absent topic or an error reply counts as empty. */
async function readTopic(
  st: State,
  client: Client,
  settings: Settings,
  topic: string,
): Promise<TopicRead> {
  requireAllowedTopic(settings, topic);
  try {
    const result = await callTool(st, client, "read_persona", { topic });
    if (result.isError) {
      const text = result.text || "Veilkeep could not read the topic";
      recordCall(st, "read_persona", topic, false, text);
      st.lastError = text;
      return { text: null, error: text };
    }
    if (/There is no topic/i.test(result.text)) {
      recordCall(st, "read_persona", topic, true);
      return { text: null, error: null };
    }
    recordCall(st, "read_persona", topic, true);
    return { text: result.text || null, error: null };
  } catch (error) {
    const message = errorMessage(error);
    recordCall(st, "read_persona", topic, false, message);
    throw error;
  }
}

/**
 * Searches within one allow-listed topic. Never called without a topic, and never with a topic
 * outside the owner's allow-list.
 */
export async function searchVeilkeep(
  query: string,
  topic: string,
  options: { limit?: number; offset?: number; settings?: Settings; timeouts?: Partial<Timeouts> } = {},
): Promise<string> {
  const st = state();
  if (options.timeouts) st.timeouts = { ...st.timeouts, ...options.timeouts };
  const settings = options.settings ?? getSettings();
  if (!settings.veilkeepEnabled) return "";
  // Enforced before any process or MCP call is made.
  if (!settings.veilkeepTopics.includes(topic)) return "";
  const client = await connectClient(st, configFor(settings));
  if (!client) return "";
  try {
    const result = await callTool(st, client, "search", {
      query,
      topic,
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
      ...(options.offset !== undefined ? { offset: options.offset } : {}),
    });
    if (result.isError) {
      const text = result.text || "Veilkeep search failed";
      recordCall(st, "search", topic, false, text);
      st.lastError = text;
      return "";
    }
    recordCall(st, "search", topic, true);
    return result.text;
  } catch (error) {
    const message = errorMessage(error);
    recordCall(st, "search", topic, false, message);
    st.lastError = message;
    return "";
  }
}

/**
 * Reads the allow-listed topics from Veilkeep, with a five-minute in-memory cache. Any failure
 * returns no facts and records a status message for Settings; AI tasks then run as without
 * Veilkeep. Nothing is spawned while the switch is off.
 */
export async function getVeilkeepFacts(
  settings: Settings = getSettings(),
  timeouts?: Partial<Timeouts>,
): Promise<VeilkeepFacts> {
  const st = state();
  if (timeouts) st.timeouts = { ...st.timeouts, ...timeouts };

  if (!settings.veilkeepEnabled) {
    await closeClient(st);
    return { enabled: false, topics: [], error: null, fetchedAt: null };
  }

  const config = configFor(settings);
  const cacheKey = JSON.stringify([config.command, config.args, config.topics]);
  if (st.cache && st.cache.key === cacheKey && st.cache.expiresAt > Date.now()) {
    return st.cache.result;
  }

  const client = await connectClient(st, config);
  if (!client) {
    st.cache = null;
    return { enabled: true, topics: [], error: st.lastError ?? "Veilkeep is not available", fetchedAt: null };
  }

  const topics: VeilkeepFact[] = [];
  let failure: string | null = null;
  for (const topic of config.topics) {
    try {
      const read = await readTopic(st, client, settings, topic);
      if (read.error) {
        failure ??= read.error;
        st.lastError = read.error;
      }
      if (read.text) topics.push({ topic, text: read.text });
    } catch (error) {
      const message = errorMessage(error);
      st.lastError = message;
      failure ??= message;
      if (!st.client) {
        // The process died or timed out: stop calling and retry lazily on the next use.
        st.cache = null;
        return { enabled: true, topics, error: failure, fetchedAt: null };
      }
    }
  }

  const fetchedAt = new Date().toISOString();
  const result: VeilkeepFacts = { enabled: true, topics, error: failure, fetchedAt };
  st.lastSuccessAt = fetchedAt;
  st.lastError = failure;
  st.lastFailureAt = 0;
  st.cache = { key: cacheKey, expiresAt: Date.now() + CACHE_TTL_MS, result };
  return result;
}

export function getVeilkeepStatus(settings: Settings = getSettings()): VeilkeepStatus {
  const st = state();
  return {
    enabled: settings.veilkeepEnabled,
    lastError: settings.veilkeepEnabled ? st.lastError : null,
    lastSuccessAt: st.lastSuccessAt,
    calls: st.calls,
  };
}
