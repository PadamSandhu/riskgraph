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

## License

MIT
