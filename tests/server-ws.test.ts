import http from 'http';
import { test } from 'uvu';
import * as assert from 'uvu/assert';
import WebSocket from 'ws';
import { createApp } from '../src/server/app';
import {
  AlertBroadcast,
  PageRankResult,
  RiskDecision,
  SubgraphPayload,
  SybilRing
} from '../src/shared/types';

function httpRequest<T = Record<string, unknown>>(
  url: string,
  method: 'GET' | 'POST',
  body?: unknown
): Promise<{ status: number; data: T }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const req = http.request(
      {
        hostname: parsed.hostname,
        port: Number(parsed.port),
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: payload
          ? {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payload)
            }
          : undefined
      },
      (res) => {
        let chunks = '';
        res.on('data', (chunk) => {
          chunks += String(chunk);
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            data: (chunks ? JSON.parse(chunks) : null) as T
          });
        });
      }
    );
    req.on('error', reject);
    if (payload) {
      req.write(payload);
    }
    req.end();
  });
}

function waitForSocketMessage(
  ws: WebSocket,
  predicate: (msg: AlertBroadcast) => boolean
): Promise<AlertBroadcast> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for WebSocket message'));
    }, 3000);

    const handler = (raw: WebSocket.Data) => {
      const parsed = JSON.parse(String(raw)) as AlertBroadcast;
      if (predicate(parsed)) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(parsed);
      }
    };
    ws.on('message', handler);
  });
}

test('GET /api/health returns engine status and validates missing scoring fields', async () => {
  const { app } = await createApp({ dbPath: ':memory:' });
  const address = await app.listen(0, '127.0.0.1');
  try {
    const health = await httpRequest<{ status: string; service: string }>(`${address}/api/health`, 'GET');
    assert.is(health.status, 200);
    assert.is(health.data.status, 'ok');
    assert.is(health.data.service, 'riskgraph');

    const badScore = await httpRequest(`${address}/api/v1/events/score`, 'POST', {
      accountId: 'only_account'
    });
    assert.is(badScore.status, 400);
  } finally {
    await app.close();
  }
});

test('POST /api/v1/events/score broadcasts risk_alert over WebSocket on port 0', async () => {
  const { app } = await createApp({ dbPath: ':memory:', alertThreshold: 35 });
  const address = await app.listen(0, '127.0.0.1');
  const wsUrl = address.replace('http://', 'ws://') + '/ws/alerts';
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.on('open', () => resolve());
    ws.on('error', reject);
  });

  try {
    const cleanRes = await httpRequest<{ decision: RiskDecision }>(`${address}/api/v1/events/score`, 'POST', {
      accountId: 'acct_clean_ws',
      cardHash: 'card_clean_ws',
      deviceFp: 'dev_clean_ws',
      ipAddress: '198.18.1.55',
      emailDomain: 'copperbank.example',
      amountCents: 3500
    });
    assert.is(cleanRes.status, 200);
    assert.is(cleanRes.data.decision.action, 'allow');

    for (let i = 1; i <= 5; i += 1) {
      await httpRequest(`${address}/api/v1/events/score`, 'POST', {
        accountId: `acct_ws_ring_${i}`,
        cardHash: `card_ws_ring_${i}`,
        deviceFp: 'dev_ws_shared',
        ipAddress: '198.51.100.70',
        emailDomain: 'fastdrop.example',
        amountCents: 55000
      });
    }

    const alertPromise = waitForSocketMessage(
      ws,
      (msg) => msg.type === 'risk_alert' && Boolean(msg.decision)
    );
    const burstRes = await httpRequest<{ decision: RiskDecision }>(`${address}/api/v1/events/score`, 'POST', {
      accountId: 'acct_ws_ring_6',
      cardHash: 'card_ws_ring_6',
      deviceFp: 'dev_ws_shared',
      ipAddress: '198.51.100.70',
      emailDomain: 'fastdrop.example',
      amountCents: 79000
    });
    assert.is(burstRes.status, 200);
    assert.ok(burstRes.data.decision.score >= 35);

    const alertMsg = await alertPromise;
    assert.is(alertMsg.type, 'risk_alert');
    assert.is(alertMsg.decision && alertMsg.decision.accountId, 'acct_ws_ring_6');
  } finally {
    ws.close();
    await app.close();
  }
});

test('POST /api/v1/labels triggers PPR re-propagation and elevates ring contagion', async () => {
  const { app } = await createApp({ dbPath: ':memory:', alertThreshold: 35 });
  const address = await app.listen(0, '127.0.0.1');
  const ws = new WebSocket(address.replace('http://', 'ws://') + '/ws/alerts');
  await new Promise<void>((resolve, reject) => {
    ws.on('open', () => resolve());
    ws.on('error', reject);
  });

  try {
    for (let i = 1; i <= 4; i += 1) {
      await httpRequest(`${address}/api/v1/events/score`, 'POST', {
        accountId: `acct_lbl_${i}`,
        cardHash: `card_lbl_${i}`,
        deviceFp: 'dev_lbl_shared',
        ipAddress: '203.0.113.20',
        emailDomain: 'relay.example',
        amountCents: 44000
      });
    }

    const pprPromise = waitForSocketMessage(ws, (msg) => msg.type === 'ppr_update');
    const labelRes = await httpRequest<{ ppr: PageRankResult }>(`${address}/api/v1/labels`, 'POST', {
      entityId: 'account:acct_lbl_1',
      label: 'fraud',
      notes: 'Chargeback confirmed'
    });
    assert.is(labelRes.status, 200);
    assert.ok(labelRes.data.ppr.iterations >= 1);
    assert.ok(Math.abs(labelRes.data.ppr.totalMass - 1.0) < 1e-5);

    const pprUpdate = await pprPromise;
    assert.is(pprUpdate.type, 'ppr_update');
    assert.ok((pprUpdate.affectedRingIds || []).length >= 1);

    const postLabelRes = await httpRequest<{ decision: RiskDecision }>(`${address}/api/v1/events/score`, 'POST', {
      accountId: 'acct_lbl_5',
      cardHash: 'card_lbl_5',
      deviceFp: 'dev_lbl_shared',
      ipAddress: '203.0.113.20',
      emailDomain: 'relay.example',
      amountCents: 82000
    });
    assert.ok(postLabelRes.data.decision.pprRisk > 0.1);
    assert.ok(
      postLabelRes.data.decision.reasons.some(
        (r) => r.code === 'PAGERANK_CONTAGION_HIGH'
      )
    );
  } finally {
    ws.close();
    await app.close();
  }
});

test('GET /api/v1/rings, subgraphs, decisions, and POST /api/v1/model/retrain work end to end', async () => {
  const { app } = await createApp({ dbPath: ':memory:' });
  const address = await app.listen(0, '127.0.0.1');

  try {
    let lastDecisionId = '';
    for (let i = 1; i <= 5; i += 1) {
      const scored = await httpRequest<{ decision: RiskDecision }>(`${address}/api/v1/events/score`, 'POST', {
        accountId: `acct_api_${i}`,
        cardHash: `card_api_${i}`,
        deviceFp: 'dev_api_cluster',
        ipAddress: '198.51.100.90',
        emailDomain: 'dropmail.example',
        amountCents: 38000
      });
      lastDecisionId = scored.data.decision.decisionId;
    }

    const ringsRes = await httpRequest<{ rings: SybilRing[] }>(`${address}/api/v1/rings`, 'GET');
    assert.is(ringsRes.status, 200);
    const { rings } = ringsRes.data;
    assert.ok(rings.length >= 1);

    const subRes = await httpRequest<SubgraphPayload>(
      `${address}/api/v1/rings/${rings[0].ringId}/subgraph`,
      'GET'
    );
    assert.is(subRes.status, 200);
    const sub = subRes.data;
    assert.ok(sub.nodes.length >= 5);
    assert.ok(sub.edges.length >= 5);

    const decisionsRes = await httpRequest<{ decisions: RiskDecision[] }>(`${address}/api/v1/decisions?limit=10`, 'GET');
    assert.is(decisionsRes.status, 200);
    assert.is(decisionsRes.data.decisions.length, 5);

    const oneDecisionRes = await httpRequest<{ decision: RiskDecision }>(
      `${address}/api/v1/decisions/${lastDecisionId}`,
      'GET'
    );
    assert.is(oneDecisionRes.status, 200);
    assert.is(oneDecisionRes.data.decision.decisionId, lastDecisionId);

    const retrainRes = await httpRequest<{ status: string; trainedOnCount: number }>(`${address}/api/v1/model/retrain`, 'POST', {});
    assert.is(retrainRes.status, 200);
    assert.is(retrainRes.data.status, 'retrained');
    assert.ok(retrainRes.data.trainedOnCount >= 5);
  } finally {
    await app.close();
  }
});

test.run();
