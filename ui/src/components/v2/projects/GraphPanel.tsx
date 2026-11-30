'use client';

/**
 * Project-scoped entity-graph viewer.
 *
 * Renders the entity graph (built from the analysed meetings in Postgres) for one project as an interactive force-directed
 * layout. Uses cytoscape with cose-bilkent (good for free-form entity graphs;
 * keeps clusters legible at ~30-200 nodes). All auth happens upstream in
 * /api/projects/:id/graph; this component just fetches + draws.
 */

import { apiFetch as spreixFetch } from '@/lib/http';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import CytoscapeComponent from 'react-cytoscapejs';
import cytoscape from 'cytoscape';
import coseBilkent from 'cytoscape-cose-bilkent';
import { Loader2, BrainCircuit, RotateCw } from 'lucide-react';

// Register the layout extension once at module load.
if (typeof window !== 'undefined') {
  cytoscape.use(coseBilkent as unknown as cytoscape.Ext); // extension lacks its own types
}

/** Longest node caption we draw. Long enough to identify an entity, short
 *  enough that a transcript-sized name can't blow up the layout. */
const MAX_LABEL_CHARS = 40;

export function truncateLabel(name: string): string {
  const oneLine = (name || '').replace(/\s+/g, ' ').trim();
  if (oneLine.length <= MAX_LABEL_CHARS) return oneLine;
  return `${oneLine.slice(0, MAX_LABEL_CHARS - 1)}…`;
}

interface GraphNode {
  uuid: string;
  name: string;
  labels: string[];
  summary?: string | null;
  mentions?: number;
  meetings?: { id: string; title: string | null; date: string | null }[];
}

interface GraphEdge {
  source: string;
  target: string;
  name: string;
  fact?: string | null;
  valid_at?: string | null;
  weight?: number;
}

interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

interface Props {
  projectId: string;
}

/** Fill the panel with the graph, but never zoom a handful of nodes up to giant size. */
function fitGraph(cy: cytoscape.Core) {
  if (cy.elements().length === 0) return;
  cy.fit(undefined, 24);
  if (cy.zoom() > 1.6) {
    cy.zoom(1.6);
    cy.center();
  }
}

export function GraphPanel({ projectId }: Props) {
  const [selected, setSelected] = useState<GraphNode | GraphEdge | null>(null);
  // A force layout is unreadable at phone width, so phones open on the ranked list.
  const [view, setView] = useState<'list' | 'map'>('map');
  useEffect(() => {
    if (window.matchMedia?.('(max-width: 639px)').matches) setView('list');
  }, []);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Refit whenever the panel changes size (rotation, sidebar, first paint).
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      const cy = cyRef.current;
      if (!cy || cy.destroyed()) return;
      cy.resize();
      fitGraph(cy);
    });
    observer.observe(el);
    return () => observer.disconnect();
  });

  // Keyed by project: switching projects can never show the previous
  // project's graph, and a late response for an old project is discarded.
  const {
    data = null,
    isFetching: loading,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: ['project-graph', projectId],
    queryFn: async (): Promise<GraphResponse> => {
      const res = await spreixFetch(`/api/projects/${projectId}/graph`);
      if (!res.ok) {
        // The route says why (e.g. "The knowledge graph is unavailable").
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(body?.error?.message ?? `HTTP ${res.status}`);
      }
      return (await res.json()) as GraphResponse;
    },
  });
  const error = queryError ? queryError.message || 'Failed to load graph' : null;
  const load = () => refetch();

  const elements = useMemo(() => {
    if (!data) return [];
    // Cytoscape needs {data: {id, label, ...}} for both nodes and edges.
    // Keep node captions short so one long entity name cannot blow up the
    // layout. `raw` keeps the full text for the inspector panel.
    const nodeEls = data.nodes.map((n) => ({
      data: { id: n.uuid, label: truncateLabel(n.name), type: 'node', raw: n },
    }));
    // Skip edges whose endpoints aren't in our node set. Cytoscape errors
    // out on dangling refs.
    const nodeIds = new Set(data.nodes.map((n) => n.uuid));
    const edgeEls = data.edges
      .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((e, i) => ({
        data: {
          id: `e-${i}`,
          source: e.source,
          target: e.target,
          label: truncateLabel(e.name),
          type: 'edge',
          raw: e,
        },
      }));
    return [...nodeEls, ...edgeEls];
  }, [data]);

  const stylesheet: cytoscape.StylesheetJson = [
    {
      selector: 'node',
      style: {
        'background-color': 'var(--accent, #FF5A1F)',
        label: 'data(label)',
        color: 'var(--ink-1, #111)',
        'font-size': '11px',
        'text-valign': 'bottom',
        'text-margin-y': 4,
        'text-wrap': 'wrap' as cytoscape.Css.Node['text-wrap'],
        'text-max-width': '120px',
        width: 22,
        height: 22,
        'border-width': 2,
        'border-color': '#fff',
      },
    },
    {
      selector: 'node:selected',
      style: {
        'background-color': '#1D4ED8',
        'border-color': '#60A5FA',
        'border-width': 3,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 1.5,
        'line-color': '#cbd5e1',
        'target-arrow-color': '#cbd5e1',
        'target-arrow-shape': 'triangle',
        'curve-style': 'bezier',
        label: 'data(label)',
        'font-size': '9px',
        color: '#64748b',
        'text-rotation': 'autorotate',
        'text-margin-y': -6,
      },
    },
    {
      selector: 'edge:selected',
      style: {
        'line-color': '#1D4ED8',
        'target-arrow-color': '#1D4ED8',
        width: 2.5,
      },
    },
  ];

  // Empty state + loading guards
  if (loading && !data) {
    return (
      <div className="flex h-[72vh] min-h-[480px] items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-1)]">
        <div className="flex items-center gap-2 text-sm text-[var(--ink-3)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading entity graph…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-[72vh] min-h-[480px] flex-col items-center justify-center gap-2 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
        Failed to load graph: {error}
        <button
          onClick={() => void load()}
          className="mt-2 inline-flex items-center gap-1 rounded border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-100"
        >
          <RotateCw className="h-3 w-3" /> Retry
        </button>
      </div>
    );
  }

  if (!data || data.nodes.length === 0) {
    return (
      <div className="flex h-[72vh] min-h-[480px] flex-col items-center justify-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface-1)] text-center">
        <BrainCircuit className="h-6 w-6 text-[var(--ink-3)]" />
        <p className="text-sm font-medium text-[var(--ink-1)]">
          No entities indexed yet
        </p>
        <p className="max-w-sm text-xs text-[var(--ink-3)]">
          Entities (people, organisations, technologies, topics) appear here
          once a meeting in this project has been analysed.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="text-xs text-[var(--ink-3)]">
          {data.nodes.length} entities · {data.edges.length} co-mentions
        </div>
        <div className="flex items-center gap-2">
          <div role="group" aria-label="Show entities as" className="inline-flex rounded border border-[var(--line)] p-0.5">
            {(['list', 'map'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-sm px-2 py-0.5 text-xs ${
                  view === v ? 'bg-[var(--ink-1)] text-[var(--surface-1)]' : 'text-[var(--ink-2)] hover:bg-[var(--surface-2)]'
                }`}
              >
                {v === 'list' ? 'List' : 'Map'}
              </button>
            ))}
          </div>
          <button
            onClick={() => void load()}
            className="inline-flex items-center gap-1 rounded border border-[var(--line)] px-2 py-1 text-xs text-[var(--ink-2)] hover:bg-[var(--surface-2)]"
          >
            <RotateCw className="h-3 w-3" /> Refresh
          </button>
        </div>
      </div>

      {view === 'list' ? (
        <EntityList nodes={data.nodes} />
      ) : (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[1fr_320px]">
        <div
          ref={containerRef}
          className="h-[60vh] min-h-[360px] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--surface-1)] lg:h-[72vh] lg:min-h-[520px]"
        >
          <CytoscapeComponent
            elements={elements as unknown as cytoscape.ElementDefinition[]}
            style={{ width: '100%', height: '100%' }}
            layout={{
              name: 'cose-bilkent',
              nodeDimensionsIncludeLabels: true,
              animate: false,
              randomize: true,
              fit: true,
              padding: 30,
              idealEdgeLength: 100,
              edgeElasticity: 0.45,
              nodeRepulsion: 4500,
            } as cytoscape.LayoutOptions}
            stylesheet={stylesheet}
            cy={(cy) => {
              if (cyRef.current === cy) return; // react-cytoscapejs calls this on every render
              cyRef.current = cy;
              // The layout can run before the panel has its final size (tab just
              // opened, phone viewport settling), which leaves the graph tiny in a
              // corner. Fit again once it settles.
              cy.on('layoutstop', () => fitGraph(cy));
              cy.on('tap', 'node', (evt) => setSelected(evt.target.data('raw') as GraphNode));
              cy.on('tap', 'edge', (evt) => setSelected(evt.target.data('raw') as GraphEdge));
              cy.on('tap', (evt) => {
                if (evt.target === cy) setSelected(null);
              });
            }}
          />
        </div>

        {/* Inspector — selected node or edge details */}
        <aside className="rounded-lg border border-[var(--line)] bg-[var(--surface-1)] p-3 text-sm">
          {!selected && (
            <p className="text-xs text-[var(--ink-3)]">
              Tap a node or line to see where it came up.
            </p>
          )}
          {selected && 'uuid' in selected && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--ink-3)]">
                Entity
              </p>
              <p className="text-sm font-semibold text-[var(--ink-1)]">
                {selected.name}
              </p>
              {selected.summary && (
                <p className="text-xs text-[var(--ink-2)]">{selected.summary}</p>
              )}
              {selected.meetings && selected.meetings.length > 0 && (
                <ul className="space-y-0.5 text-[11px] text-[var(--ink-2)]">
                  {selected.meetings.slice(0, 8).map((m) => (
                    <li key={m.id}>
                      <a href={`/v2/recordings/${m.id}`} className="text-[var(--accent)] hover:underline">
                        {m.title || 'Untitled meeting'}
                      </a>
                      {m.date ? ` · ${new Date(m.date).toLocaleDateString()}` : ''}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {selected && 'source' in selected && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--ink-3)]">
                Co-mentioned
              </p>
              <p className="text-sm font-semibold text-[var(--ink-1)]">
                {selected.name}
              </p>
              {selected.fact && (
                <p className="text-xs text-[var(--ink-2)]">{selected.fact}</p>
              )}
            </div>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}

/** The entities ranked by how often they came up, with the meetings they came up in. */
export function EntityList({ nodes }: { nodes: GraphNode[] }) {
  const ranked = [...nodes].sort((a, b) => (b.mentions ?? 0) - (a.mentions ?? 0) || a.name.localeCompare(b.name));
  return (
    <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
      {ranked.map((n) => (
        <li key={n.uuid} className="py-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-[15px] text-[var(--ink-1)]">{n.name}</p>
            <p className="shrink-0 text-xs tabular-nums text-[var(--ink-3)]">
              {n.mentions ?? 1} {(n.mentions ?? 1) === 1 ? 'mention' : 'mentions'}
            </p>
          </div>
          <p className="mt-0.5 text-xs capitalize text-[var(--ink-3)]">{n.labels.join(', ')}</p>
          {n.meetings && n.meetings.length > 0 && (
            <p className="mt-1 text-xs text-[var(--ink-2)]">
              {n.meetings.slice(0, 3).map((m, i) => (
                <span key={m.id}>
                  {i > 0 && ', '}
                  <a href={`/v2/recordings/${m.id}`} className="text-[var(--accent)] hover:underline">
                    {m.title || 'Untitled meeting'}
                  </a>
                </span>
              ))}
              {n.meetings.length > 3 && ` and ${n.meetings.length - 3} more`}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
