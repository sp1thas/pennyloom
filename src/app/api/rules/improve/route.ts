import { z } from "zod";
import { improveRulePrompt, improveRuleRequest, type ImproveRuleInput } from "@/lib/ai/tasks";
import { preflight } from "@/lib/ai/preflight";
import { accountLabel, loadAccounts, terminalCategories } from "@/lib/server/categories";
import { loadRules } from "@/lib/server/rules";
import { fail, json, readJson } from "@/lib/server/http";
import { getVeilkeepFacts } from "@/lib/veilkeep/client";

const bodySchema = z.object({
  prompt: z.string().min(3).max(2000),
  categoryPath: z.string().optional(),
  dryRun: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await readJson(request));
    const input: ImproveRuleInput = {
      prompt: body.prompt,
      categoryPath: body.categoryPath,
      categories: terminalCategories().map((category) => category.path),
      accounts: loadAccounts().map((account) => ({ id: account.id, label: accountLabel(account) })),
      existingRules: loadRules()
        .filter((rule) => rule.status !== "disabled")
        .slice(0, 20)
        .map((rule) => ({ prompt: rule.promptText, categoryPath: rule.categoryPath })),
      veilkeepFacts: (await getVeilkeepFacts()).topics,
    };
    if (body.dryRun) return json({ dryRun: true, preflight: await preflight([improveRuleRequest(input)]) });
    return json(await improveRulePrompt(input));
  } catch (error) {
    return fail(error);
  }
}
