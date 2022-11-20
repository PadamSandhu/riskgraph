import React from 'react';
import clsx from 'clsx';
import { ReasonContribution, RiskAction } from '../shared/types';

export interface ReasonWaterfallProps {
  score: number;
  action: RiskAction;
  reasons: ReasonContribution[];
}

export const ReasonWaterfall: React.FC<ReasonWaterfallProps> = ({
  score,
  action,
  reasons
}) => {
  let runningOffset = 0;

  return (
    <div className="rg-panel">
      <div className="rg-panel-header">
        <span className="rg-panel-title">Additive Risk Reason Waterfall</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="rg-mono" style={{ fontSize: 16, fontWeight: 700 }}>
            {score}/100
          </span>
          <span
            className={clsx(
              'rg-badge',
              action === 'block' && 'rg-badge-block',
              action === 'challenge' && 'rg-badge-challenge',
              action === 'allow' && 'rg-badge-allow'
            )}
          >
            {action}
          </span>
        </div>
      </div>

      <div className="rg-panel-body">
        {reasons.length === 0 ? (
          <div style={{ color: '#64748b', fontSize: 13 }}>
            No elevated risk drivers triggered. Baseline score 0/100.
          </div>
        ) : (
          <div>
            {reasons.map((reason) => {
              const leftPct = Math.min(100, runningOffset);
              const widthPct = Math.min(100 - leftPct, Math.max(2, reason.points));
              runningOffset += reason.points;

              return (
                <div key={reason.code} className="rg-waterfall-row">
                  <div>
                    <div className="rg-mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#0f172a' }}>
                      {reason.code}
                    </div>
                    <div style={{ fontSize: 11, color: '#475569' }}>{reason.detail}</div>
                  </div>
                  <div className="rg-waterfall-track">
                    <div
                      className="rg-waterfall-bar"
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`
                      }}
                    />
                  </div>
                  <div
                    className="rg-mono"
                    style={{ textAlign: 'right', fontWeight: 700, color: '#be123c' }}
                  >
                    +{reason.points}
                  </div>
                </div>
              );
            })}

            <div
              className="rg-waterfall-row"
              style={{ borderBottom: 'none', paddingTop: 10, fontWeight: 700 }}
            >
              <span className="rg-mono">COMPOSITE_SCORE</span>
              <div className="rg-waterfall-track">
                <div
                  className="rg-waterfall-bar"
                  style={{
                    left: '0%',
                    width: `${Math.min(100, score)}%`,
                    background:
                      action === 'block'
                        ? '#e11d48'
                        : action === 'challenge'
                        ? '#d97706'
                        : '#059669'
                  }}
                />
              </div>
              <span className="rg-mono" style={{ textAlign: 'right' }}>
                {score}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
