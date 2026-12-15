# Explanation file v1

An Explanation file is UTF-8 JSON for one GitHub PR. Its top-level fields are `schemaVersion` (the integer `1`), `repository` (the GitHub `owner/name`), `pullRequest` (the PR number), and `revisions` (an array ordered by Revision number, starting at one).

Each Revision has these fields.

| Field | Value |
| --- | --- |
| `number` | One-based Revision number |
| `commit` | Full lowercase Git commit SHA of the PR snapshot |
| `builder` | Object containing `agent` and `model` strings |
| `issue` | Issue snapshot with `source: "issue"`, `title`, `body`, and HTTPS `url`, or a PR snapshot with `source: "pr-description"`, `title`, and `body` |
| `mixedPurpose` | Optional boolean flag for unrelated purposes identified by the Builder |
| `asked` | Brief description of what the Issue asked for |
| `delivered`, `outOfScope`, `uncertainty` | Arrays of Claims |
| `risks` | Array of Claims with `severity` (one of `high`, `medium`, `low`), `challenged` (boolean), and optional `reviewLimit` |
| `blocks` | Array of Blocks |
| `diagramOmission` | Optional explanation of why the evidence did not support a diagram |
| `unappliedSuggestions` | Object containing `count` and an array of HTTPS `links` |
| `quiz` | Array of optional Quiz questions, empty when omitted from the Explanation |

A Claim has an `id` string, `text` string and a `references` array. Each reference specifies a repository-relative `file`, full lowercase Git `commit` SHA, and one-based inclusive `startLine` and `endLine`. The file contains references only. LucidDiff requests the matching code from GitHub with the Reviewer's login and calculates Coverage from the PR's changed files.

A Block has a `kind` (`application-code`, `infrastructure`, or `data-flow`), `title`, an array of `claims`, and a `question`. Its optional `diagram` has `elements` and `relations`. Each element has an `id`, `label`, `change`, and `claimIds`, and may include a `componentId`. Each relation has `source` and `target` element IDs, `label`, `change`, and `claimIds`. A `change` is one of `added`, `removed`, `changed`, or `unchanged`. The change marks indicate which elements and relations are present before and after the PR.

Standalone diagrams use local element IDs without `componentId`. Every element and relation cites at least one Claim in the same Block. The reader accepts older embedded diagrams without a `mode`.

- In `mode: "change"`, a changed element can carry `values` with distinct `before` and `after` strings of up to 22 characters each.
- In `mode: "documented"`, the reader shows an overview followed by one step per relation in array order. All marks are `unchanged`. This describes a documented sequence without asserting a runtime change.

Map-backed Blocks use `diagrams`, an array of [DiagramSpec](../src/shared/codebase-map.ts) objects. Each identifies a Base map by `mapCommit`, a `levelId` (null for the application), one `question`, visible `componentIds`, a list of `changes` and `claimIdsByElement`. Relation keys are serialized triples of source ID, target ID and relation kind. An update-component change can include `values` with short `before` and `after` strings of up to 22 characters each. The UI derives the slides from the local map and these changes. A recipient without the matching map can still read the text.

For a slide showing successive actions, the optional `actionOrder` lists their relation IDs in execution order. Each ID must appear on the slide and may occur only once. Use the displayed endpoints when a relation is projected to a visible parent component.

A map-backed slide can include a cited two-way decision in the proposed code. For example, `"branch": {"decision":"cache","paths":[{"label":"Hit","steps":[],"stop":"Return cached results","claimId":"hit"},{"label":"Miss","steps":["query"],"stop":"Return fresh results","claimId":"miss"}]}`. Use visible after-state component IDs for the decision and each path’s exclusive steps in execution order. For paths that converge, supply a shared `join` component ID instead of both stops. IDs cannot repeat. Each label must be distinct (up to 48 characters), and stops are limited to 100 characters. Attach each supporting claim to the decision in `claimIdsByElement`. Checks verify the associations, not the truth of the execution paths. The reader offers Execution paths only for a supplied branch.

Two other optional arrays on a map-backed slide answer different questions about the proposed code. Each has a limit of 60 entries.

- `sequence` describes at least two messages in runtime order. Each message takes the form `{"from":"route","to":"cache","label":"Look up Zo","claimId":"lookup"}`. Both endpoints must be visible after the change. Attach the claim to at least one endpoint.
- `transitions` describes one or more state changes, including self-transitions. Each takes the form `{"componentId":"cache","from":"Empty","to":"Populated","label":"Store results","claimId":"write"}`. Attach the claim to that visible after-state component.

Use claims in this Block with citations establishing the order or effect. Omit a view if it repeats another or relies on assumptions. The reader never infers messages or transitions from slide order or topology.

Fresh infrastructure Blocks record `terraformPlan` as `{"status":"not-attached"}` or `{"status":"attached","url":"https://…"}` for plan output linked from the PR. Earlier v1 files may omit the field.

A Risk's optional `reviewLimit` names a condition that the changed code cannot establish, such as existing data or the order in which services actually roll out. The Risk's citations still identify the changed code that makes the consequence possible.

Each Quiz question has an `id`, a `question`, at least two strings in `options`, an `answer` index starting at zero, and an `explanation` Claim. The chosen option is browser state.

[The canned Learner search Explanation](../test/fixtures/explanations/learner-search.v1.json) shows the complete file shape. It describes a synthetic PR included in the GitHub recording used by the HTTP API tests.

Download the Explanation from its PR view and drop the JSON file into a LucidDiff window to open it. LucidDiff Checks every Revision with the recipient's GitHub login. A failed Check leaves the imported file open and marks its failing Claims. An inaccessible repository leaves the Explanation readable while withholding code. A checked Explanation can establish the recipient's local history for that PR if they do not have one yet.

The v0 draft used the same document shape without the `quiz` array or the `challenged` field on Risks. LucidDiff opens it with an empty Quiz and unchallenged Risks, then saves it as v1.

Downloaded snapshots keep the Issue or PR title, links, and surrounding prose, including inline code spans such as `cohort`. LucidDiff removes standalone code blocks from snapshot bodies, including fenced blocks, indented blocks, and standalone HTML preformatted blocks. Code references still identify the file, commit, and line range for the recipient to fetch.
