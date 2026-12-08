# Results: 2026-12-07, MacBook Pro M3 Max, Chrome 158, DPR 1

Unattended run (`npm run bench`) in a dedicated Chrome window with background throttling off. Idle frame stayed at 10 ms (100 Hz display) all through. DPR 1, viewport 1708×1306. A typical team laptop at DPR 2 will be slower: treat these as a best case.

**Neighbourhood rows corrected 2026-12-08.** The first run measured the nb tests with the map's camera bounds (a stale closure in `App.tsx`), so the 54-element diagram sat off-screen. Those rows were rerun after the fix, on the same machine, at viewport 1440×813; the map rows are from the original run and were not affected.

The one "invalid" row (React Flow, 5×, expand) is a real 1 s stall, not throttling: the idle check before and after it passed.

### Scale 1× (111 s)

Environment:
```
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36
CPU threads 14, DPR 1, viewport 1708×1306, idle frame 10.0 ms, GPU ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)
```

| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |
|---|---|---|---|---|---|---|---|---|---|
| React Flow · DOM/SVG | 1× | map-pan | 48 | 20.0 | 30.1 | 49.9 | 70.0 | 35.8% | no |
| React Flow · DOM/SVG | 1× | map-zoom | 50 | 20.0 | 40.1 | 60.0 | 60.0 | 28.3% | no |
| React Flow · DOM/SVG | 1× | map-expand | 66 | 10.0 | 80.0 | 110.0 | 120.5 | 6.4% | no |
| React Flow · DOM/SVG | – | nb-pan | 98 | 10.0 | 11.8 | 12.0 | 119.9 | 0.2% | yes |
| React Flow · DOM/SVG | – | nb-zoom | 100 | 10.0 | 11.3 | 12.0 | 12.1 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-transition | 100 | 10.0 | 10.7 | 11.7 | 12.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 1× | map-pan | 100 | 10.0 | 10.5 | 11.0 | 11.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 1× | map-zoom | 100 | 10.0 | 10.3 | 11.0 | 20.1 | 0.2% | yes |
| Cytoscape.js · Canvas 2D | 1× | map-expand | 91 | 10.0 | 11.0 | 40.0 | 40.8 | 4.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-pan | 100 | 10.0 | 11.9 | 12.0 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-zoom | 100 | 10.0 | 11.8 | 12.1 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-transition | 100 | 10.0 | 11.2 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | 1× | map-pan | 100 | 10.0 | 10.5 | 10.9 | 11.1 | 0.0% | yes |
| Sigma.js · WebGL | 1× | map-zoom | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 1× | map-expand | 100 | 10.0 | 10.5 | 11.0 | 11.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-pan | 100 | 10.0 | 12.0 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-zoom | 100 | 10.0 | 12.0 | 12.1 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-transition | 100 | 10.0 | 12.0 | 12.1 | 12.1 | 0.0% | yes |


### Scale 2× (110 s)

Environment:
```
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36
CPU threads 14, DPR 1, viewport 1708×1306, idle frame 10.0 ms, GPU ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)
```

| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |
|---|---|---|---|---|---|---|---|---|---|
| React Flow · DOM/SVG | 2× | map-pan | 23 | 40.0 | 60.0 | 60.2 | 60.4 | 97.4% | no |
| React Flow · DOM/SVG | 2× | map-zoom | 25 | 30.0 | 80.0 | 110.6 | 119.9 | 89.9% | no |
| React Flow · DOM/SVG | 2× | map-expand | 18 | 10.0 | 259.9 | 280.1 | 280.1 | 25.0% | no |
| React Flow · DOM/SVG | – | nb-pan | 100 | 10.0 | 11.9 | 12.0 | 12.1 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-zoom | 100 | 10.0 | 11.9 | 12.0 | 12.1 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-transition | 100 | 10.0 | 10.6 | 11.8 | 12.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 2× | map-pan | 100 | 10.0 | 10.1 | 11.0 | 20.1 | 0.2% | yes |
| Cytoscape.js · Canvas 2D | 2× | map-zoom | 95 | 10.0 | 10.7 | 30.0 | 70.1 | 1.3% | yes |
| Cytoscape.js · Canvas 2D | 2× | map-expand | 81 | 10.0 | 20.6 | 60.1 | 70.1 | 5.3% | no |
| Cytoscape.js · Canvas 2D | – | nb-pan | 100 | 10.0 | 12.0 | 12.1 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-zoom | 100 | 10.0 | 12.0 | 12.0 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-transition | 100 | 10.0 | 11.9 | 12.1 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | 2× | map-pan | 100 | 10.0 | 10.6 | 11.0 | 11.1 | 0.0% | yes |
| Sigma.js · WebGL | 2× | map-zoom | 100 | 10.0 | 10.6 | 11.0 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 2× | map-expand | 100 | 10.0 | 10.7 | 11.0 | 19.9 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-pan | 100 | 10.0 | 12.0 | 12.1 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-zoom | 100 | 10.0 | 12.0 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-transition | 100 | 10.0 | 12.0 | 12.1 | 12.1 | 0.0% | yes |


### Scale 5× (114 s)

Environment:
```
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36
CPU threads 14, DPR 1, viewport 1708×1306, idle frame 10.0 ms, GPU ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)
```

| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |
|---|---|---|---|---|---|---|---|---|---|
| React Flow · DOM/SVG | 5× | map-pan | 9 | 110.0 | 150.0 | 150.5 | 150.5 | 100.0% | no |
| React Flow · DOM/SVG | 5× | map-zoom | 10 | 79.9 | 210.0 | 390.0 | 390.0 | 97.9% | no |
| React Flow · DOM/SVG | 5× | map-expand | 3 | 50.0 | 1019.9 | 1019.9 | 1019.9 | 71.4% | invalid: throttled (page off screen?) |
| React Flow · DOM/SVG | – | nb-pan | 100 | 10.0 | 11.0 | 11.9 | 12.0 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-zoom | 100 | 10.0 | 11.1 | 11.9 | 20.0 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-transition | 100 | 10.0 | 10.1 | 11.5 | 11.9 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 5× | map-pan | 44 | 20.0 | 30.1 | 30.1 | 40.0 | 41.2% | no |
| Cytoscape.js · Canvas 2D | 5× | map-zoom | 59 | 19.9 | 30.1 | 60.0 | 70.0 | 23.3% | no |
| Cytoscape.js · Canvas 2D | 5× | map-expand | 42 | 10.0 | 130.0 | 140.0 | 150.0 | 19.1% | no |
| Cytoscape.js · Canvas 2D | – | nb-pan | 100 | 10.0 | 11.4 | 11.8 | 12.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-zoom | 100 | 10.0 | 11.5 | 11.9 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-transition | 100 | 10.0 | 11.3 | 11.9 | 12.0 | 0.0% | yes |
| Sigma.js · WebGL | 5× | map-pan | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 5× | map-zoom | 100 | 10.0 | 10.6 | 11.0 | 11.1 | 0.0% | yes |
| Sigma.js · WebGL | 5× | map-expand | 97 | 10.0 | 10.6 | 29.9 | 30.0 | 1.5% | yes |
| Sigma.js · WebGL | – | nb-pan | 100 | 10.0 | 11.6 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-zoom | 100 | 10.0 | 11.6 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-transition | 100 | 10.0 | 11.5 | 11.9 | 12.0 | 0.0% | yes |

