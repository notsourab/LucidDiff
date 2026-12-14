# Diagrams are simple animated slides; the Codebase map is never drawn as one whole-codebase plot

Supersedes the Codebase map half of [ADR 0003](0003-sigma-for-the-map-own-svg-forms-for-explanations.md). The other half stands: Explanations still draw classic diagram forms in agentWatch's own animated SVG.

An Explanation exists so that a Reviewer internalises the core of a change. A dense, high-fidelity plot that pans and zooms smoothly works against that: it gives the Reviewer something impressive to explore at the moment they need to take in a few things. So agentWatch draws small diagrams and presents them like slides, one idea at a time, with the animation carrying the change from before to after.

- **Every diagram is a slide.** It makes one point and moves forward a step at a time when the Reviewer asks.
- **Detail is nested by level.** A diagram is drawn at one level of the system and shows only what belongs to that level. The app level shows the services and how they connect, not what is inside them. A change inside a backend service is drawn at that service's level, with as much detail as the change needs, and the rest of the app appears only as the service's neighbours. So a diagram may hold many elements, but never the elements of every level at once.
- **The Codebase map is not a view of everything.** It is drawn only as a focused view of the architecture or of one piece of app behaviour, in the same SVG slide style as the diagrams in an Explanation.
- **The Codebase map stays as data.** It remains the record of components and relations that the builder writes, that the Check verifies against, and that every diagram's before and after states are derived from.
- **Sigma.js and WebGL are dropped.** No view is large enough to need them.
- **60 fps on a large map is no longer a target.** There is no renderer benchmark to pass and none to maintain.

## Considered Options

- **Keep the Sigma.js map from ADR 0003.** Rejected: its only justification was holding 60 fps on a 600-component plot, and we no longer want that plot. It also brought a second renderer and a custom layer for directory frames.
- **Drop the Codebase map entirely.** Rejected: a map is useful when the question is about architecture or app behaviour, and the builder and the Check need the data either way.

## Consequences

- **One renderer.** agentWatch's own SVG components draw everything, so there is no renderer seam (`setGraph`, `setCamera`) to keep.
- **The prototype in PR #22 is not merged.** Its SVG diagram forms are a starting point for the slide style; its Sigma map and benchmark are discarded.
- **Issue #24 is closed.** It confirmed Sigma's frame times on other laptops, which no longer matters.
- **The 60 fps criteria come out of the spec (#1) and of #10, #11 and #20.** What replaces them is the nesting rule: one level per diagram.
- **Every component in the Codebase map has a parent.** The map is a hierarchy, from the app down through each service to the parts inside it, so that a diagram can be drawn at any one level.
- **The builder picks the level for each diagram.** It is the lowest level that contains the whole change. A change that spans services gets an app-level diagram, plus one diagram for each service it changes inside.
- **Still carried over from ADR 0003:** the builder writes structured data for each form, with a file-and-line source for every element, and every animation frame is a pure function of the step and the progress through it.
