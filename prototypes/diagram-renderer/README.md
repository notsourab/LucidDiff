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

`npm run dev`, then open `/compare.html` (`?variant=split|archify|reactflow`, or use the ← → bar).

It shows PathwaysAI PR #28 ("wire MongoDB to MappingService"), traced by hand from merge `1bd18dbe` and its first parent `8e04d92`, drawn two ways:

- **archify:** `archify-pr28/compare.html`, made by `archify compare architecture` from `before.json` and `after.json`. Both diagrams passed archify's validate, deliver, check and browser-check gates. Every node cites file and line at the pinned commit.
- **React Flow:** the same JSON fed through this prototype's renderer, with change colours and a before→after slider.

To rebuild after editing `archify-pr28/build.mjs`, run it, then run archify's `finalize` on each JSON and `compare` on the pair.
