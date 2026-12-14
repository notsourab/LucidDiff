import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Synthetic, matched pairs. The facilitator keeps this module and the key away from participants.
const cases = [
  {
    file: "src/billing.ts",
    title: "Apply a percentage discount to renewals",
    asked: "Apply the account discount to the subtotal in cents. Always round down to a whole cent.",
    before: "export function invoice(cents: number) {\n  return cents;\n}",
    after:
      "export function invoice(cents: number, percent: number) {\n  return Math.round(cents * (100 - percent) / 100);\n}",
    delivered: "Renewal invoices now use the account percentage and round the amount down to a whole cent.",
    question: "What does a 50% discount do to an odd number of cents?",
    kind: "application-code",
    note: "The checkout caller must pass a percentage on every renewal.",
  },
  {
    file: "warehouse/activity.sql",
    title: "Include inactive learners in weekly totals",
    asked: "Keep every learner in the weekly report, including learners with no events. Show zero for them.",
    before:
      "SELECT l.id, COUNT(e.id) AS events\nFROM learners l JOIN events e ON l.id = e.learner_id\nWHERE e.at >= CURRENT_DATE - 7\nGROUP BY l.id;",
    after:
      "SELECT l.id, COUNT(e.id) AS events\nFROM learners l LEFT JOIN events e ON l.id = e.learner_id\nWHERE e.at >= CURRENT_DATE - 7\nGROUP BY l.id;",
    delivered: "The report switches from an inner join to a left join on learner ID.",
    question: "Which rows survive the date filter?",
    kind: "data-flow",
    note: "The weekly dashboard consumes this aggregate. Rerunning the prior query restores its previous output.",
  },
  {
    file: "infra/workers.tf",
    title: "Extend job processing time",
    asked: "Let a worker process jobs for up to five minutes without reassigning an in-flight job.",
    before:
      'module "workers" {\n  source = "./queue-workers"\n  worker_timeout_seconds = 45\n  visibility_timeout_seconds = 60\n}',
    after:
      'module "workers" {\n  source = "./queue-workers"\n  worker_timeout_seconds = 300\n  visibility_timeout_seconds = 120\n}',
    delivered: "The worker timeout increases to five minutes. The queue hides a job for the full processing window.",
    question: "When can a second worker receive the same job?",
    kind: "infrastructure",
    note: "Workers consume this queue. No Terraform plan was attached. Reverting the settings does not undo jobs already run.",
  },
];

const folder = process.argv[2];
if (!folder) throw new Error("Choose a new output directory for the trial packets.");
await mkdir(folder);
for (const [i, c] of cases.entries()) {
  const number = i + 1;
  const commit = createHash("sha1").update(c.after).digest("hex");
  const claim = (id, text) => ({
    id,
    text,
    references: [{ file: c.file, commit, startLine: 1, endLine: c.after.split("\n").length }],
  });
  const revision = {
    number: 1,
    commit,
    builder: { agent: "Study fixture", model: "v1" },
    issue: { source: "pr-description", title: c.title, body: c.asked },
    asked: c.asked,
    delivered: [claim("delivery", c.delivered)],
    outOfScope: [],
    uncertainty: [],
    risks: [],
    blocks: [{ kind: c.kind, title: c.title, claims: [claim("context", c.note)], question: c.question }],
    unappliedSuggestions: { count: 0, links: [] },
    quiz: [],
  };
  const explanation = { schemaVersion: 1, repository: "study/academy", pullRequest: number, revisions: [revision] };
  const packet = join(folder, String(number));
  await mkdir(packet);
  const diff = [
    "--- a/" + c.file,
    "+++ b/" + c.file,
    `@@ -1,${c.before.split("\n").length} +1,${c.after.split("\n").length} @@`,
    ...c.before.split("\n").map((line) => "-" + line),
    ...c.after.split("\n").map((line) => "+" + line),
  ].join("\n");
  const prompt = `# PR ${number} · ${c.title}\n\n${c.asked}\n\nIdentify concrete defects, the lines involved and a possible consequence.\n`;
  await writeFile(join(packet, "diff.md"), prompt + "\n```diff\n" + diff + "\n```\n");
  await writeFile(
    join(packet, "explanation.md"),
    prompt +
      `
## Delivered

${revision.delivered[0].text}

Coverage · 1 of 1 files. No Risks listed.

## ${revision.blocks[0].title}

${revision.blocks[0].claims[0].text}

${revision.blocks[0].question}

<details><summary>Inspect cited lines in ${c.file}</summary>

\`\`\`
${c.after}
\`\`\`

</details>
`,
  );
  await writeFile(join(packet, "explanation.json"), JSON.stringify(explanation, null, 2) + "\n");
}
