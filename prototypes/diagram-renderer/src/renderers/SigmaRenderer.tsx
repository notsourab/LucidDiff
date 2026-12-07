// Variant C: Sigma.js 4 + graphology. WebGL.
// Fidelity gaps vs A/B, out of the box: nodes are discs (not boxes), no directory frames,
// no arrowheads. Closing them means custom node/edge programs; note that against the choice.
import { useEffect, useImperativeHandle, useRef } from 'react';
import Graph from 'graphology';
import Sigma from 'sigma';
import type { VGraph } from '../data';
import { rgba, type RendererProps } from './types';

export default function SigmaRenderer({ initial, onNodeClick, ref }: RendererProps) {
  const el = useRef<HTMLDivElement>(null);
  const graph = useRef(new Graph({ type: 'directed' }));
  const sigma = useRef<Sigma>(null);
  const click = useRef(onNodeClick);
  click.current = onNodeClick;

  const apply = (g: VGraph) => {
    const gr = graph.current;
    const ids = new Set(g.nodes.map((n) => n.id));
    gr.forEachNode((id) => { if (!ids.has(id)) gr.dropNode(id); });
    for (const n of g.nodes) {
      // y negated: sigma's y axis points up, ours points down.
      gr.mergeNode(n.id, { x: n.x, y: -n.y, size: n.h / 2, label: n.label, color: rgba(n.color, n.opacity) });
    }
    const eids = new Set(g.edges.map((e) => e.id));
    gr.forEachEdge((id) => { if (!eids.has(id)) gr.dropEdge(id); });
    for (const e of g.edges) {
      const attrs = { size: 1, color: rgba(e.color, e.opacity) };
      if (gr.hasEdge(e.id)) gr.mergeEdgeAttributes(e.id, attrs);
      else gr.addEdgeWithKey(e.id, e.source, e.target, attrs);
    }
    const b = g.bounds;
    sigma.current?.setCustomBBox({ x: [b.x, b.x + b.w], y: [-(b.y + b.h), -b.y] });
  };

  useEffect(() => {
    apply(initial);
    const s = new Sigma(graph.current, el.current!, {
      settings: { itemSizesReference: 'positions', zoomToSizeRatioFunction: (x: number) => x, minCameraRatio: 0.02, maxCameraRatio: 50, labelRenderedSizeThreshold: 6 },
    });
    sigma.current = s;
    apply(initial);
    s.on('clickNode', ({ node }) => click.current(node));
    return () => s.kill();
  }, []);

  useImperativeHandle(ref, () => ({
    setGraph: apply,
    setCamera({ cx, cy, z }) {
      const s = sigma.current!;
      const p = s.graphToFramedGraph({ x: cx, y: -cy });
      s.getCamera().setState({ x: p.x, y: p.y, ratio: 1 / z });
    },
  }), []);

  return <div ref={el} style={{ position: 'absolute', inset: 0 }} />;
}
