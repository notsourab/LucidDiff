# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Engineers reviewing agent-written PRs are the primary audience. A Reviewer can also be any Teammate trying to understand a change, including someone who does not write code or approve PRs.

## Product Purpose

LucidDiff helps developers understand agent-written PRs quickly through visual diagrams. Success means a developer can explain what changed, how the affected parts interact, and why the change matters without reading the full diff or working through long blocks of prose.

## Positioning

LucidDiff builds a visual Explanation independently of the PR author. Small, step-by-step diagrams show the transition from before to after. Each slide answers one question at one level of the system. Short captions and the linked Issue give the change context. Reviewers can inspect evidence or jump to files associated with Risks when they want to verify a detail. That access is a secondary benefit.

## Operating Context

A Reviewer opens a PR in a local browser and follows the change at their own pace. They can step through a workflow, compare before and after side by side, inspect a cited line or revisit an earlier Revision. Approval happens on GitHub.

## Capabilities and Constraints

- The local API listens on loopback and uses the Teammate's GitHub CLI access. A selected Builder may send code, Issue details and review evidence to its provider.
- Coverage measures which changed files the Explanation accounts for. A covered file can still need human review.
- A Check verifies structure and citations. A claim can cite real lines and still be wrong. A failed new Revision is withheld. An imported Explanation file can show failed claims with those failures marked.
- The Builder prefers a Codebase map matching the PR base commit. It can also draw a standalone diagram from cited Claims. When evidence is insufficient, the reader shows changed files and available citations.
- Use [GLOSSARY.md](GLOSSARY.md) for domain terms and [architecture decisions](docs/adr/) for implementation constraints.

## Evidence on Hand

The [offline demo](README.md#try-the-offline-demo) uses synthetic PRs. PR #104 exercises evidence inspection and Revision comparison. PR #101 includes a cache Risk and an optional Quiz. The [evaluation procedure](evaluation/README.md) describes how to assess Explanations.

## Product Principles

1. Lead with the diagram. Use short labels and captions to explain what the picture cannot show on its own.
2. Show one idea at a time. Keep a stable frame of reference between before and after so the developer can see what changed and what stayed the same.
3. Reveal detail by level, following [ADR 0004](docs/adr/0004-simple-animated-slides-no-whole-codebase-plot.md). Let the Reviewer advance each step.
4. Keep Risks and cited code accessible without making file inspection a prerequisite for understanding. Coverage measures files accounted for, not comprehension.
5. Preserve human judgment. Explain the limits of Checks and keep the Quiz optional.
