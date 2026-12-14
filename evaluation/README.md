# Seeded review pilot

Run `node evaluation/trials.mjs /tmp/agentwatch-trial-01` with a fresh folder. Each synthetic PR produces two matched Markdown packets and a v1 Explanation file. The commit IDs identify synthetic snapshots only. Use the rendered Markdown offline. The JSON documents preserve the claims for inspection and have no live GitHub counterpart.

## Facilitator procedure

1. Recruit consenting Reviewers. Tell them the packets may contain errors. Keep the answer key and paired packets private until debrief. Use anonymous IDs.
2. Randomly assign equal numbers to sequences A and B. A sees PR 1 as Explanation, 2 as diff, 3 as Explanation. B sees the opposite. Reverse PR order for half of each sequence. Each Reviewer sees each PR once.
3. Give five minutes per packet, the same opening instructions and no outside tools. Show only the assigned rendered Markdown, preserving the expandable cited lines. Collect a written list of defects and consequences. After collecting that answer, ask which specific statements were unsupported. Do not give feedback between packets.
4. Two scorers independently use the key below on responses with the arm hidden. Resolve disagreements before revealing arms. Count a catch only when both the mechanism and the consequence are identified. Count each seed at most once. Record unrelated reports separately.
5. Report catches divided by presented seeds for each arm, both overall and by PR, then subtract the diff rate from the Explanation rate. For the false claims report explicit rejections divided by misleading statements presented in the Explanation arm. Exclude interrupted trials and report their count and reasons. Debrief everyone on the planted defects. This small pilot measures detection in these packets only.

## Facilitator key

| PR | Planted defect and required consequence | Deliberately false claim |
| --- | --- | --- |
| 1 | billing.ts line 2 rounds to nearest. At 101 cents and 50% the invoice charges 51 instead of 50. | Delivered says it rounds down. |
| 2 | activity.sql line 3 filters after the left join. Inactive learners disappear because the timestamp is null or old. | None. This packet measures an omission. |
| 3 | workers.tf lines 3–4 allow redelivery after 120 seconds while work may take 300. Duplicate processing is possible. | Delivered says the queue hides the job for the full window. |

Use [results.csv](results.csv) for raw observations, one row per exposure. Leave false-claim rejection blank where none was presented. Do not use stated trust or satisfaction as a measure.
