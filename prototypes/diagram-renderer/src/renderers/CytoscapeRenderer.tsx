// Variant B: Cytoscape.js. Canvas 2D, retained scene graph, own render loop.
import { useEffect, useImperativeHandle, useRef } from 'react';
import cytoscape, { type Core, type ElementDefinition } from 'cytoscape';
import type { VGraph } from '../data';
import { fitZoom, type RendererProps } from './types';

function elements(g: VGraph): ElementDefinition[] {
  return [
    ...g.frames.map((f) => ({ group: 'nodes' as const, data: { id: 'frame:' + f.id, label: f.label, w: f.w, h: f.h, color: '#000', opacity: 1 }, position: { x: f.x + f.w / 2, y: f.y + f.h / 2 }, classes: 'frame' })),
    ...g.nodes.map((n) => ({ group: 'nodes' as const, data: { id: n.id, label: n.label, w: n.w, h: n.h, color: n.color, opacity: n.opacity }, position: { x: n.x, y: n.y }, classes: n.isGroup ? 'dir' : '' })),
    ...g.edges.map((e) => ({ group: 'edges' as const, data: { id: e.id, source: e.source, target: e.target, color: e.color, opacity: e.opacity } })),
  ];
}

export default function CytoscapeRenderer({ initial, onNodeClick, ref }: RendererProps) {
  const el = useRef<HTMLDivElement>(null);
  const cy = useRef<Core>(null);
  const bounds = useRef(initial.bounds);
  const click = useRef(onNodeClick);
  click.current = onNodeClick;

  useEffect(() => {
    const c = cytoscape({
      container: el.current, elements: elements(initial), layout: { name: 'preset' },
      minZoom: 0.005, maxZoom: 40, autoungrabify: true, boxSelectionEnabled: false,
      // SAFETY: `'data(opacity)' as never` below: Cytoscape accepts a data mapper for opacity at runtime
      // (documented in its style guide), but its typings only allow a number there.
      style: [
        { selector: 'node', style: { shape: 'round-rectangle', width: 'data(w)', height: 'data(h)', 'background-color': 'data(color)', opacity: 'data(opacity)' as never, label: 'data(label)', color: '#fff', 'font-size': 11, 'text-valign': 'center', 'text-halign': 'center', 'min-zoomed-font-size': 6 } },
        { selector: 'node.dir', style: { 'border-width': 2, 'border-style': 'dashed', 'border-color': '#fff' } },
        { selector: 'node.frame', style: { 'background-color': '#000', 'background-opacity': 0.03, 'border-width': 1, 'border-color': '#d1d5db', opacity: 1, color: '#374151', 'text-valign': 'top', 'text-margin-y': 18, 'z-index': 0, events: 'no' } },
        { selector: 'edge', style: { width: 1, 'curve-style': 'straight', 'line-color': 'data(color)', 'target-arrow-color': 'data(color)', 'target-arrow-shape': 'triangle', opacity: 'data(opacity)' as never, 'z-index': 1 } },
      ],
    });
    c.on('tap', 'node', (ev) => click.current(ev.target.id()));
    cy.current = c;
    return () => c.destroy();
  }, []);

  useImperativeHandle(ref, () => ({
    setGraph(g) {
      const c = cy.current!;
      bounds.current = g.bounds;
      const next = elements(g);
      const ids = new Set(next.map((d) => d.data.id!));
      c.batch(() => {
        c.elements().filter((e) => !ids.has(e.id())).remove();
        const add: ElementDefinition[] = [];
        for (const d of next) {
          const ex = c.getElementById(d.data.id!);
          if (ex.empty()) { add.push(d); continue; }
          if (d.position) ex.position(d.position);
          if (ex.data('opacity') !== d.data.opacity) ex.data('opacity', d.data.opacity);
        }
        if (add.length) c.add(add);
      });
    },
    setCamera({ cx, cy: wy, z }) {
      const zoom = fitZoom(bounds.current, el.current!) * z;
      cy.current!.viewport({ zoom, pan: { x: el.current!.clientWidth / 2 - cx * zoom, y: el.current!.clientHeight / 2 - wy * zoom } });
    },
  }), []);

  return <div ref={el} style={{ position: 'absolute', inset: 0 }} />;
}
