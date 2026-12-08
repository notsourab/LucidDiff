# PROTOTYPE: diagram renderer benchmark (issue #3)

**Throwaway.** This code answers one question and then gets deleted from main:

> Which renderer holds 60 fps for the Codebase map at the largest PathwaysAI scale, and for a 20–60 element changed-neighbourhood diagram with change marks and a before→after transition?

## Run it

```bash
cd prototypes/diagram-renderer && npm install && npm run dev
```

Or build one self-contained file to send to a teammate (`npm run build`, then open `dist/index.html`).

## What it does

One page, three candidates, switched with `?variant=` or the ← → bar at the bottom (arrow keys also work):

| Key | Renderer | Technology |
|---|---|---|
| A | React Flow 13 (`@xyflow/react`) | DOM nodes + SVG edges, React state, `onlyRenderVisibleElements` on |
| B | Cytoscape.js 3.35 | Canvas 2D, own render loop |
| C | Sigma.js 4 + graphology | WebGL |

All three sit behind the same `RendererHandle` (`setGraph`, `setCamera`) in `src/renderers/types.ts`, the seam the spec asks for.

**Data** (`src/data.ts`)
- Codebase map: generated from PathwaysAI's real shape. On 2026-12-07 PathwaysAI had 563 source files in 114 directories across 9 areas. Scale 1× is 600 components and about 1,500 relations: one component per file, the finest a map will get. 2× and 5× are headroom. Directories collapse to one node and expand on click.
- Neighbourhood: 24 components and 30 relations (54 elements), with added, removed and changed marks and moved positions.

**Benchmark** (`src/bench.ts`): each test runs for 5 s and moves the renderer every animation frame through the shared handle:

| Test | What moves |
|---|---|
| map-pan | everything expanded, 3× zoom, figure-8 pan |
| map-zoom | everything expanded, 0.8× → 16× → 0.8× |
| map-expand | an area's directories expand or collapse every 250 ms |
| nb-pan, nb-zoom | the neighbourhood diagram |
| nb-transition | before→after tween, 1.2 s each way, looping |

It records `requestAnimationFrame` deltas and reports fps, p50, p95, p99, max and the share of frames over 20 ms. **Pass = p95 ≤ 17.5 ms.** A run with any frame of 400 ms or more is marked *invalid*. That's usually the browser throttling an off-screen page. If the idle check around the test passed, it's a real stall instead. "Copy as Markdown" puts the table, plus browser, GPU and screen details, on the clipboard for issue #3.

## How to measure

**Unattended (recommended):** start `npm run dev`, then in another terminal run `npm run bench`. This opens a separate Chrome window with background throttling off and runs 1×, 2× and 5×, about 6 minutes in all. It prints the Markdown to paste into issue #3.

**By hand:** use a full-size Chrome window with the tab in front, click **Run all renderers**, and don't touch anything for about 2 minutes.

Either way, use a typical team laptop, on battery if that's how people work. Each test checks the page's idle frame rate before and after it, and voids the result if the page itself got throttled.

Results so far, from an M3 Max: [DPR 1](RESULTS-2026-12-07-m3max.md) and [Retina, DPR 2](RESULTS-2026-12-07-m3max-retina.md). `npm run bench` uses DPR 2 by default; set `DPR=1` to change it.

## Known gaps, out of the box

- **Sigma**: nodes are discs, not boxes. There are no directory frames and no arrowheads, and faded-out nodes still show their labels. Each fix needs a custom WebGL program.
- **Frame timing** covers main-thread work only. GPU time in Chrome's GPU process may not all show.
- **Layout** is precomputed. Layout cost is not measured here.

## archify comparison: a real PR drawn two ways

`npm run dev`, then open `/compare.html` (`?variant=split|flow|sequence|archify|reactflow`, or use the ← → bar).

It shows PathwaysAI PR #28 ("wire MongoDB to MappingService"), traced by hand from merge `1bd18dbe` and its first parent `8e04d92`, drawn two ways:

- **archify:** `archify-pr28/compare.html`, made by `archify compare architecture` from `before.json` and `after.json`. Both diagrams passed archify's validate, deliver, check and browser-check gates. Every node cites file and line at the pinned commit.
- **React Flow:** the same JSON fed through this prototype's renderer, with change colours and a before→after slider.

To rebuild after editing `archify-pr28/build.mjs`, run it, then run archify's `finalize` on each JSON and `compare` on the pair.

## Our own diagram forms: flow and sequence (`src/explain/`)

The same PR #28, told by our own SVG renderers instead of a graph library. `split` puts them next to archify; `flow` and `sequence` show one each.

- **Flow** (`FlowDiagram.tsx`): ELK lays out the union of before and after once, so boxes never jump. Seven narrated steps remove the old edges, change the browser service, then add the routes, the server-only service, the repository and MongoDB, and the mock-extraction script. The last step sends a request dot along the new path. The camera follows the narration: each step frames what it talks about plus its on-screen neighbours, and the last step pulls back to the whole picture. Untick *Follow narration* to keep the full view.
- **Sequence** (`SequenceDiagram.tsx`): "What happens when a Teammate clicks Process records?" The 7 before messages play, then the lanes morph in three beats (removed lanes fade out, the kept lanes slide, new lanes fade in), then the 11 after messages play.
- Both are a pure function of (step, progress) from `timeline.ts`, so Play, the scrubber and ◀ ▶ show the same frames. Click any node or message for its evidence: file and line at the pinned commit.
- The content (`pr28.ts`) is what the builder agent would write: one question per form, captions, and a source for every node and message. Traced by hand from merge `1bd18dbe` and its first parent `8e04d92`.

Known gaps: the full flow view is small in a narrow pane (it is a 7-layer strip); long message labels can run past their arrow; there is no reduced-motion setting yet.

## Classic diagram forms: architecture, UML class, state, sequence (`/diagrams.html`)

`npm run dev`, then open `/diagrams.html` (`?variant=architecture|class|state|sequence|all`, the tabs, or the ← → bar). The same PR #28 told four ways, each animated before → after, each answering one question:

| Form | Answers | Notation |
|---|---|---|
| Architecture | which parts exist and how they connect | boxes in boundaries, labelled arrows (the flow form above) |
| Class (UML) | which types implement what | three-compartment classes, «interface», realization (dashed, hollow triangle), dependency (dashed, open arrow), association (solid, open arrow), packages |
| State | what a session goes through, and what survives a reload | initial pseudo-state, rounded states, `event [guard] / action` transitions, self-loops, a token walking the path |
| Sequence | what happens on one click, in order | lanes, lifelines, calls and dashed replies |

- Class and state share one engine, `StoryDiagram.tsx`: ELK lays out the union of before and after once, in authored order (so back edges like "page reload" stay back edges and interfaces sit above their implementations). Steps add, remove (a red ghost stays) or change elements; the camera frames each step; Before and After jump to either end.
- Facts are in `pr28-forms.ts`, traced by hand from the two commits, each with file and line. One review note came out of drawing the class diagram: `MongoMappingService.repo` is typed as the concrete `MongoAbstractionRepository`, not the `AbstractionRepository` interface.
- Known gaps: ELK's self-loop is flat; the four-up view is cramped below about 1400 px wide.

## Three more forms on three more PathwaysAI PRs (`/diagrams.html`, "other PRs")

`?variant=deployment|activity|decision`. Each form was picked because a change of that kind reads best in it:

| Form | PR | Answers | Notation |
|---|---|---|---|
| Deployment (UML) | #246 Twingate replaces the SSH bastions | which machines exist and who can reach which | 3-D nodes with «stereotype», environments as boundaries, labelled links |
| Activity (UML) | #247 smoke test gates the prod promotion | what runs, in what order, and where it can fail | swim lanes (CI, smoke job, person), actions, decision diamonds, initial and final nodes, a fail end |
| Decision table | #263 unrecognised gender codes kept out of the survival model | which inputs now give a different result | rows of inputs, Before and After columns; changed rows show the old outcome struck through and the new one in green |

- Facts are in `pr-more.ts`, traced by hand from each PR's base and merge commits, every node and table row with file and line (`Source.rev` pins the commit).
- **Finding: spatial forms need authored placement.** ELK's layered layout drew the deployment and activity diagrams as long, unreadable strips (worse with DOWN). `StoryDiagram` now has a grid mode: when every node has a `cell`, nodes sit centred in grid cells, groups wrap their members and edges are straight border-to-border lines. The builder agent would write cells for these forms; class, state and architecture still use ELK.
- The decision table is plain HTML, not SVG: the After column fills in step by step, focus dims the other rows, and clicking a row opens its evidence.
- Relations (class relationships, state transitions, links, activity flows) carry no sources and can't be clicked; only nodes, sequence messages and table rows open evidence. A production Explanation needs sources on relations too.
- Known gaps: grid edges are straight lines, so a link can cross a box when cells are not chosen with care; lane labels in the activity diagram are fixed-width.
