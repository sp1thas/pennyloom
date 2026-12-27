"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { Badge, Button, Card, CardBody, CardHeader, Field, Input } from "@/components/ui/primitives";
import { ApiError, patchJson } from "@/lib/client";
import { useFormat, useT } from "@/lib/i18n/client";

export type VeilkeepStatusView = {
  enabled: boolean;
  lastError: string | null;
  lastSuccessAt: string | null;
};

/** Settings → Veilkeep: optional, off-by-default MCP stdio integration (#99). */
export function VeilkeepCard({
  initial,
  status,
}: {
  initial: { veilkeepEnabled: boolean; veilkeepCommand: string; veilkeepArgs: string; veilkeepTopics: string[] };
  status: VeilkeepStatusView;
}) {
  const router = useRouter();
  const t = useT("settings");
  const fmt = useFormat();
  const [enabled, setEnabled] = useState(initial.veilkeepEnabled);
  const [command, setCommand] = useState(initial.veilkeepCommand);
  const [args, setArgs] = useState(initial.veilkeepArgs);
  const [topics, setTopics] = useState(initial.veilkeepTopics.join(", "));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const list = topics
        .split(/[,\s]+/)
        .map((topic) => topic.trim())
        .filter(Boolean);
      await patchJson("/api/settings", {
        veilkeepEnabled: enabled,
        veilkeepCommand: command.trim(),
        veilkeepArgs: args.trim(),
        veilkeepTopics: [...new Set(list)],
      });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t("veilkeepCouldNotSave"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={t("veilkeepTitle")}
        description={t("veilkeepDescription")}
        actions={<Badge tone={enabled ? "accent" : "neutral"}>{enabled ? t("veilkeepOn") : t("veilkeepOff")}</Badge>}
      />
      <CardBody className="space-y-4">
        {error ? <p className="text-[12px] text-danger">{error}</p> : null}
        {saved ? <p className="text-[12px] text-accent">{t("veilkeepSaved")}</p> : null}

        <label className="flex items-start gap-3 rounded-lg border border-line bg-panel2/30 p-3">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-accent"
          />
          <span>
            <span className="block text-[12.5px] text-ink">{t("veilkeepEnable")}</span>
            <span className="block text-[11px] leading-relaxed text-faint">{t("veilkeepEnableHint")}</span>
          </span>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("veilkeepCommand")} hint={t("veilkeepCommandHint")}>
            <Input
              value={command}
              onChange={(event) => setCommand(event.target.value)}
              className="font-mono text-[12px]"
              spellCheck={false}
            />
          </Field>
          <Field label={t("veilkeepArgs")} hint={t("veilkeepArgsHint")}>
            <Input
              value={args}
              onChange={(event) => setArgs(event.target.value)}
              className="font-mono text-[12px]"
              spellCheck={false}
            />
          </Field>
        </div>

        <Field label={t("veilkeepTopics")} hint={t("veilkeepTopicsHint")}>
          <Input
            value={topics}
            onChange={(event) => setTopics(event.target.value)}
            className="font-mono text-[12px]"
            spellCheck={false}
          />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => void save()} disabled={busy}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            {t("veilkeepSave")}
          </Button>
          {status.lastSuccessAt ? (
            <span className="text-[11px] text-faint">
              {t("veilkeepLastRead", { when: fmt.dateTime(status.lastSuccessAt) })}
            </span>
          ) : null}
        </div>

        {status.enabled ? (
          <div className="rounded-lg border border-line bg-panel2/30 px-3 py-2 text-[12px]">
            <div className="text-[10px] uppercase tracking-wider text-faint">{t("veilkeepStatusTitle")}</div>
            {status.lastError ? (
              <p className="mt-1 break-words text-danger">{t("veilkeepLastError", { error: status.lastError })}</p>
            ) : (
              <p className="mt-1 text-muted">
                {status.lastSuccessAt ? t("veilkeepNoError") : t("veilkeepNeverRead")}
              </p>
            )}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
