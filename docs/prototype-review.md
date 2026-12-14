# Prototype review

Check out `codex/1-prototype` for the complete application and run the [offline walkthrough](../README.md#try-the-offline-demo). The parent change for issue #1 adds the demo, linked Issue lookup, file handling and reader refinements.

## Review and merge order

Each draft targets the preceding branch so reviewers see just its changes. Start with #27. After merging each PR, confirm that the next PR targets main before merging it. Preserve commit ancestry with merge commits, or rebase the remaining stack after a squash. Review the parent change last.

| PR | Issue | Change |
| --- | --- | --- |
| [#27](https://github.com/notsourab/agentWatch/pull/27) | #17 | Retire the board |
| [#28](https://github.com/notsourab/agentWatch/pull/28) | #4 | Explanation reader and file format |
| [#29](https://github.com/notsourab/agentWatch/pull/29) | #5 | Citation checks and Coverage |
| [#30](https://github.com/notsourab/agentWatch/pull/30) | #6 | Build lifecycle and worktrees |
| [#31](https://github.com/notsourab/agentWatch/pull/31) | #14 | Quiz |
| [#32](https://github.com/notsourab/agentWatch/pull/32) | #7 | High-severity Challenge |
| [#33](https://github.com/notsourab/agentWatch/pull/33) | #10 | Codebase map |
| [#34](https://github.com/notsourab/agentWatch/pull/34) | #9 | Share and recheck files |
| [#35](https://github.com/notsourab/agentWatch/pull/35) | #8 | Incremental Builds and history |
| [#36](https://github.com/notsourab/agentWatch/pull/36) | #11 | Application diagrams |
| [#37](https://github.com/notsourab/agentWatch/pull/37) | #15 | Promotions, suggestions and mixed purposes |
| [#38](https://github.com/notsourab/agentWatch/pull/38) | #19 | Builder presets |
| [#39](https://github.com/notsourab/agentWatch/pull/39) | #16 | Seeded evaluation |
| [#40](https://github.com/notsourab/agentWatch/pull/40) | #12 | Infrastructure analysis |
| [#41](https://github.com/notsourab/agentWatch/pull/41) | #13 | Data-flow analysis |
| [#42](https://github.com/notsourab/agentWatch/pull/42) | #20 | Deployment and data-flow diagrams |

## Decisions to review

- The local app uses the first accessible linked GitHub Issue in the same repository, preferring closing references. It falls back to the PR description. The Builder flags mixed purposes. Unresolved, current review threads with suggestion fences are a proxy for unapplied suggestions.
- Coverage measures changed files with citations. A reference can also point to surrounding code. Neither Coverage nor a successful Challenge guarantees semantic accuracy.
- Estimates are approximate. Use Full rebuild to force a new Revision at the same commit. Configure only trusted commands and review the selected provider before building private code.
- Maps advance through consecutive locally available Checked changes. A gap leaves the map behind until a rebuild. Diagrams require a matching checkpoint. A full rebuild of the map does not reconstruct all historical PRs.
- The reader supports the earlier v0 draft described in the [format notes](explanation-file-v1.md). It keeps up to 12 open previews in memory. Imported snapshots and generated prose can contain sensitive material.

## Verification and open questions

Run `npm run typecheck`, `npm test` and `npm run demo -- --smoke`. The HTTP suite uses controlled fixtures. The demo exercises real temporary Git commits, Build polling, citation checks, map updates and promotion discovery.

Both signed-in CLI presets produced Checked Revisions on synthetic input. Real GitHub listing and estimation were exercised separately. The [private-repository preset check](builder-presets.md#verify-with-a-real-pr) is still pending authorization to send the selected context to both providers.

The [seeded trials](../evaluation/README.md) include intentionally wrong claims. Human reviewers have yet to run the comparison, so there is no measured improvement in catch rates.
