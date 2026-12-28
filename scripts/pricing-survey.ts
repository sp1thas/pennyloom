import { readFileSync } from "node:fs";
import { parseSurveyCsv, renderSurveySummary, summariseSurvey } from "../src/lib/cloud/pricing-survey";

/**
 * Summarise local waitlist survey responses (#43) without committing them.
 * Usage: npx tsx scripts/pricing-survey.ts <responses.csv>
 */
const file = process.argv[2];
if (!file) {
  console.error("Usage: npx tsx scripts/pricing-survey.ts <responses.csv>");
  process.exit(1);
}
const csv = readFileSync(file, "utf8");
console.log(renderSurveySummary(summariseSurvey(parseSurveyCsv(csv))));
