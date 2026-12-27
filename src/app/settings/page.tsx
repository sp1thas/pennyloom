import { cookies } from "next/headers";
import { count, eq, sum } from "drizzle-orm";
import { getDb } from "@/db";
import { llmCalls, transactions } from "@/db/schema";
import { BackupsCard } from "./backups-card";
import { SettingsForm } from "./form";
import { Card, CardBody, CardHeader, PageHeader, Stat } from "@/components/ui/primitives";
import { listModels } from "@/lib/ai/client";
import { getSettings, resolveBaseUrl } from "@/lib/settings";
import { isOpenRouter } from "@/lib/ai/endpoint";
import { backupOverview } from "@/lib/server/backups";
import { usageSummary } from "@/lib/server/usage";
import { UsageCard } from "./usage-card";
import { databasePath, dataHome } from "@/db";
import { getT } from "@/lib/i18n/server";
import { AppearanceCard } from "./appearance-card";
import { SecurityCard } from "./security-card";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { listSessions } from "@/lib/auth/sessions";
import { VeilkeepCard } from "./veilkeep-card";
import { getVeilkeepFacts, getVeilkeepStatus } from "@/lib/veilkeep/client";

export async function generateMetadata() {
  const t = await getT("settings");
  return { title: t("metaTitle") };
}

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const settings = getSettings();
  const t = await getT("settings");
  const baseUrl = resolveBaseUrl(settings);
  const openRouter = isOpenRouter(baseUrl);
  let models: { id: string; name: string; promptPrice: number | null; completionPrice: number | null }[] = [];
  let modelsError: string | null = null;
  try {
    models = await listModels().then((rows) =>
      rows.map((row) => ({
        id: row.id,
        name: row.name,
        promptPrice: row.promptPrice,
        completionPrice: row.completionPrice,
      })),
    );
  } catch (error) {
    modelsError = error instanceof Error ? error.message : t("modelsError");
  }

  const db = getDb();
  const usage = db
    .select({ calls: count(), cost: sum(llmCalls.costUsd) })
    .from(llmCalls)
    .get();

  const approved = db
    .select({ value: count() })
    .from(transactions)
    .where(eq(transactions.status, "approved"))
    .get()?.value;

  const backups = backupOverview();
  const spend = usageSummary();
  const sessions = listSessions((await cookies()).get(SESSION_COOKIE)?.value);
  if (settings.veilkeepEnabled) await getVeilkeepFacts(settings);
  const veilkeepStatus = getVeilkeepStatus(settings);

  return (
    <>
      <PageHeader
        eyebrow={t("eyebrow")}
        title={t("title")}
        description={t("description")}
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat
          label={t("statModelCalls")}
          value={Number(usage?.calls ?? 0)}
          hint={usage?.cost ? t("statSpent", { amount: `$${Number(usage.cost).toFixed(4)}` }) : t("statNoCost")}
        />
        <Stat label={t("statApproved")} value={Number(approved ?? 0)} hint={t("statApprovedHint")} />
        <Stat label={t("statDatabase")} value="SQLite" hint={dataHome()} />
      </div>

      <div className="space-y-6">
        <AppearanceCard locale={settings.locale} theme={settings.theme} />

        <SettingsForm
          initial={{
            models: settings.models,
            apiKey: settings.apiKey ? "configured" : "",
            baseUrl: settings.baseUrl,
            appName: settings.appName,
            autoAccept: settings.autoAccept,
            autoAcceptThreshold: settings.autoAcceptThreshold,
            reviewBatchSize: settings.reviewBatchSize,
            redactBeforeSending: settings.redactBeforeSending,
          }}
          models={models}
          envKey={Boolean(openRouter ? process.env.OPENROUTER_API_KEY : process.env.LLM_API_KEY)}
          effectiveBaseUrl={baseUrl}
          openRouter={openRouter}
          modelsError={modelsError}
        />

        <VeilkeepCard
          initial={{
            veilkeepEnabled: settings.veilkeepEnabled,
            veilkeepCommand: settings.veilkeepCommand,
            veilkeepArgs: settings.veilkeepArgs,
            veilkeepTopics: settings.veilkeepTopics,
          }}
          status={{
            enabled: veilkeepStatus.enabled,
            lastError: veilkeepStatus.lastError,
            lastSuccessAt: veilkeepStatus.lastSuccessAt,
          }}
        />

        <UsageCard
          allTime={spend.allTime}
          thisMonth={spend.thisMonth}
          monthToDateUsd={spend.monthToDateUsd}
          capUsd={spend.capUsd}
        />

        <Card>
          <CardHeader title={t("dataTitle")} description={t("dataDescription")} />
          <CardBody>
            <dl className="grid gap-3 text-[12px] sm:grid-cols-2">
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-faint">{t("dataDirectory")}</dt>
                <dd className="mt-0.5 font-mono text-[12px] text-ink">{dataHome()}</dd>
              </div>
              <div>
                <dt className="text-[10px] uppercase tracking-wider text-faint">{t("statDatabase")}</dt>
                <dd className="mt-0.5 font-mono text-[12px] text-ink">{databasePath()}</dd>
              </div>
            </dl>
            <p className="mt-3 text-[11px] leading-relaxed text-faint">
              {t.rich("dataNote", { env: <code className="text-muted">TXN_HOME</code> })}
            </p>
          </CardBody>
        </Card>

        <SecurityCard sessions={sessions} />

        <BackupsCard snapshots={backups.snapshots} intervalHours={backups.intervalHours} keep={backups.keep} />

        <Card>
          <CardHeader title={t("safetyTitle")} />
          <CardBody>
            <ul className="space-y-2 text-[12px] leading-relaxed text-muted">
              <li>• {t("safety1")}</li>
              <li>• {t("safety2")}</li>
              <li>• {t("safety3")}</li>
              <li>• {t("safety4")}</li>
              <li>
                •{" "}
                {t.rich("safety5", {
                  openRouterEnv: <code className="text-muted">OPENROUTER_API_KEY</code>,
                  llmEnv: <code className="text-muted">LLM_API_KEY</code>,
                })}
              </li>
              <li>
                • {t.rich("safety6", { baseUrlEnv: <code className="text-muted">LLM_BASE_URL</code> })}
              </li>
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
