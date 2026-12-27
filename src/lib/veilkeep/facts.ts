/**
 * Shapes shared by the Veilkeep integration and the AI tasks. Facts stay in memory on the server,
 * with placeholders such as {{PARTNER}} verbatim; nothing here is written to SQLite or exports.
 */

export type VeilkeepFact = { topic: string; text: string };

export type VeilkeepFacts = {
  enabled: boolean;
  topics: VeilkeepFact[];
  /** Last connection or tool error, shown in Settings; null when everything worked. */
  error: string | null;
  fetchedAt: string | null;
};

export type VeilkeepCallRecord = {
  at: string;
  tool: "read_persona" | "search";
  topic: string;
  ok: boolean;
  /** Error text only, never the fact text. */
  error: string | null;
};

export type VeilkeepStatus = {
  enabled: boolean;
  lastError: string | null;
  lastSuccessAt: string | null;
  calls: VeilkeepCallRecord[];
};

export const VEILKEEP_FACTS_HEADING = "Household facts (from Veilkeep)";

/** Formats allow-listed facts as the prompt block; null when there are none. */
export function formatVeilkeepFactsBlock(facts: readonly VeilkeepFact[] | null | undefined): string | null {
  const entries = (facts ?? []).filter((fact) => fact.topic.trim() && fact.text.trim());
  if (entries.length === 0) return null;
  return `${VEILKEEP_FACTS_HEADING}:\n${entries.map((fact) => `[${fact.topic}]\n${fact.text}`).join("\n\n")}`;
}

/** Key used for the request payload; omitted entirely when there are no facts. */
export function veilkeepPromptFields(facts: readonly VeilkeepFact[] | null | undefined): {
  householdFactsFromVeilkeep?: string;
} {
  const block = formatVeilkeepFactsBlock(facts);
  return block ? { householdFactsFromVeilkeep: block } : {};
}
