# riskgraph

Scores payments made on any combination of common cards, devices, IPv4 ranges and email domains. All such related ids form an 'entity ring', all of which will receive a score between 0 and 100. This happens as a result of posting data to `/api/v1/events/score`. Analysts label individual accounts and cards as fraudulent by posting to `/api/v1/labels`. The associated risk is then propagated around the relevant sub-graph, and an Isolation Forest also runs over the last N events. Any rings exceeding a configurable threshold will result in an alert being sent via WebSocket to `/ws/alerts`.

![RiskGraph decision waterfall and Sybil ring entity graph](./docs/demo.gif)

## Edge weighting & carrier NAT

As you would expect, other good customers who happen to be on the same IP range (for example, other customers of a large ISP) may well have increased ring scores. To mitigate this, common devices and cards are given greater weighting than being on the same `/24`.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/architecture-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./docs/architecture-light.svg">
  <img alt="RiskGraph Architecture" src="./docs/architecture-light.svg">
</picture>

## Seeding rings & running locally

Generate some initial fake 'Sybil' rings, run the Fastify app and bring up the front-end on `localhost:3000`:

```bash
npm install
npm run seed
npm run dev:server
```

```bash
npm run dev:web
```

Various endpoints exist to query for rings, view past decisions, and re-train models: `/api/v1/rings`, `/api/v1/decisions`, `POST /api/v1/model/retrain`. Run `npm run typecheck && npm test` to execute the test suite.
