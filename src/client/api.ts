import {
  AlertBroadcast,
  EngineStats,
  LabelKind,
  RiskAction,
  RiskDecision,
  RiskEventInput,
  SubgraphPayload,
  SybilRing
} from '../shared/types';

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return process.env.NEXT_PUBLIC_RISKGRAPH_API_URL || '';
  }
  return process.env.NEXT_PUBLIC_RISKGRAPH_API_URL || 'http://127.0.0.1:4100';
}

export function getWsUrl(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  const explicit = process.env.NEXT_PUBLIC_RISKGRAPH_WS_URL;
  if (explicit) {
    return explicit;
  }
  const api = process.env.NEXT_PUBLIC_RISKGRAPH_API_URL;
  if (api) {
    return api.replace(/^http/, 'ws') + '/ws/alerts';
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.hostname}:4100/ws/alerts`;
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init && init.headers ? init.headers : {})
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

export async function fetchHealth(): Promise<{
  status: string;
  wsClients: number;
  stats: EngineStats;
}> {
  return requestJson('/api/health');
}

export async function fetchRings(): Promise<SybilRing[]> {
  const data = await requestJson<{ rings: SybilRing[] }>('/api/v1/rings');
  return data.rings;
}

export async function fetchRingSubgraph(ringId: string): Promise<SubgraphPayload> {
  return requestJson(`/api/v1/rings/${encodeURIComponent(ringId)}/subgraph`);
}

export async function fetchDecisions(
  limit = 40,
  action?: RiskAction
): Promise<RiskDecision[]> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (action) {
    query.set('action', action);
  }
  const data = await requestJson<{ decisions: RiskDecision[] }>(
    `/api/v1/decisions?${query.toString()}`
  );
  return data.decisions;
}

export async function fetchDecisionDetail(decisionId: string): Promise<{
  decision: RiskDecision;
  subgraph: {
    nodes: SubgraphPayload['nodes'];
    edges: SubgraphPayload['edges'];
  };
}> {
  return requestJson(`/api/v1/decisions/${encodeURIComponent(decisionId)}`);
}

export async function scoreEventRequest(
  payload: RiskEventInput
): Promise<{ decision: RiskDecision; ring: SybilRing | null }> {
  return requestJson('/api/v1/events/score', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function submitLabelRequest(
  entityId: string,
  label: LabelKind,
  notes = ''
): Promise<{
  affectedRings: SybilRing[];
  ppr: { iterations: number; residual: number; seedIds: string[] };
}> {
  return requestJson('/api/v1/labels', {
    method: 'POST',
    body: JSON.stringify({ entityId, label, source: 'analyst_ui', notes })
  });
}

export async function retrainModelRequest(): Promise<{
  status: string;
  trainedOnCount: number;
  trainedAtMs: number;
}> {
  return requestJson('/api/v1/model/retrain', {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export function subscribeAlertStream(
  onMessage: (event: AlertBroadcast) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  if (typeof window === 'undefined' || typeof WebSocket === 'undefined') {
    return () => {};
  }
  const url = getWsUrl();
  if (!url) {
    return () => {};
  }
  const ws = new WebSocket(url);
  ws.onopen = () => {
    if (onStatus) onStatus(true);
  };
  ws.onclose = () => {
    if (onStatus) onStatus(false);
  };
  ws.onerror = () => {
    if (onStatus) onStatus(false);
  };
  ws.onmessage = (evt) => {
    try {
      const parsed = JSON.parse(String(evt.data)) as AlertBroadcast;
      onMessage(parsed);
    } catch (_err) {
    }
  };
  return () => {
    ws.close();
  };
}
