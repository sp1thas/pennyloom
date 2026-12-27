import { inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { transactions } from "@/db/schema";
import { proposeRuleFromExamples, proposeRuleRequest, type ProposeRuleInput } from "@/lib/ai/tasks";
import { preflight } from "@/lib/ai/preflight";
import { testMatcher } from "@/lib/rules/engine";
import { localRuleProposal, type RuleProposal } from "@/lib/rules/propose";
import { ruleTargets } from "@/lib/server/rules";
import { bad, fail, json, readJson } from "@/lib/server/http";
import { getVeilkeepFacts } from "@/lib/veilkeep/client";

const bodySchema = z.object({
  transactionId: z.string().optional(),
  ids: z.array(z.string()).max(200).optional(),
  categoryPath: z.string().min(3),
  mode: z.enum(["local", "ai"]).default("local"),
  model: z.string().optional(),
  /** With mode "ai": answer with the estimate for the model call, and change nothing. */
  dryRun: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await readJson(request));
    const db = getDb();

    const ids = body.ids && body.ids.length > 0 ? body.ids : body.transactionId ? [body.transactionId] : [];
    if (ids.length === 0) return bad("Provide a transaction or a cluster of ids");

    const rows = db.select().from(transactions).where(inArray(transactions.id, ids)).all();
    if (rows.length === 0) return bad("No transactions found", 404);

    let proposal: RuleProposal;
    let warning: string | null = null;

    if (body.mode === "ai") {
      const input: ProposeRuleInput = {
        categoryPath: body.categoryPath,
        examples: rows.slice(0, 12).map((row) => ({
          description: row.description,
          counterparty: row.counterparty ?? "",
          vendor: row.vendor,
          amount: Math.abs(row.amountCents) / 100,
        })),
        existingRules: [],
        veilkeepFacts: (await getVeilkeepFacts()).topics,
        model: body.model,
      };
      if (body.dryRun) return json({ dryRun: true, preflight: await preflight([proposeRuleRequest(input)]) });
      try {
        const result = await proposeRuleFromExamples(input);
        proposal = {
          promptText: result.proposal.promptText,
          matcher: result.proposal.matcher,
          rationale: result.proposal.rationale,
          source: "ai",
        };
      } catch (error) {
        warning = error instanceof Error ? error.message : "AI proposal failed";
        proposal = localRuleProposal({
          description: rows[0].description,
          counterparty: rows[0].counterparty,
          vendor: rows[0].vendor,
          categoryPath: body.categoryPath,
          categoryLabel: body.categoryPath.split(":").slice(1).join(" › "),
        });
      }
    } else {
      proposal = localRuleProposal({
        description: rows[0].description,
        counterparty: rows[0].counterparty,
        vendor: rows[0].vendor,
        categoryPath: body.categoryPath,
        categoryLabel: body.categoryPath.split(":").slice(1).join(" › "),
      });
    }

    const test = testMatcher(proposal.matcher, ruleTargets(1500), body.categoryPath);
    return json({ proposal, test, warning, examples: rows.length });
  } catch (error) {
    return fail(error);
  }
}
