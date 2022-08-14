import React from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { SybilRing } from '../shared/types';

export interface RingSummaryTableProps {
  rings: SybilRing[];
  activeRingId?: string | null;
  onPreviewRing?: (ringId: string) => void;
}

export const RingSummaryTable: React.FC<RingSummaryTableProps> = ({
  rings,
  activeRingId = null,
  onPreviewRing
}) => {
  return (
    <div className="rg-panel">
      <div className="rg-panel-header">
        <span className="rg-panel-title">Sybil Ring Triage Queue</span>
        <span className="rg-mono" style={{ fontSize: 12, color: '#94a3b8' }}>
          {rings.length} cluster(s)
        </span>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="rg-table">
          <thead>
            <tr>
              <th>Ring ID</th>
              <th>Pattern</th>
              <th>Severity</th>
              <th>Accounts</th>
              <th>Devices</th>
              <th>Cards</th>
              <th>Subnets</th>
              <th>Max PPR</th>
              <th>Motifs</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rings.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ textAlign: 'center', color: '#94a3b8', padding: 18 }}>
                  No multi-entity Sybil rings detected.
                </td>
              </tr>
            ) : (
              rings.map((ring) => {
                const isSelected = ring.ringId === activeRingId;
                return (
                  <tr
                    key={ring.ringId}
                    style={{
                      background: isSelected ? 'rgba(56, 189, 248, 0.08)' : undefined
                    }}
                  >
                    <td className="rg-mono">{ring.ringId}</td>
                    <td>
                      <span className="rg-badge rg-badge-pattern">{ring.pattern}</span>
                    </td>
                    <td>
                      <span
                        className={clsx(
                          'rg-badge',
                          ring.severityScore >= 75
                            ? 'rg-badge-block'
                            : ring.severityScore >= 40
                            ? 'rg-badge-challenge'
                            : 'rg-badge-allow'
                        )}
                      >
                        {ring.severityScore}
                      </span>
                    </td>
                    <td className="rg-mono">{ring.accountCount}</td>
                    <td className="rg-mono">{ring.deviceCount}</td>
                    <td className="rg-mono">{ring.cardCount}</td>
                    <td className="rg-mono">{ring.subnetCount}</td>
                    <td className="rg-mono">{(ring.maxPprScore * 100).toFixed(2)}%</td>
                    <td className="rg-mono">{ring.motifs.length}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {onPreviewRing && (
                          <button
                            type="button"
                            className="rg-btn"
                            onClick={() => onPreviewRing(ring.ringId)}
                          >
                            Preview
                          </button>
                        )}
                        <Link href={`/rings/${ring.ringId}`}>
                          <a className="rg-btn">Investigate</a>
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
