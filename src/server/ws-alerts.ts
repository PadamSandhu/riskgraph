import { IncomingMessage } from 'http';
import { Socket } from 'net';
import { URL } from 'url';
import WebSocket from 'ws';
import { AlertBroadcast } from '../shared/types';

interface ClientMeta {
  minScore: number;
}

export class AlertHub {
  private wss: WebSocket.Server;
  private clients: Map<WebSocket, ClientMeta>;

  constructor() {
    this.wss = new WebSocket.Server({ noServer: true });
    this.clients = new Map<WebSocket, ClientMeta>();

    this.wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
      const parsed = new URL(req.url || '/ws/alerts', 'http://localhost');
      const minScoreRaw = parsed.searchParams.get('minScore');
      const minScore = minScoreRaw ? Math.max(0, Number(minScoreRaw) || 0) : 0;
      this.clients.set(socket, { minScore });

      socket.on('close', () => {
        this.clients.delete(socket);
      });
      socket.on('error', () => {
        this.clients.delete(socket);
      });
    });
  }

  handleUpgrade(request: IncomingMessage, socket: Socket, head: Buffer): void {
    const parsed = new URL(request.url || '/', 'http://localhost');
    if (parsed.pathname !== '/ws/alerts') {
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(request, socket, head, (wsClient: WebSocket) => {
      this.wss.emit('connection', wsClient, request);
    });
  }

  broadcast(payload: AlertBroadcast): number {
    const serialized = JSON.stringify(payload);
    let sentCount = 0;

    for (const [client, meta] of this.clients.entries()) {
      if (client.readyState !== WebSocket.OPEN) {
        continue;
      }
      if (
        payload.type === 'risk_alert' &&
        payload.decision &&
        payload.decision.score < meta.minScore
      ) {
        continue;
      }
      client.send(serialized);
      sentCount += 1;
    }
    return sentCount;
  }

  getClientCount(): number {
    return this.clients.size;
  }

  close(): Promise<void> {
    return new Promise((resolve) => {
      for (const client of this.clients.keys()) {
        try {
          client.terminate();
        } catch (_err) {
        }
      }
      this.clients.clear();
      this.wss.close(() => resolve());
    });
  }
}
