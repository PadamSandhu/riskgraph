import React, { useEffect, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { fetchDecisionDetail, submitLabelRequest } from '../../client/api';
import { ForceGraphSvg } from '../../components/ForceGraphSvg';
import { ReasonWaterfall } from '../../components/ReasonWaterfall';
import { EntityEdge, EntityNode, LabelKind, RiskDecision } from '../../shared/types';

export interface DecisionDetailPageProps {
  decisionId?: string;
  initialDecision?: RiskDecision | null;
  initialSubgraph?: { nodes: EntityNode[]; edges: EntityEdge[] } | null;
}

export default function DecisionDetailPage({
  decisionId,
  initialDecision = null,
  initialSubgraph = null
}: DecisionDetailPageProps): JSX.Element {
  const router = useRouter();
  const queryId =
    router && router.query && typeof router.query.id === 'string'
      ? router.query.id
      : '';
  const activeId = decisionId || queryId;

  const [decision, setDecision] = useState<RiskDecision | null>(initialDecision);
  const [subgraph, setSubgraph] = useState<{ nodes: EntityNode[]; edges: EntityEdge[] } | null>(
    initialSubgraph
  );
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');

  async function loadDetail(targetId: string): Promise<void> {
    if (!targetId) return;
    try {
      setErrorMsg('');
      const payload = await fetchDecisionDetail(targetId);
      setDecision(payload.decision);
      setSubgraph(payload.subgraph);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to load decision ${targetId}`);
    }
  }

  useEffect(() => {
    if (!initialDecision && activeId) {
      loadDetail(activeId);
    }
  }, [activeId]);

  async function handleAccountLabel(label: LabelKind): Promise<void> {
    if (!decision) return;
    try {
      const entityId = `account:${decision.accountId}`;
      const res = await submitLabelRequest(
        entityId,
        label,
        `Decision ${decision.decisionId} analyst action`
      );
      setFeedbackMsg(
        `Labeled ${entityId} as ${label}. PPR re-propagated (${res.ppr.iterations} iterations).`
      );
      await loadDetail(decision.decisionId);
    } catch (err) {
      setFeedbackMsg(err instanceof Error ? err.message : 'Failed to apply entity label');
    }
  }

  return (
    <div className="rg-shell">
      <Head>
        <title>Decision {activeId || 'Inspector'} · RiskGraph</title>
      </Head>

      <header className="rg-topbar">
        <div className="rg-brand">
          <span className="rg-brand-mark" />
          <div>
            <div className="rg-brand-title">DECISION INSPECTOR · {activeId}</div>
            <div className="rg-brand-sub">
              Additive Feature Attribution, Velocity Z-Scores & Entity Neighborhood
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
        {!decision ? (
          <div className="rg-panel">
            <div className="rg-panel-body">
              {errorMsg || `Loading decision ${activeId}...`}
            </div>
          </div>
        ) : (
          <>
            {feedbackMsg && <div className="rg-notice">{feedbackMsg}</div>}

            <section className="rg-kpi-grid">
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Account</div>
                <div className="rg-kpi-value" style={{ fontSize: 15 }}>
                  {decision.accountId}
                </div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Amount</div>
                <div className="rg-kpi-value">
                  ${(decision.amountCents / 100).toFixed(2)}
                </div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Composite Score</div>
                <div className="rg-kpi-value" style={{ color: '#be123c' }}>
                  {decision.score}/100
                </div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">Isolation Score</div>
                <div className="rg-kpi-value">{decision.isolationScore.toFixed(3)}</div>
              </div>
              <div className="rg-kpi-card">
                <div className="rg-kpi-label">PPR Contagion</div>
                <div className="rg-kpi-value">{(decision.pprRisk * 100).toFixed(1)}%</div>
              </div>
            </section>

            <div
              style={{
                display: 'flex',
                gap: 10,
                alignItems: 'center',
                marginBottom: 16
              }}
            >
              <button
                type="button"
                className="rg-btn rg-btn-danger"
                onClick={() => handleAccountLabel('fraud')}
              >
                Confirm Fraud (Propagate PPR)
              </button>
              <button
                type="button"
                className="rg-btn rg-btn-safe"
                onClick={() => handleAccountLabel('legit')}
              >
                Mark Legitimate
              </button>
              {decision.ringId && (
                <Link href={`/rings/${decision.ringId}`}>
                  <a className="rg-btn">Inspect Ring {decision.ringId}</a>
                </Link>
              )}
            </div>

            <section className="rg-studio-grid">
              <ReasonWaterfall
                score={decision.score}
                action={decision.action}
                reasons={decision.reasons}
              />

              <div className="rg-panel">
                <div className="rg-panel-header">
                  <span className="rg-panel-title">Entity Neighborhood Graph</span>
                </div>
                <div className="rg-panel-body">
                  <ForceGraphSvg
                    nodes={subgraph ? subgraph.nodes : []}
                    edges={subgraph ? subgraph.edges : []}
                    height={360}
                  />
                </div>
              </div>
            </section>

            <section className="rg-panel">
              <div className="rg-panel-header">
                <span className="rg-panel-title">Feature Vector & Welford Velocity Telemetry</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table className="rg-table">
                  <thead>
                    <tr>
                      <th>Feature</th>
                      <th>Value</th>
                      <th>Velocity Dimension</th>
                      <th>Window Count</th>
                      <th>Welford Z-Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="rg-mono">amountLog</td>
                      <td className="rg-mono">{decision.features.amountLog}</td>
                      <td className="rg-mono">account</td>
                      <td className="rg-mono">{decision.velocity.account.windowCount}</td>
                      <td className="rg-mono">{decision.velocity.account.zScore}</td>
                    </tr>
                    <tr>
                      <td className="rg-mono">sharedAccountCount</td>
                      <td className="rg-mono">{decision.features.sharedAccountCount}</td>
                      <td className="rg-mono">ip_subnet</td>
                      <td className="rg-mono">{decision.velocity.ipSubnet.windowCount}</td>
                      <td className="rg-mono">{decision.velocity.ipSubnet.zScore}</td>
                    </tr>
                    <tr>
                      <td className="rg-mono">deviceDegree</td>
                      <td className="rg-mono">{decision.features.deviceDegree}</td>
                      <td className="rg-mono">device_fp</td>
                      <td className="rg-mono">{decision.velocity.device.windowCount}</td>
                      <td className="rg-mono">{decision.velocity.device.zScore}</td>
                    </tr>
                    <tr>
                      <td className="rg-mono">jaccardOverlap</td>
                      <td className="rg-mono">{decision.features.jaccardOverlap}</td>
                      <td className="rg-mono">card_hash</td>
                      <td className="rg-mono">{decision.velocity.card.windowCount}</td>
                      <td className="rg-mono">{decision.velocity.card.zScore}</td>
                    </tr>
                    <tr>
                      <td className="rg-mono">instrumentHopRate</td>
                      <td className="rg-mono">{decision.features.instrumentHopRate}</td>
                      <td className="rg-mono">maxPprRisk</td>
                      <td className="rg-mono" colSpan={2}>
                        {decision.features.maxPprRisk}
                      </td>
                    </tr>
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
