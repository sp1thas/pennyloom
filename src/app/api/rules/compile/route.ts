import { z } from "zod";
import { compileRulePrompt, compileRuleRequest, type CompileRuleInput } from "@/lib/ai/tasks";
import { preflight } from "@/lib/ai/preflight";
import { testMatcher, describeMatcher } from "@/lib/rules/engine";
import { accountLabel, loadAccounts, terminalCategories } from "@/lib/server/categories";
import { ruleTargets } from "@/lib/server/rules";
import { bad, fail, json, readJson } from "@/lib/server/http";
import { getVeilkeepFacts } from "@/lib/veilkeep/client";

const bodySchema = z.object({
  instruction: z.string().min(5).max(2000),
  categoryPath: z.string().optional(),
  model: z.string().optional(),
  dryRun: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    const body = bodySchema.parse(await readJson(request));
    const categories = terminalCategories();
    const paths = categories.map((category) => category.path);

    const input: CompileRuleInput = {
      instruction: body.instruction,
      categoryPaths: paths,
      accounts: loadAccounts().map((account) => ({ id: account.id, label: accountLabel(account) })),
      veilkeepFacts: (await getVeilkeepFacts()).topics,
      model: body.model,
    };
    if (body.dryRun) return json({ dryRun: true, preflight: await preflight([compileRuleRequest(input)]) });

    const { draft, model } = await compileRulePrompt(input);

    const categoryPath = body.categoryPath || draft.categoryPath;
    if (!paths.includes(categoryPath)) {
      return bad(`"${categoryPath}" is not a category this ledger can use`, 422);
    }

    const test = testMatcher(draft.matcher, ruleTargets(1500), categoryPath);
    return json({
      draft: { ...draft, categoryPath, summary: describeMatcher(draft.matcher) },
      model,
      test,
    });
  } catch (error) {
    return fail(error);
  }
}
