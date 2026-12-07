// Variant A: React Flow (@xyflow/react). DOM nodes + SVG edges, React state.
import { useImperativeHandle, useRef, useState } from 'react';
import { ReactFlow, ReactFlowProvider, useReactFlow, MarkerType, type Node, type Edge } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { VGraph } from '../data';
import { fitZoom, type RendererProps } from './types';

function toRF(g: VGraph): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [
    ...g.frames.map((f): Node => ({
      id: 'frame:' + f.id, type: 'group', position: { x: f.x, y: f.y }, data: { label: f.label },
      style: { width: f.w, height: f.h, background: 'rgba(0,0,0,0.03)', border: '1px solid #d1d5db', zIndex: -1 },
      selectable: false, zIndex: -1,
    })),
    ...g.nodes.map((n): Node => ({
      id: n.id, position: { x: n.x - n.w / 2, y: n.y - n.h / 2 }, data: { label: n.label },
      style: {
        width: n.w, height: n.h, padding: 4, fontSize: 11, color: '#fff', background: n.color,
        border: n.isGroup ? '2px dashed #fff' : 'none', borderRadius: 6, opacity: n.opacity, cursor: n.isGroup ? 'pointer' : undefined,
      },
    })),
  ];
  const edges: Edge[] = g.edges.map((e) => ({
    id: e.id, source: e.source, target: e.target, type: 'straight', label: e.label, labelStyle: { fontSize: 10, opacity: e.opacity }, labelBgStyle: { fill: '#fff', fillOpacity: 0.9 * e.opacity },
    style: { stroke: e.color, opacity: e.opacity }, markerEnd: { type: MarkerType.ArrowClosed, color: e.color },
  }));
  return { nodes, edges };
}

function Inner({ initial, onNodeClick, ref }: RendererProps) {
  const [state, setState] = useState(() => toRF(initial));
  const bounds = useRef(initial.bounds);
  const el = useRef<HTMLDivElement>(null);
  const rf = useReactFlow();
  useImperativeHandle(ref, () => ({
    setGraph(g) { bounds.current = g.bounds; setState(toRF(g)); },
    setCamera({ cx, cy, z }) {
      const zoom = fitZoom(bounds.current, el.current!) * z;
      rf.setViewport({ x: el.current!.clientWidth / 2 - cx * zoom, y: el.current!.clientHeight / 2 - cy * zoom, zoom });
    },
  }), [rf]);
  return (
    <div ref={el} style={{ position: 'absolute', inset: 0 }}>
      <ReactFlow
        nodes={state.nodes} edges={state.edges}
        onNodeClick={(_, n) => onNodeClick(n.id)}
        nodesDraggable={false} nodesConnectable={false}
        onlyRenderVisibleElements minZoom={0.005} maxZoom={40}
        style={{ background: "#fff" }} proOptions={{ hideAttribution: true }}
      />
    </div>
  );
}

export default function ReactFlowRenderer(props: RendererProps) {
  return <ReactFlowProvider><Inner {...props} /></ReactFlowProvider>;
}
