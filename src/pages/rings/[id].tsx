import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import clsx from 'clsx';
import { fetchRingSubgraph, submitLabelRequest } from '../../client/api';
import { ForceGraphSvg } from '../../components/ForceGraphSvg';
import { EntityNode, LabelKind, SubgraphPayload } from '../../shared/types';

export interface RingDetailPageProps {
  ringId?: string;
  initialSubgraph?: SubgraphPayload | null;
}

export default function RingDetailPage({
  ringId,
  initialSubgraph = null
}: RingDetailPageProps): JSX.Element {
  const router = useRouter();
  const queryId =
    router && router.query && typeof router.query.id === 'string'
      ? router.query.id
      : '';
  const activeId = ringId || queryId;

  const [subgraph, setSubgraph] = useState<SubgraphPayload | null>(initialSubgraph);
  const [selectedNode, setSelectedNode] = useState<EntityNode | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  async function loadSubgraph(targetId: string): Promise<void> {
    if (!targetId) return;
    try {
      setErrorMsg('');
      const payload = await fetchRingSubgraph(targetId);
      setSubgraph(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to load ring ${targetId}`);
    }
  }

  useEffect(() => {
    if (!initialSubgraph && activeId) {
      loadSubgraph(activeId);
    }
  }, [activeId]);

  async function handleLabel(entityId: string, label: LabelKind): Promise<void> {
    try {
      const res = await submitLabelRequest(entityId, label, `Ring ${activeId} analyst triage`);
      setStatusMsg(
        `Applied "${label}" to ${entityId}; PPR converged in ${res.ppr.iterations} iterations.`
      );
      await loadSubgraph(activeId);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update entity label');
    }
  }

  return (
    <div className="rg-shell">
      <Head>
        <title>Ring {activeId || 'Detail'} · RiskGraph</title>
      </Head>

      <header className="rg-topbar">
        <div className="rg-brand">
          <span className="rg-brand-mark" />
          <div>
            <div className="rg-brand-title">SYBIL RING INVESTIGATION · {activeId}</div>
            <div className="rg-brand-sub">
              Subgraph Topology, Motif Signatures & PPR Seed Feedback
            </div>
          </div>
        </div>
        <nav className="rg-nav">
          <Link href="/">
            <a className="rg-btn">Back to Studio</a>
          </Link>
        </nav>
      </header>

      <main className="rg-main">
        {!subgraph ? (
          <div className="rg-panel">
            <div className="rg-panel-body">
              {errorMsg || `Loading ring subgraph ${activeId}...`}
            </div>
          </div>
        ) : (
          <>
            {statusMsg && <div className="rg-notice">{statusMsg}</div>}

            <section className="rg-kpi-grid">
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Pattern</div>
                <div className="rg-kpi-value" style={{ fontSize: 15 }}>
                  {subgraph.ring.pattern}
                </div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Severity</div>
                <div className="rg-kpi-value" style={{ color: '#be123c' }}>
                  {subgraph.ring.severityScore}/100
                </div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Accounts</div>
                <div className="rg-kpi-value">{subgraph.ring.accountCount}</div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Graph Density</div>
                <div className="rg-kpi-value">{subgraph.ring.density}</div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Peak PPR Mass</div>
                <div className="rg-kpi-value">
                  {(subgraph.ring.maxPprScore * 100).toFixed(2)}%
                </div>
              </div>
            </section>

            <section className="rg-studio-grid">
              <div className="rg-panel">
                <div className="rg-panel-header">
                  <span className="rg-panel-title">Subgraph Force Layout</span>
                  <span className="rg-mono" style={{ fontSize: 12, color: '#475569' }}>
                    {subgraph.nodes.length} nodes · {subgraph.edges.length} edges
                  </span>
                </div>
                <div className="rg-panel-body">
                  <ForceGraphSvg
                    nodes={subgraph.nodes}
                    edges={subgraph.edges}
                    height={450}
                    selectedNodeId={selectedNode ? selectedNode.id : null}
                    onSelectNode={(node) => setSelectedNode(node)}
                  />
                </div>
              </div>

              <div className="rg-panel">
                <div className="rg-panel-header">
                  <span className="rg-panel-title">Detected Graph Motifs</span>
                </div>
                <div className="rg-panel-body">
                  {subgraph.ring.motifs.length === 0 ? (
                    <div style={{ color: '#64748b', fontSize: 13 }}>
                      No secondary motifs flagged in this cluster.
                    </div>
                  ) : (
                    subgraph.ring.motifs.map((motif, idx) => (
                      <div
                        key={`${motif.type}_${idx}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 5,
                          border: '1px solid #e2e8f0',
                          background: '#f8fafc',
                          marginBottom: 10
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span className="rg-badge rg-badge-pattern">{motif.type}</span>
                          <span className="rg-mono" style={{ fontSize: 12 }}>
                            score {motif.score}
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, marginTop: 6 }}>{motif.summary}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>

            <section className="rg-panel">
              <div className="rg-panel-header">
                <span className="rg-panel-title">Cluster Entities & Seed Labeling</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="rg-table">
                  <thead>
                    <tr>
                      <th>Entity ID</th>
                      <th>Type</th>
                      <th>Degree</th>
                      <th>PPR Score</th>
                      <th>Label</th>
                      <th>Feedback</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subgraph.nodes.map((node) => (
                      <tr key={node.id}>
                        <td className="rg-mono">{node.id}</td>
                        <td className="rg-mono">{node.type}</td>
                        <td className="rg-mono">{node.degree}</td>
                        <td className="rg-mono">{(node.pprScore * 100).toFixed(3)}%</td>
                        <td>
                          {node.label ? (
                            <span
                              className={clsx(
                                'rg-badge',
                                node.label === 'fraud' ? 'rg-badge-block' : 'rg-badge-allow'
                              )}
                            >
                              {node.label}
                            </span>
                          ) : (
                            <span style={{ color: '#64748b' }}>unlabeled</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="rg-btn rg-btn-danger"
                              onClick={() => handleLabel(node.id, 'fraud')}
                            >
                              Mark Fraud
                            </button>
                            <button
                              type="button"
                              className="rg-btn rg-btn-safe"
                              onClick={() => handleLabel(node.id, 'legit')}
                            >
                              Mark Legit
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
