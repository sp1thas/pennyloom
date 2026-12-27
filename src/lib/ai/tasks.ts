import { z } from "zod";
import { chatJson, type ChatJsonArgs } from "./client";
import { parserSpecSchema, type ParserSpec } from "@/lib/parser/spec";
import { ruleMatcherSchema, type RuleMatcher } from "@/lib/rules/engine";
import { veilkeepPromptFields, type VeilkeepFact } from "@/lib/veilkeep/facts";

const PARSER_SYSTEM = `You are a parser author for a personal finance tool.
You are given one CSV bank statement: its header, a few sample rows, the account it belongs to, and any notes the owner wrote.
Your job has two halves:
1. "prompt": a precise prose description of how to read this file, written so a human can audit and edit it. Mention the delimiter, where the header is, which column means what, the date format, the decimal convention, sign convention, rows to skip, and any status filter.
2. "spec": the machine-executable form of that prose.

Spec rules:
- Column values MUST be the exact header strings from the file, character for character.
- Use "amount" when one signed column holds the amount. Use "debit" and "credit" when the file has two separate columns.
- dateFormat must be one of the enum values in the schema. If the file prints 02/09/2025 it is DD/MM/YYYY; 02.09.25 (two-digit year) is DD.MM.YY.
- decimalFormat is "comma" for 1.234,56 and "dot" for 1,234.56. thousandsSeparator then names the other separator.
- signConvention "invert" only when outflows are printed as positive numbers.
- statusFilter keeps only the listed status values (for example COMPLETED). Leave it null when there is no status column.
- feeHandling "subtract" only when a separate fee column must be deducted from the amount.
- descriptionTemplate may combine columns as {Header Name}; leave it null when one description column is enough.
- Never invent columns. If a field does not exist, use null.
- The parser must produce exactly one row per real transaction. Do not include totals, footers, or blank rows.

Confidence matters more than creativity: this spec is applied to every future statement of the same account.`;

export const parserDraftSchema = z.object({
  prompt: z.string().min(20),
  spec: parserSpecSchema,
  warnings: z.array(z.string()).default([]),
});

export type ParserDraft = z.infer<typeof parserDraftSchema>;

export type ParserDraftInput = {
  account: { org: string; person: string; type: string; currency: string };
  header: string[];
  rows: string[][];
  delimiter: string;
  userNotes: string;
  heuristic: ParserSpec;
  model?: string;
};

/** The exact request generateParserDraft sends; also used for estimates. */
export function parserDraftRequest(input: ParserDraftInput): ChatJsonArgs<ParserDraft> {
  const compactRows = input.rows.slice(0, 25).map((row) => row.map((cell) => cell.slice(0, 120)));
  return {
    task: "parser",
    model: input.model,
    system: PARSER_SYSTEM,
    user: JSON.stringify(
      {
        account: input.account,
        ownerNotes: input.userNotes || "(none)",
        delimiter: input.delimiter,
        header: input.header,
        sampleRows: compactRows,
        heuristicFirstPass: input.heuristic,
      },
      null,
      2,
    ),
    schema: parserDraftSchema as z.ZodType<ParserDraft>,
    temperature: 0.05,
    maxTokens: 2500,
  };
}

export async function generateParserDraft(input: ParserDraftInput): Promise<{ draft: ParserDraft; model: string }> {
  const result = await chatJson(parserDraftRequest(input));

  const warnings = [...result.data.warnings];
  const headerLower = input.header.map((cell) => cell.trim().toLowerCase());
  const columns = result.data.spec.columns;
  for (const [field, value] of Object.entries(columns)) {
    if (value && !headerLower.includes(String(value).trim().toLowerCase())) {
      warnings.push(`Spec points "${field}" at "${value}", which is not in the header.`);
    }
  }

  return { draft: { ...result.data, warnings }, model: result.model };
}

const CATEGORIZE_SYSTEM = `You categorise household bank transactions.
Choose exactly one category path from the allowed list for every transaction, using its exact string.
Rules:
- Prefer the most specific path that is still clearly supported by the description.
- Supermarkets, bakeries and grocery shops are Food. Cafes, restaurants and delivery are Restaurants.
- Salary and refunds are Income. Cash withdrawals, loan principal and donations are under Expenses:Excluded.
- Interest credited and the tax withheld on it, direct taxes, and transfers to people or between accounts are under
  Expenses:Non-Consumption. Moving money between your own accounts is Equity.
- Authored rules show how this household categorises; follow them when they apply.
- If the description is genuinely opaque, pick the closest plausible category and lower the confidence.
- confidence is 0 to 1. reason is one short sentence. vendor is a short merchant token when one is obvious.
- Never invent a category path.`;

export const suggestionSchema = z.object({
  suggestions: z.array(
    z.object({
      index: z.number().int().min(0),
      categoryPath: z.string(),
      confidence: z.number().min(0).max(1),
      reason: z.string(),
      vendor: z.string().nullish(),
    }),
  ),
});

export type CategorizeInput = {
  transactions: {
    index: number;
    date: string;
    amount: number;
    currency: string;
    description: string;
    counterparty: string;
  }[];
  categoryPaths: string[];
  knownRules: { prompt: string; categoryPath: string }[];
  guidance?: string;
  /** Allow-listed Veilkeep topics, read over MCP; omitted from the prompt when empty. */
  veilkeepFacts?: VeilkeepFact[];
  model?: string;
};

export type NormalizedSuggestion = {
  index: number;
  categoryPath: string;
  confidence: number;
  reason: string;
  vendor: string | null;
  valid: boolean;
};

/** The exact request categorizeBatch sends; also used for estimates. */
export function categorizeRequest(input: CategorizeInput): ChatJsonArgs<z.infer<typeof suggestionSchema>> {
  return {
    task: "categorize",
    model: input.model,
    system: CATEGORIZE_SYSTEM,
    user: JSON.stringify(
      {
        allowedCategoryPaths: input.categoryPaths,
        authoredRules: input.knownRules.slice(0, 25),
        extraGuidance: input.guidance || "(none)",
        ...veilkeepPromptFields(input.veilkeepFacts),
        transactions: input.transactions,
      },
      null,
      2,
    ),
    schema: suggestionSchema,
    temperature: 0.1,
    maxTokens: 3000,
  };
}

export async function categorizeBatch(input: CategorizeInput): Promise<{
  suggestions: NormalizedSuggestion[];
  model: string;
}> {
  const byLower = new Map(input.categoryPaths.map((path) => [path.toLowerCase(), path]));
  const result = await chatJson(categorizeRequest(input));

  const suggestions = result.data.suggestions.map((suggestion) => {
    const canonical = byLower.get(suggestion.categoryPath.trim().toLowerCase());
    return {
      index: suggestion.index,
      categoryPath: canonical ?? suggestion.categoryPath,
      confidence: suggestion.confidence,
      reason: suggestion.reason,
      vendor: suggestion.vendor ?? null,
      valid: Boolean(canonical),
    };
  });

  return { suggestions, model: result.model };
}

const RULE_SYSTEM = `You turn a household finance rule written in plain language into a matcher.
The matcher is evaluated against transaction fields: description, counterparty, vendor, account, amount (in currency units,
absolute value), and direction (income or expense).
Rules:
- Match on the bank's printed text, not on an invented translation. Keep the literal token that actually appears.
- Prefer one "contains" condition on description or vendor over a regex. Use regex only when the token is genuinely irregular.
- "all" conditions must all hold; "any" conditions are alternatives. Use one of them, not both, unless the rule needs it.
- The matcher must be narrow enough to be safe: if the prompt names a vendor, match that vendor, not the whole category.
- categoryPath must be one of the allowed paths, exactly.
- promptText is the rule restated as one clear sentence that a person could audit.`;

export const ruleDraftSchema = z.object({
  promptText: z.string().min(5),
  matcher: ruleMatcherSchema,
  categoryPath: z.string(),
  explanation: z.string().default(""),
  warnings: z.array(z.string()).default([]),
});

export type RuleDraft = z.infer<typeof ruleDraftSchema>;

export type CompileRuleInput = {
  instruction: string;
  categoryPaths: string[];
  accounts: { id: string; label: string }[];
  veilkeepFacts?: VeilkeepFact[];
  model?: string;
};

/** The exact request compileRulePrompt sends; also used for estimates. */
export function compileRuleRequest(input: CompileRuleInput): ChatJsonArgs<RuleDraft> {
  return {
    task: "rule",
    model: input.model,
    system: RULE_SYSTEM,
    user: JSON.stringify(
      {
        ruleInPlainLanguage: input.instruction,
        allowedCategoryPaths: input.categoryPaths,
        accounts: input.accounts,
        ...veilkeepPromptFields(input.veilkeepFacts),
      },
      null,
      2,
    ),
    schema: ruleDraftSchema as z.ZodType<RuleDraft>,
    temperature: 0.05,
    maxTokens: 1200,
  };
}

export async function compileRulePrompt(input: CompileRuleInput): Promise<{ draft: RuleDraft; model: string }> {
  const result = await chatJson(compileRuleRequest(input));
  return { draft: result.data, model: result.model };
}

export const ruleProposalSchema = z.object({
  promptText: z.string().min(5),
  matcher: ruleMatcherSchema,
  rationale: z.string().default(""),
});

export type ProposeRuleInput = {
  categoryPath: string;
  examples: { description: string; counterparty: string; vendor: string | null; amount: number }[];
  existingRules: { prompt: string; categoryPath: string }[];
  veilkeepFacts?: VeilkeepFact[];
  model?: string;
};

type RuleProposalDraft = z.infer<typeof ruleProposalSchema>;

/** The exact request proposeRuleFromExamples sends; also used for estimates. */
export function proposeRuleRequest(input: ProposeRuleInput): ChatJsonArgs<RuleProposalDraft> {
  return {
    task: "rule",
    model: input.model,
    system: `${RULE_SYSTEM}
You are now widening a categorisation the owner just approved. Produce the narrowest rule that still covers every
example, without catching unrelated merchants. If the examples disagree with each other, cover the shared token.`,
    user: JSON.stringify(
      {
        targetCategory: input.categoryPath,
        examplesApprovedByOwner: input.examples,
        existingRulesToAvoidDuplicating: input.existingRules.slice(0, 20),
        ...veilkeepPromptFields(input.veilkeepFacts),
      },
      null,
      2,
    ),
    schema: ruleProposalSchema as z.ZodType<RuleProposalDraft>,
    temperature: 0.05,
    maxTokens: 1200,
  };
}

export async function proposeRuleFromExamples(input: ProposeRuleInput): Promise<{ proposal: RuleProposalDraft; model: string }> {
  const result = await chatJson(proposeRuleRequest(input));
  return { proposal: result.data, model: result.model };
}

export type { ParserSpec, RuleMatcher };

const IMPROVE_SYSTEM = `You rewrite one household finance rule so it is unambiguous, auditable, and faithful to its intent.
The household owns this ledger; its conventions are:
- Match the text the bank actually printed, in Greek or English. Never translate the merchant into another language.
- Name the target category by its leaf, in words a person can check.
- Keep the rule narrow: one merchant, or one clearly stated pattern. Do not silently widen it to a whole category.
- Keep the intent. Do not add conditions the draft did not imply, and do not remove any.
- Cash, transfers between the household's own accounts, loan principal, donations and taxes are not consumption.
  Loan interest is a cost. Internal transfers live under Equity.
- A good rule reads as one sentence and would survive a stranger auditing it six months later.

Return the improved sentence plus up to four short notes naming what you clarified. Never explain anything in the
prompt itself.`;

export const improvedRuleSchema = z.object({
  prompt: z.string().min(5),
  notes: z.array(z.string()).max(6).default([]),
});

export type ImproveRuleInput = {
  prompt: string;
  categoryPath?: string;
  categories: string[];
  accounts: { id: string; label: string }[];
  existingRules: { prompt: string; categoryPath: string }[];
  veilkeepFacts?: VeilkeepFact[];
  model?: string;
};

type ImprovedRule = z.infer<typeof improvedRuleSchema>;

/** The exact request improveRulePrompt sends; also used for estimates. */
export function improveRuleRequest(input: ImproveRuleInput): ChatJsonArgs<ImprovedRule> {
  return {
    task: "rule",
    model: input.model,
    system: IMPROVE_SYSTEM,
    user: JSON.stringify(
      {
        draftRule: input.prompt,
        targetCategory: input.categoryPath ?? "(the model chooses)",
        allowedCategoryPaths: input.categories.slice(0, 120),
        accounts: input.accounts,
        existingRules: input.existingRules.slice(0, 20),
        ...veilkeepPromptFields(input.veilkeepFacts),
      },
      null,
      2,
    ),
    schema: improvedRuleSchema as z.ZodType<ImprovedRule>,
    temperature: 0.2,
    maxTokens: 700,
  };
}

export async function improveRulePrompt(input: ImproveRuleInput): Promise<{ prompt: string; notes: string[]; model: string }> {
  const result = await chatJson(improveRuleRequest(input));
  return { prompt: result.data.prompt, notes: result.data.notes, model: result.model };
}
