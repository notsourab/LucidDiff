# Results: 2026-12-07, MacBook Pro M3 Max, Chrome 158, Retina (DPR 2)

Same unattended run as [the DPR 1 results](RESULTS-2026-12-07-m3max.md), with `--force-device-scale-factor=2` to match a laptop screen. Idle frame stayed at 10 ms all through, so no run was throttled. The two React Flow 5× "invalid" rows are real stalls: the idle check around them passed.

**Neighbourhood rows corrected 2026-12-08.** The first run measured the nb tests with the map's camera bounds (a stale closure in `App.tsx`), so the 54-element diagram sat off-screen. Those rows were rerun after the fix, on the same machine, at viewport 677×1306; the map rows are from the original run and were not affected.

All 27 neighbourhood runs pass (worst p95 11.9 ms).

### Scale 1× (110 s)

Environment:
```
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36
CPU threads 14, DPR 2, viewport 1708×1306, idle frame 10.0 ms, GPU ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)
```

| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |
|---|---|---|---|---|---|---|---|---|---|
| React Flow · DOM/SVG | 1× | map-pan | 31 | 30.0 | 50.0 | 60.0 | 60.8 | 85.0% | no |
| React Flow · DOM/SVG | 1× | map-zoom | 28 | 30.1 | 70.0 | 70.8 | 80.0 | 88.2% | no |
| React Flow · DOM/SVG | 1× | map-expand | 66 | 10.0 | 79.3 | 110.0 | 110.1 | 6.1% | no |
| React Flow · DOM/SVG | – | nb-pan | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-zoom | 100 | 10.0 | 10.2 | 10.9 | 11.0 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-transition | 100 | 10.0 | 10.2 | 10.9 | 11.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 1× | map-pan | 100 | 10.0 | 10.4 | 11.0 | 11.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 1× | map-zoom | 99 | 10.0 | 10.5 | 11.0 | 20.9 | 0.2% | yes |
| Cytoscape.js · Canvas 2D | 1× | map-expand | 91 | 10.0 | 11.0 | 40.0 | 40.1 | 3.6% | yes |
| Cytoscape.js · Canvas 2D | – | nb-pan | 100 | 10.0 | 10.7 | 11.0 | 11.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-zoom | 100 | 10.0 | 10.4 | 10.9 | 11.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-transition | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 1× | map-pan | 100 | 10.0 | 10.6 | 11.0 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 1× | map-zoom | 100 | 10.0 | 10.4 | 10.9 | 11.1 | 0.0% | yes |
| Sigma.js · WebGL | 1× | map-expand | 100 | 10.0 | 10.7 | 11.0 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-pan | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-zoom | 100 | 10.0 | 10.4 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-transition | 100 | 10.0 | 10.2 | 10.9 | 11.0 | 0.0% | yes |


### Scale 2× (110 s)

Environment:
```
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36
CPU threads 14, DPR 2, viewport 1708×1306, idle frame 10.0 ms, GPU ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)
```

| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |
|---|---|---|---|---|---|---|---|---|---|
| React Flow · DOM/SVG | 2× | map-pan | 14 | 70.0 | 100.1 | 120.1 | 120.1 | 98.6% | no |
| React Flow · DOM/SVG | 2× | map-zoom | 14 | 60.0 | 139.3 | 140.1 | 140.1 | 98.6% | no |
| React Flow · DOM/SVG | 2× | map-expand | 15 | 10.0 | 270.0 | 290.0 | 290.0 | 26.4% | no |
| React Flow · DOM/SVG | – | nb-pan | 100 | 10.0 | 10.1 | 10.9 | 11.0 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-zoom | 100 | 10.0 | 10.6 | 11.0 | 11.1 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-transition | 100 | 10.0 | 10.2 | 10.9 | 11.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 2× | map-pan | 99 | 10.0 | 10.6 | 20.0 | 20.1 | 0.6% | yes |
| Cytoscape.js · Canvas 2D | 2× | map-zoom | 91 | 10.0 | 20.0 | 30.0 | 30.1 | 2.4% | no |
| Cytoscape.js · Canvas 2D | 2× | map-expand | 81 | 10.0 | 20.0 | 60.0 | 70.4 | 4.8% | no |
| Cytoscape.js · Canvas 2D | – | nb-pan | 100 | 10.0 | 10.8 | 11.0 | 11.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-zoom | 100 | 10.0 | 10.5 | 11.0 | 11.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-transition | 100 | 10.0 | 10.2 | 10.8 | 10.9 | 0.0% | yes |
| Sigma.js · WebGL | 2× | map-pan | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 2× | map-zoom | 100 | 10.0 | 10.5 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 2× | map-expand | 100 | 10.0 | 10.7 | 10.9 | 11.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-pan | 100 | 10.0 | 10.6 | 11.0 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-zoom | 100 | 10.0 | 10.5 | 10.8 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-transition | 100 | 10.0 | 10.3 | 10.9 | 11.0 | 0.0% | yes |


### Scale 5× (112 s)

Environment:
```
Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36
CPU threads 14, DPR 2, viewport 1708×1306, idle frame 10.0 ms, GPU ANGLE (Apple, ANGLE Metal Renderer: Apple M3 Max, Unspecified Version)
```

| Renderer | Scale | Test | fps | p50 ms | p95 ms | p99 ms | max ms | frames >20 ms | 60 fps? |
|---|---|---|---|---|---|---|---|---|---|
| React Flow · DOM/SVG | 5× | map-pan | 6 | 180.1 | 240.0 | 250.1 | 250.1 | 100.0% | no |
| React Flow · DOM/SVG | 5× | map-zoom | 6 | 160.0 | 290.0 | 450.0 | 450.0 | 95.8% | invalid: throttled (page off screen?) |
| React Flow · DOM/SVG | 5× | map-expand | 4 | 50.0 | 800.7 | 800.7 | 800.7 | 68.4% | invalid: throttled (page off screen?) |
| React Flow · DOM/SVG | – | nb-pan | 100 | 10.0 | 10.7 | 12.0 | 12.0 | 0.0% | yes |
| React Flow · DOM/SVG | – | nb-zoom | 100 | 10.0 | 11.2 | 12.0 | 21.9 | 0.2% | yes |
| React Flow · DOM/SVG | – | nb-transition | 100 | 10.0 | 10.1 | 11.9 | 12.0 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | 5× | map-pan | 38 | 30.0 | 30.1 | 40.0 | 40.0 | 72.7% | no |
| Cytoscape.js · Canvas 2D | 5× | map-zoom | 43 | 20.0 | 50.0 | 80.0 | 160.0 | 29.2% | no |
| Cytoscape.js · Canvas 2D | 5× | map-expand | 38 | 10.0 | 130.1 | 160.0 | 160.1 | 22.3% | no |
| Cytoscape.js · Canvas 2D | – | nb-pan | 100 | 10.0 | 11.9 | 12.0 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-zoom | 100 | 10.0 | 11.9 | 12.1 | 12.1 | 0.0% | yes |
| Cytoscape.js · Canvas 2D | – | nb-transition | 100 | 10.0 | 10.5 | 11.9 | 12.0 | 0.0% | yes |
| Sigma.js · WebGL | 5× | map-pan | 100 | 10.0 | 10.1 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 5× | map-zoom | 100 | 10.0 | 10.1 | 10.9 | 11.0 | 0.0% | yes |
| Sigma.js · WebGL | 5× | map-expand | 95 | 10.0 | 11.0 | 29.3 | 30.1 | 1.9% | yes |
| Sigma.js · WebGL | – | nb-pan | 100 | 10.0 | 11.9 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-zoom | 100 | 10.0 | 11.9 | 12.0 | 12.1 | 0.0% | yes |
| Sigma.js · WebGL | – | nb-transition | 100 | 10.0 | 11.4 | 12.0 | 12.1 | 0.0% | yes |

