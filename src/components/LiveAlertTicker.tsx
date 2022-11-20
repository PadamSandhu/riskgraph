import React, { useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { RiskDecision, RiskEventInput } from '../shared/types';

export interface LiveAlertTickerProps {
  decisions: RiskDecision[];
  wsConnected: boolean;
  onSimulateEvent?: (payload: RiskEventInput) => Promise<void>;
}

export const LiveAlertTicker: React.FC<LiveAlertTickerProps> = ({
  decisions,
  wsConnected,
  onSimulateEvent
}) => {
  const [accountId, setAccountId] = useState('acct_sybil_live1');
  const [deviceFp, setDeviceFp] = useState('dev_emu_9941');
  const [ipAddress, setIpAddress] = useState('198.51.100.21');
  const [amountCents, setAmountCents] = useState(52000);
  const [submitting, setSubmitting] = useState(false);

  const highRisk = decisions.filter((item) => item.score >= 40).slice(0, 10);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (!onSimulateEvent) return;
    setSubmitting(true);
    try {
      await onSimulateEvent({
        accountId,
        cardHash: `card_${Math.floor(Math.random() * 9000 + 1000)}`,
        deviceFp,
        ipAddress,
        emailDomain: 'fastdrop.example',
        amountCents: Number(amountCents) || 10000,
        currency: 'USD'
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rg-panel">
      <div className="rg-panel-header">
        <span className="rg-panel-title">Live Scoring & Alert Stream</span>
        <span className={clsx('rg-badge', wsConnected ? 'rg-badge-allow' : 'rg-badge-challenge')}>
          {wsConnected ? 'WS CONNECTED' : 'SNAPSHOT'}
        </span>
      </div>

      <div className="rg-panel-body">
        {onSimulateEvent && (
          <form
            onSubmit={handleSubmit}
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
              marginBottom: 14,
              paddingBottom: 12,
              borderBottom: '1px solid #e2e8f0'
            }}
          >
            <input className="rg-input" aria-label="Account ID" value={accountId} onChange={(e) => setAccountId(e.target.value)} placeholder="accountId" />
            <input className="rg-input" aria-label="Device Fingerprint" value={deviceFp} onChange={(e) => setDeviceFp(e.target.value)} placeholder="deviceFp" />
            <input className="rg-input" aria-label="IP Address" value={ipAddress} onChange={(e) => setIpAddress(e.target.value)} placeholder="ipAddress" />
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="rg-input" aria-label="Amount Cents" type="number" value={amountCents} onChange={(e) => setAmountCents(Number(e.target.value))} />
              <button type="submit" className="rg-btn" disabled={submitting}>
                {submitting ? 'Scoring...' : 'Score'}
              </button>
            </div>
          </form>
        )}

        <div className="rg-ticker-list">
          {highRisk.length === 0 ? (
            <div style={{ color: '#64748b', fontSize: 12.5 }}>No challenge or block alerts recorded yet.</div>
          ) : (
            highRisk.map((decision) => (
              <div key={decision.decisionId} className="rg-ticker-item">
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className={clsx('rg-badge', decision.action === 'block' ? 'rg-badge-block' : 'rg-badge-challenge')}>
                      {decision.action} {decision.score}
                    </span>
                    <span className="rg-mono" style={{ fontSize: 12, fontWeight: 600 }}>{decision.accountId}</span>
                  </div>
                  <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>
                    {decision.reasons[0] ? `${decision.reasons[0].code} (+${decision.reasons[0].points})` : 'RISK_ELEVATED'} · ${(decision.amountCents / 100).toFixed(2)}
                  </div>
                </div>
                <Link href={`/decisions/${decision.decisionId}`}>
                  <a className="rg-btn">Inspect</a>
                </Link>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
