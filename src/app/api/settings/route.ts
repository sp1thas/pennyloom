import { z } from "zod";
import { aiReady, getSettings, resolveBaseUrl, saveSettings } from "@/lib/settings";
import { DEFAULT_MODELS, MODEL_TASKS, VEILKEEP_TOPIC_PATTERN, type Settings } from "@/lib/config";
import { EndpointError, isOpenRouter, normalizeBaseUrl, sameOrigin } from "@/lib/ai/endpoint";
import { fail, json, readJson } from "@/lib/server/http";
import { LOCALES, LOCALE_COOKIE, PREFERENCE_COOKIE_MAX_AGE, THEMES, THEME_COOKIE } from "@/lib/i18n/config";
import { disconnectVeilkeep } from "@/lib/veilkeep/client";

const bodySchema = z.object({
  apiKey: z.string().max(300).optional(),
  /** Empty string resets to the default endpoint. */
  baseUrl: z
    .string()
    .max(300)
    .transform((value, ctx) => {
      if (!value.trim()) return "";
      try {
        return normalizeBaseUrl(value);
      } catch (error) {
        ctx.addIssue({ code: "custom", message: error instanceof EndpointError ? error.message : "Invalid base URL" });
        return z.NEVER;
      }
    })
    .optional(),
  appName: z.string().trim().min(1).max(60).optional(),
  autoAccept: z.boolean().optional(),
  autoAcceptThreshold: z.number().min(0).max(1).optional(),
  reviewBatchSize: z.number().int().min(5).max(300).optional(),
  /** USD per UTC calendar month; null removes the cap. */
  monthlySpendCapUsd: z.number().min(0).max(100_000).nullable().optional(),
  redactBeforeSending: z.boolean().optional(),
  locale: z.enum(LOCALES).optional(),
  theme: z.enum(THEMES).optional(),
  models: z
    .object({
      parser: z.string().min(1),
      categorize: z.string().min(1),
      rule: z.string().min(1),
    })
    .partial()
    .optional(),
  veilkeepEnabled: z.boolean().optional(),
  veilkeepCommand: z.string().trim().min(1).max(500).optional(),
  veilkeepArgs: z.string().max(500).optional(),
  veilkeepTopics: z
    .array(z.string().trim().min(1).max(60).regex(VEILKEEP_TOPIC_PATTERN, "Invalid topic name"))
    .max(20)
    .transform((topics) => [...new Set(topics)])
    .optional(),
});

function publicView(settings: Settings) {
  const baseUrl = resolveBaseUrl(settings);
  return {
    settings: { ...settings, apiKey: settings.apiKey ? "configured" : "" },
    endpoint: { baseUrl, openRouter: isOpenRouter(baseUrl), ready: aiReady(settings) },
  };
}

export async function GET() {
  try {
    return json({
      ...publicView(getSettings()),
      defaults: DEFAULT_MODELS,
      tasks: MODEL_TASKS,
      envKeyPresent: Boolean(process.env.OPENROUTER_API_KEY),
    });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const body = bodySchema.parse(await readJson(request));
    const current = getSettings();
    // A key issued for one provider must never be replayed to another: moving the
    // endpoint to a different origin forgets the stored key unless a new one comes with it.
    const movesOrigin =
      body.baseUrl !== undefined &&
      !sameOrigin(resolveBaseUrl(current), resolveBaseUrl({ ...current, baseUrl: body.baseUrl }));
    const apiKey = body.apiKey !== undefined ? body.apiKey.trim() : movesOrigin ? "" : undefined;
    const next = saveSettings({
      ...(apiKey !== undefined ? { apiKey } : {}),
      ...(body.baseUrl !== undefined ? { baseUrl: body.baseUrl } : {}),
      ...(body.appName !== undefined ? { appName: body.appName.trim() } : {}),
      ...(body.autoAccept !== undefined ? { autoAccept: body.autoAccept } : {}),
      ...(body.autoAcceptThreshold !== undefined
        ? { autoAcceptThreshold: body.autoAcceptThreshold }
        : {}),
      ...(body.reviewBatchSize !== undefined ? { reviewBatchSize: body.reviewBatchSize } : {}),
      ...(body.monthlySpendCapUsd !== undefined ? { monthlySpendCapUsd: body.monthlySpendCapUsd } : {}),
      ...(body.redactBeforeSending !== undefined ? { redactBeforeSending: body.redactBeforeSending } : {}),
      ...(body.locale !== undefined ? { locale: body.locale } : {}),
      ...(body.theme !== undefined ? { theme: body.theme } : {}),
      ...(body.models ?{ models: { ...current.models, ...body.models } } : {}),
      ...(body.veilkeepEnabled !== undefined ? { veilkeepEnabled: body.veilkeepEnabled } : {}),
      ...(body.veilkeepCommand !== undefined ? { veilkeepCommand: body.veilkeepCommand } : {}),
      ...(body.veilkeepArgs !== undefined ? { veilkeepArgs: body.veilkeepArgs } : {}),
      ...(body.veilkeepTopics !== undefined ? { veilkeepTopics: body.veilkeepTopics } : {}),
    });
    const touchesVeilkeep =
      body.veilkeepEnabled !== undefined ||
      body.veilkeepCommand !== undefined ||
      body.veilkeepArgs !== undefined ||
      body.veilkeepTopics !== undefined;
    if (touchesVeilkeep) await disconnectVeilkeep();
    const response = json({
      ...publicView(next),
      keyCleared: movesOrigin && body.apiKey === undefined && Boolean(current.apiKey),
    });
    // Mirrored in cookies so the next server render already uses them (no flash of the old language or theme).
    // Not httpOnly: they are not secrets, and the signed-out language links write the same cookie.
    const cookie = { path: "/", sameSite: "lax" as const, maxAge: PREFERENCE_COOKIE_MAX_AGE };
    if (body.locale !== undefined) response.cookies.set(LOCALE_COOKIE, body.locale, cookie);
    if (body.theme !== undefined) response.cookies.set(THEME_COOKIE, body.theme, cookie);
    return response;
  } catch (error) {
    return fail(error);
  }
}
