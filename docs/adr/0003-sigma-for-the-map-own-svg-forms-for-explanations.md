# Sigma.js draws the Codebase map; Explanations draw classic diagram forms in our own animated SVG

**Superseded in part by [ADR 0004](0004-simple-animated-slides-no-whole-codebase-plot.md):** the Sigma.js Codebase map and its 60 fps target are dropped. The choice of our own animated SVG for Explanation diagrams still stands.

agentWatch draws two different things, and each gets a different renderer.

- **The Codebase map uses Sigma.js (WebGL).** It is the only one of the three renderers we measured that held 60 fps on a map at PathwaysAI's scale and at twice that scale.
- **The diagrams in an Explanation use no graph library.** Each one is a classic software diagram form, drawn by agentWatch's own SVG components and animated from before to after. The forms are architecture, UML class, state, sequence, deployment, activity and decision table.

A node-and-edge graph library would force every change into the same generic picture. A classic form answers one question a Reviewer asks, such as "what happens on one click, in order?" for a sequence diagram or "which inputs now give a different result?" for a decision table. The animation, not the static picture, is what makes the change easy to follow.

## Evidence

The prototype is on branch `sourab/3-renderer-prototype` (PR #22), with the measurements on issue #3.

- **The map:** 600 components and about 1,500 relations at 1×, the same scaled up at 2×.
- **Machine:** M3 Max, Chrome, Retina (DPR 2).
- **Pass:** a p95 frame time of 17.5 ms or less.

| Renderer | Map 1× (pan p95) | Map 2× | Changed-neighbourhood diagram (54 elements) |
|---|---|---|---|
| React Flow (DOM/SVG) | 50 ms, fails | 100 ms, fails | passes |
| Cytoscape.js (Canvas 2D) | 10.4 ms, passes | zoom and expand fail at 20 ms | passes |
| Sigma.js (WebGL) | 10.6 ms, passes | passes | passes |

Every renderer drew the Explanation-sized diagram at 60 fps (worst p95 11.9 ms, rerun after a benchmark fix found in review), so performance does not force a choice there.

## Considered Options

- **React Flow for both.** Rejected: it cannot pan or zoom the Codebase map smoothly even at 1×.
- **Cytoscape.js for the map.** Rejected: it passes at 1× but has no headroom once a repo doubles.
- **One graph library for Explanation diagrams as well.** Rejected: a sequence, a state machine or a decision table is not a node graph. Bending one into a graph hides exactly what a Reviewer needs to see.
- **archify for Explanation diagrams.** We compared its output with ours on PathwaysAI PR #28. Rejected: we want to own the step-by-step before-to-after animation, because that is the point of an Explanation.

## Consequences

- **The Codebase map's look is built from Sigma's rendering programs, and this is the lock-in.**
  - Boxes and arrowheads need configuration only. Sigma 4 has built-in shapes such as `sdfRectangle` and `sdfSquare`, and edge ends such as `extremityArrow` (Sigma's [v3 to v4 migration guide](https://www.sigmajs.org/how-to/technical/migration-v3-v4/)). The prototype just used the default discs.
  - Directory frames, the boxes drawn around a directory's components, are the custom part. They need a custom layer program or an overlay.
  - The map sits behind a small renderer seam (`setGraph`, `setCamera`), so another renderer can replace Sigma. But that configuration and the frame layer would not carry over.
- **The builder writes structured data for each form.** For each form it writes elements, steps and narration, with a file-and-line source for every element, relations included. The prototype only gave sources to nodes, sequence messages and table rows. The spatial forms, deployment and activity, also need a grid cell for every node, because automatic layered layout (ELK) draws them as unreadable strips. Architecture, class and state use ELK.
- **Every animation frame is a pure function of the step and the progress through it.** So Play, scrubbing and stepping always show the same frame.
- **The numbers come from one high-end machine, the primary user's M3 Max.** They are the baseline for now, and dev work goes ahead on them. Issue #24 checks them on an M1 and an M5 MacBook Air without blocking anything; revisit this decision only if an Air fails.
