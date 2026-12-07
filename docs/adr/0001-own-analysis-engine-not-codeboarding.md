# Build our own analysis engine instead of depending on CodeBoarding

agentWatch's architecture maps follow the ideas of CodeBoarding (an MIT-licensed engine that turns a repository into a component map), but we reimplement them rather than run or fork CodeBoarding. CodeBoarding is a beta project with two active maintainers, an on-disk format three weeks old with no compatibility policy, component names that change between runs, and open correctness bugs in its incremental mode. It also ignores Terraform, SQL and Cypher, which PathwaysAI changes as often as application code. Its interactive viewer is closed source, so we must build the viewer regardless. Owning the engine lets us cover infrastructure and data flow and shape the output around our own findings on how Reviewers learn.

## Considered Options

- **Run CodeBoarding as a pinned, replaceable step.** Fastest route to a first component map, but ties the map's stability and coverage to an upstream project we do not control.
- **Fork it.** Inherits about 38k lines of Python built around language-server orchestration that we do not need once Agents read the code directly.

## Consequences

- Rewriting in a faster language is not a reason for this decision. Measured CodeBoarding run time is dominated by waiting on external language servers and, unmeasured, on LLM calls, not by Python itself. Interface smoothness depends on the viewer, not the engine.
- The `CodeBoarding/` submodule is reference material only and can be removed once the ideas we need are captured.
