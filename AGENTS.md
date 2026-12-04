# agentWatch

A team app combining the two projects in this directory:

- `CodeBoarding/`: git submodule of the upstream CodeBoarding analysis engine (architecture maps of a codebase).
- `dotwatcher-kanban/`: Next.js board UI and data contract for watching agent tasks.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `notsourab/agentWatch` (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels, each named after its role. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
