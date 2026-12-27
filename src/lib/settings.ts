import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { settings } from "@/db/schema";
import { OPENROUTER_BASE_URL, isOpenRouter, safeBaseUrl } from "./ai/endpoint";
import {
  DEFAULT_MODELS,
  DEFAULT_SETTINGS,
  VEILKEEP_TOPIC_PATTERN,
  type ModelTask,
  type Settings,
} from "./config";
import { isLocale, isTheme } from "./i18n/config";

function readAll(): Record<string, unknown> {
  const db = getDb();
  const rows = db.select().from(settings).all();
  const values: Record<string, unknown> = {};
  for (const row of rows) {
    try {
      values[row.key] = JSON.parse(row.value);
    } catch {
      values[row.key] = row.value;
    }
  }
  return values;
}

export function getSettings(): Settings {
  const values = readAll();
  const models = { ...DEFAULT_MODELS, ...((values.models as Partial<Record<ModelTask, string>>) ?? {}) };
  return {
    models,
    apiKey: typeof values.apiKey === "string" ? values.apiKey : DEFAULT_SETTINGS.apiKey,
    baseUrl: typeof values.baseUrl === "string" ? values.baseUrl : DEFAULT_SETTINGS.baseUrl,
    appName:
      typeof values.appName === "string" && values.appName.trim()
        ? values.appName
        : DEFAULT_SETTINGS.appName,
    autoAccept: Boolean(values.autoAccept ?? DEFAULT_SETTINGS.autoAccept),
    autoAcceptThreshold:
      typeof values.autoAcceptThreshold === "number"
        ? values.autoAcceptThreshold
        : DEFAULT_SETTINGS.autoAcceptThreshold,
    reviewBatchSize:
      typeof values.reviewBatchSize === "number"
        ? values.reviewBatchSize
        : DEFAULT_SETTINGS.reviewBatchSize,
    monthlySpendCapUsd:
      typeof values.monthlySpendCapUsd === "number" && values.monthlySpendCapUsd >= 0
        ? values.monthlySpendCapUsd
        : DEFAULT_SETTINGS.monthlySpendCapUsd,
    redactBeforeSending: Boolean(values.redactBeforeSending ?? DEFAULT_SETTINGS.redactBeforeSending),
    locale: isLocale(values.locale) ? values.locale : DEFAULT_SETTINGS.locale,
    theme: isTheme(values.theme) ? values.theme : DEFAULT_SETTINGS.theme,
    veilkeepEnabled: Boolean(values.veilkeepEnabled ?? DEFAULT_SETTINGS.veilkeepEnabled),
    veilkeepCommand:
      typeof values.veilkeepCommand === "string" && values.veilkeepCommand.trim()
        ? values.veilkeepCommand.trim()
        : DEFAULT_SETTINGS.veilkeepCommand,
    veilkeepArgs:
      typeof values.veilkeepArgs === "string" ? values.veilkeepArgs : DEFAULT_SETTINGS.veilkeepArgs,
    veilkeepTopics: readTopics(values.veilkeepTopics),
  };
}

function readTopics(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_SETTINGS.veilkeepTopics];
  const topics = value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter((entry) => VEILKEEP_TOPIC_PATTERN.test(entry));
  return [...new Set(topics)];
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const db = getDb();
  const now = new Date().toISOString();
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const existing = db.select().from(settings).where(eq(settings.key, key)).get();
    if (existing) {
      db.update(settings).set({ value: JSON.stringify(value), updatedAt: now }).where(eq(settings.key, key)).run();
    } else {
      db.insert(settings).values({ key, value: JSON.stringify(value), updatedAt: now }).run();
    }
  }
  return getSettings();
}

/**
 * The endpoint every AI task calls: the base URL saved in Settings, then
 * LLM_BASE_URL from the environment, then OpenRouter. An invalid value is
 * ignored rather than used, so a typo can never send data somewhere odd.
 */
export function resolveBaseUrl(settings: Settings = getSettings()): string {
  return safeBaseUrl(settings.baseUrl) ?? safeBaseUrl(process.env.LLM_BASE_URL) ?? OPENROUTER_BASE_URL;
}

/**
 * Settings win; the environment is the fallback so keys stay out of the DB.
 * OPENROUTER_API_KEY is only ever sent to OpenRouter; a custom endpoint reads
 * LLM_API_KEY instead, so an OpenRouter key never reaches another server.
 */
export function resolveApiKey(settings: Settings = getSettings()): string {
  if (settings.apiKey) return settings.apiKey;
  const envKey = isOpenRouter(resolveBaseUrl(settings)) ? process.env.OPENROUTER_API_KEY : process.env.LLM_API_KEY;
  return envKey || "";
}

/**
 * Whether AI tasks can run. OpenRouter needs a key; a custom (often local)
 * endpoint may not, so it counts as ready without one.
 */
export function aiReady(settings: Settings = getSettings()): boolean {
  return Boolean(resolveApiKey(settings)) || !isOpenRouter(resolveBaseUrl(settings));
}

export function modelFor(task: ModelTask): string {
  return getSettings().models[task] ?? DEFAULT_MODELS[task];
}
