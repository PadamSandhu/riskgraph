# riskgraph

A Fastify backend and Next.js web interface for scoring payment events across accounts that share cards, devices, IP subnets, or email domains. Shared identifiers are grouped into clusters and scored from 0 to 100; when an analyst marks an entity as confirmed fraud on `/api/v1/labels`, scores are updated across nearby nodes with Personalized PageRank (alongside an Isolation Forest check on recent event rates) and pushed over WebSockets.

## Quick Start

```bash
npm install --no-package-lock
npm run dev:server
```

Start the Next.js interface in a second terminal:

```bash
npm run dev:web
```

## HTTP Routes

- `GET /api/health`
- `POST /api/v1/events/score`
- `POST /api/v1/labels`
- `GET /api/v1/rings` / `GET /api/v1/rings/:id/subgraph`
- `GET /api/v1/decisions` / `GET /api/v1/decisions/:id`
- `POST /api/v1/model/retrain`
- `WS /ws/alerts`

## Tests

```bash
npm run typecheck
npm test
```

## License

MIT
