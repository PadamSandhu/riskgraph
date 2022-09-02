import React, { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import clsx from 'clsx';
import {
  fetchDecisions,
  fetchHealth,
  fetchRingSubgraph,
  fetchRings,
  retrainModelRequest,
  scoreEventRequest,
  subscribeAlertStream
} from '../client/api';
import { ForceGraphSvg } from '../components/ForceGraphSvg';
import { LiveAlertTicker } from '../components/LiveAlertTicker';
import { RingSummaryTable } from '../components/RingSummaryTable';
import { EngineStats, EntityNode, RiskDecision, RiskEventInput, SubgraphPayload, SybilRing } from '../shared/types';

export interface StudioPageProps {
  initialRings?: SybilRing[];
  initialDecisions?: RiskDecision[];
  initialStats?: EngineStats | null;
  initialSubgraph?: SubgraphPayload | null;
}

export default function StudioPage({
  initialRings = [],
  initialDecisions = [],
  initialStats = null,
  initialSubgraph = null
}: StudioPageProps): JSX.Element {
  const [rings, setRings] = useState<SybilRing[]>(initialRings);
  const [decisions, setDecisions] = useState<RiskDecision[]>(initialDecisions);
  const [stats, setStats] = useState<EngineStats | null>(initialStats);
  const [subgraph, setSubgraph] = useState<SubgraphPayload | null>(initialSubgraph);
  const [activeRingId, setActiveRingId] = useState<string | null>(
    initialSubgraph ? initialSubgraph.ring.ringId : initialRings[0] ? initialRings[0].ringId : null
  );
  const activeRingIdRef = useRef<string | null>(activeRingId);
  activeRingIdRef.current = activeRingId;
  const [selectedNode, setSelectedNode] = useState<EntityNode | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [retraining, setRetraining] = useState(false);

  async function refreshAll(preferredRingId?: string | null): Promise<void> {
    try {
      const [health, loadedRings, loadedDecisions] = await Promise.all([
        fetchHealth(),
        fetchRings(),
        fetchDecisions(40)
      ]);
      setStats(health.stats);
      setRings(loadedRings);
      setDecisions(loadedDecisions);
      const targetRingId =
        preferredRingId || activeRingIdRef.current || (loadedRings[0] ? loadedRings[0].ringId : null);
      if (targetRingId) {
        setActiveRingId(targetRingId);
        activeRingIdRef.current = targetRingId;
        setSubgraph(await fetchRingSubgraph(targetRingId));
      }
    } catch (_err) {
    }
  }

  useEffect(() => {
    refreshAll(activeRingIdRef.current);
    return subscribeAlertStream(
      (alert) => {
        if (alert.type === 'risk_alert' && alert.decision) {
          setDecisions((prev) => [alert.decision as RiskDecision, ...prev].slice(0, 50));
        }
        refreshAll(activeRingIdRef.current);
      },
      (connected) => setWsConnected(connected)
    );
  }, []);

  async function handlePreviewRing(ringId: string): Promise<void> {
    setActiveRingId(ringId);
    activeRingIdRef.current = ringId;
    setSelectedNode(null);
    try {
      setSubgraph(await fetchRingSubgraph(ringId));
    } catch (_err) {
    }
  }

  async function handleSimulateEvent(payload: RiskEventInput): Promise<void> {
    const res = await scoreEventRequest(payload);
    setDecisions((prev) => [res.decision, ...prev].slice(0, 50));
    await refreshAll(res.ring ? res.ring.ringId : activeRingId);
  }

  async function handleRetrain(): Promise<void> {
    setRetraining(true);
    try {
      await retrainModelRequest();
      await refreshAll(activeRingId);
    } finally {
      setRetraining(false);
    }
  }

  const blockCount = decisions.filter((d) => d.action === 'block').length;

  return (
    <div className="rg-shell">
      <Head>
        <title>RiskGraph · Sybil Ring & PageRank Fraud Studio</title>
      </Head>

      <header className="rg-topbar">
        <div className="rg-brand">
          <span className="rg-brand-mark" />
          <div>
            <div className="rg-brand-title">RISKGRAPH STUDIO</div>
            <div className="rg-brand-sub">Personalized PageRank Contagion · Sybil Ring Detector · Isolation Forest</div>
          </div>
        </div>
        <nav className="rg-nav">
          <Link href="/"><a>Investigation Studio</a></Link>
          <button type="button" className="rg-btn" onClick={handleRetrain} disabled={retraining}>
            {retraining ? 'Retraining...' : 'Retrain Isolation Forest'}
          </button>
        </nav>
      </header>

      <main className="rg-main">
        <section className="rg-kpi-grid">
          <div className="rg-kpi-card"><div className="rg-kpi-label">Graph Entities</div><div className="rg-kpi-value">{stats ? stats.nodeCount : 0}</div></div>
          <div className="rg-kpi-card"><div className="rg-kpi-label">Decayed Edges</div><div className="rg-kpi-value">{stats ? stats.edgeCount : 0}</div></div>
          <div className="rg-kpi-card"><div className="rg-kpi-label">Sybil Rings</div><div className="rg-kpi-value" style={{ color: '#fda4af' }}>{stats ? stats.ringCount : rings.length}</div></div>
          <div className="rg-kpi-card"><div className="rg-kpi-label">Fraud Seeds (PPR)</div><div className="rg-kpi-value" style={{ color: '#fcd34d' }}>{stats ? stats.fraudSeedCount : 0}</div></div>
          <div className="rg-kpi-card"><div className="rg-kpi-label">Blocked Decisions</div><div className="rg-kpi-value" style={{ color: '#f43f5e' }}>{blockCount}</div></div>
        </section>

        <section className="rg-studio-grid">
          <div className="rg-panel">
            <div className="rg-panel-header">
              <span className="rg-panel-title">Force-Directed Ring Topology {activeRingId ? `(${activeRingId})` : ''}</span>
              {activeRingId && <Link href={`/rings/${activeRingId}`}><a className="rg-btn">Open Ring Deep-Dive</a></Link>}
            </div>
            <div className="rg-panel-body">
              <ForceGraphSvg
                nodes={subgraph ? subgraph.nodes : []}
                edges={subgraph ? subgraph.edges : []}
                selectedNodeId={selectedNode ? selectedNode.id : null}
                onSelectNode={(node) => setSelectedNode(node)}
              />
              {selectedNode && (
                <div className="rg-notice" style={{ marginTop: 10, marginBottom: 0 }}>
                  <strong>{selectedNode.id}</strong> · degree {selectedNode.degree} · PPR {(selectedNode.pprScore * 100).toFixed(3)}% · label: {selectedNode.label || 'unlabeled'}
                </div>
              )}
            </div>
          </div>

          <LiveAlertTicker decisions={decisions} wsConnected={wsConnected} onSimulateEvent={handleSimulateEvent} />
        </section>

        <section style={{ marginBottom: 18 }}>
          <RingSummaryTable rings={rings} activeRingId={activeRingId} onPreviewRing={handlePreviewRing} />
        </section>

        <section className="rg-panel">
          <div className="rg-panel-header">
            <span className="rg-panel-title">Recent Scored Events</span>
            <span className="rg-mono" style={{ fontSize: 12, color: '#94a3b8' }}>{decisions.length} decision(s)</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="rg-table">
              <thead>
                <tr>
                  <th>Decision ID</th><th>Account</th><th>Device</th><th>Subnet</th><th>Amount</th><th>Score</th><th>Action</th><th>Primary Reason</th><th>Inspector</th>
                </tr>
              </thead>
              <tbody>
                {decisions.slice(0, 20).map((decision) => (
                  <tr key={decision.decisionId}>
                    <td className="rg-mono">{decision.decisionId}</td>
                    <td className="rg-mono">{decision.accountId}</td>
                    <td className="rg-mono">{decision.deviceFp}</td>
                    <td className="rg-mono">{decision.ipSubnet}</td>
                    <td className="rg-mono">${(decision.amountCents / 100).toFixed(2)}</td>
                    <td className="rg-mono">{decision.score}</td>
                    <td>
                      <span className={clsx('rg-badge', decision.action === 'block' && 'rg-badge-block', decision.action === 'challenge' && 'rg-badge-challenge', decision.action === 'allow' && 'rg-badge-allow')}>
                        {decision.action}
                      </span>
                    </td>
                    <td className="rg-mono" style={{ fontSize: 11.5 }}>{decision.reasons[0] ? decision.reasons[0].code : 'BASELINE'}</td>
                    <td><Link href={`/decisions/${decision.decisionId}`}><a className="rg-btn">Waterfall</a></Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
