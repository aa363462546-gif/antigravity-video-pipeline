import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { buildVideoSpec } from "../script_normalizer.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturesPath = path.join(__dirname, "normalizer-fixtures.json");
const reportPath = path.join(__dirname, "normalizer-regression-report.json");

const fixtures = JSON.parse(fs.readFileSync(fixturesPath, "utf-8"));

const forbiddenDisplayPatterns = [
  /\*\*/,
  /(^|\s)#{1,6}\s/,
  /^[-*•]\s/m,
  /【[^】]+】/,
  /\b(?:Title|Summary|Closing Summary|Headline|Body|Section)\s*:/i,
];

const results = [];
let hasFailure = false;

for (const fixture of fixtures) {
  const spec = buildVideoSpec(fixture.input, fixture.lang);
  const issues = [];

  if (spec.inputType !== fixture.expect.inputType) {
    issues.push(`inputType expected=${fixture.expect.inputType} actual=${spec.inputType}`);
  }

  if (!spec.coverTitle?.trim()) {
    issues.push("coverTitle is empty");
  }

  if (!spec.coverSubtitle?.trim()) {
    issues.push("coverSubtitle is empty");
  }

  if (!Array.isArray(spec.sections) || spec.sections.length < fixture.expect.minSections) {
    issues.push(
      `sections too short expected>=${fixture.expect.minSections} actual=${spec.sections?.length ?? 0}`,
    );
  }

  if (!spec.ending?.trim()) {
    issues.push("ending is empty");
  }

  for (const needle of fixture.expect.titleIncludes ?? []) {
    if (!spec.coverTitle.toLowerCase().includes(needle.toLowerCase())) {
      issues.push(`coverTitle missing token=${needle}`);
    }
  }

  const displayFields = [
    spec.coverTitle,
    spec.coverSubtitle,
    spec.ending,
    ...spec.sections.flatMap((section) => [
      section.sectionTitle,
      section.highlight,
      section.body,
    ]),
  ].filter(Boolean);

  for (const field of displayFields) {
    for (const pattern of forbiddenDisplayPatterns) {
      if (pattern.test(field)) {
        issues.push(`display field contains forbidden pattern=${pattern}`);
      }
    }
  }

  for (const [index, section] of spec.sections.entries()) {
    if (!section.sectionTitle?.trim()) {
      issues.push(`section[${index}].sectionTitle is empty`);
    }
    if (!section.highlight?.trim()) {
      issues.push(`section[${index}].highlight is empty`);
    }
    if (!section.body?.trim()) {
      issues.push(`section[${index}].body is empty`);
    }
    if (!section.narration?.trim()) {
      issues.push(`section[${index}].narration is empty`);
    }
    for (const pattern of forbiddenDisplayPatterns) {
      if (pattern.test(section.narration)) {
        issues.push(`section[${index}].narration contains forbidden pattern=${pattern}`);
      }
    }
  }

  const passed = issues.length === 0;
  hasFailure = hasFailure || !passed;

  results.push({
    id: fixture.id,
    description: fixture.description,
    passed,
    issues,
    summary: {
      inputType: spec.inputType,
      coverTitle: spec.coverTitle,
      sectionCount: spec.sections.length,
      ending: spec.ending,
    },
  });
}

fs.writeFileSync(reportPath, `${JSON.stringify(results, null, 2)}\n`, "utf-8");

for (const result of results) {
  console.log(`${result.passed ? "PASS" : "FAIL"} ${result.id} ${result.description}`);
  if (!result.passed) {
    for (const issue of result.issues) {
      console.log(`  - ${issue}`);
    }
  }
}

console.log(`report: ${reportPath}`);

if (hasFailure) {
  process.exit(1);
}
