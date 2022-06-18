import { IncomingMessage } from 'http';
import { Socket } from 'net';
import fastify, { FastifyInstance } from 'fastify';
import { LabelKind, RiskAction, RiskEventInput } from '../shared/types';
import { RiskEngine } from './engine';
import { RiskStore } from './store';
import { AlertHub } from './ws-alerts';

export interface AppContext {
  app: FastifyInstance;
  store: RiskStore;
  engine: RiskEngine;
  alertHub: AlertHub;
}

export interface CreateAppOptions {
  dbPath?: string;
  alertThreshold?: number;
}

export async function createApp(options: CreateAppOptions = {}): Promise<AppContext> {
  const store = await RiskStore.create(options.dbPath);
  const engine = new RiskEngine(store);
  engine.initialize();

  const alertHub = new AlertHub();
  const alertThreshold =
    typeof options.alertThreshold === 'number' ? options.alertThreshold : 40;

  const app = fastify({ logger: false });

  app.server.on('upgrade', (request: IncomingMessage, socket: Socket, head: Buffer) => {
    alertHub.handleUpgrade(request, socket, head);
  });

  app.addHook('onSend', async (_request, reply) => {
    reply.header('Access-Control-Allow-Origin', '*');
    reply.header('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    reply.header('Access-Control-Allow-Headers', 'Content-Type');
  });

  app.options('/*', async (_request, reply) => {
    return reply.code(204).send();
  });

  app.get('/api/health', async () => {
    return {
      status: 'ok',
      service: 'riskgraph',
      wsClients: alertHub.getClientCount(),
      stats: engine.getStats()
    };
  });

  app.post('/api/v1/events/score', async (request, reply) => {
    const body = request.body as Partial<RiskEventInput> | undefined;
    if (
      !body ||
      !body.accountId ||
      !body.cardHash ||
      !body.deviceFp ||
      !body.ipAddress ||
      !body.emailDomain ||
      typeof body.amountCents !== 'number'
    ) {
      return reply.code(400).send({
        error:
          'Missing required fields: accountId, cardHash, deviceFp, ipAddress, emailDomain, amountCents'
      });
    }

    const result = engine.scoreEvent(body as RiskEventInput);
    if (result.decision.score >= alertThreshold) {
      alertHub.broadcast({
        type: 'risk_alert',
        timestampMs: Date.now(),
        decision: result.decision
      });
    }
    return reply.code(200).send(result);
  });

  app.post('/api/v1/labels', async (request, reply) => {
    const body = request.body as
      | { entityId?: string; label?: LabelKind; source?: string; notes?: string }
      | undefined;
    if (!body || !body.entityId || (body.label !== 'fraud' && body.label !== 'legit')) {
      return reply.code(400).send({
        error: 'Expected entityId and label ("fraud" | "legit")'
      });
    }

    try {
      const outcome = engine.applyLabel(
        body.entityId,
        body.label,
        body.source || 'api',
        body.notes || ''
      );
      alertHub.broadcast({
        type: 'ppr_update',
        timestampMs: Date.now(),
        affectedRingIds: outcome.affectedRings.map((ring) => ring.ringId)
      });
      return reply.code(200).send({
        label: outcome.labelRecord,
        ppr: {
          iterations: outcome.ppr.iterations,
          residual: outcome.ppr.residual,
          totalMass: outcome.ppr.totalMass,
          seedIds: outcome.ppr.seedIds
        },
        affectedRings: outcome.affectedRings
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Label error';
      return reply.code(404).send({ error: message });
    }
  });

  app.get('/api/v1/rings', async () => {
    return { rings: engine.getRings() };
  });

  app.get('/api/v1/rings/:ringId/subgraph', async (request, reply) => {
    const params = request.params as { ringId: string };
    const subgraph = engine.getRingSubgraph(params.ringId);
    if (!subgraph) {
      return reply.code(404).send({ error: `Ring not found: ${params.ringId}` });
    }
    return subgraph;
  });

  app.get('/api/v1/decisions', async (request) => {
    const query = request.query as { limit?: string; action?: RiskAction };
    const limit = query.limit ? Math.min(200, Math.max(1, Number(query.limit) || 50)) : 50;
    const action =
      query.action === 'allow' || query.action === 'challenge' || query.action === 'block'
        ? query.action
        : undefined;
    return { decisions: engine.getDecisions(limit, action) };
  });

  app.get('/api/v1/decisions/:decisionId', async (request, reply) => {
    const params = request.params as { decisionId: string };
    const decision = engine.getDecisionById(params.decisionId);
    if (!decision) {
      return reply.code(404).send({ error: `Decision not found: ${params.decisionId}` });
    }
    const subgraph = engine.getDecisionSubgraph(decision);
    return { decision, subgraph };
  });

  app.post('/api/v1/model/retrain', async () => {
    const trained = engine.retrainModel();
    alertHub.broadcast({
      type: 'model_retrained',
      timestampMs: trained.trainedAtMs,
      sampleCount: trained.trainedOnCount
    });
    return {
      status: 'retrained',
      trainedOnCount: trained.trainedOnCount,
      trainedAtMs: trained.trainedAtMs
    };
  });

  app.addHook('onClose', async () => {
    await alertHub.close();
    store.close();
  });

  return { app, store, engine, alertHub };
}
