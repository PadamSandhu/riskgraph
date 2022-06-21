import { seedSyntheticCorpus } from '../../scripts/seed-rings';
import { createApp } from './app';

async function start(): Promise<void> {
  const port = Number(process.env.PORT || 4100);
  const host = process.env.HOST || '0.0.0.0';
  const dbPath = process.env.RISKGRAPH_DB_PATH || './riskgraph.db';

  const { app, engine } = await createApp({ dbPath });
  if (engine.getStats().decisionCount === 0 && process.env.RISKGRAPH_AUTO_SEED !== 'false') {
    seedSyntheticCorpus(engine);
  }

  const address = await app.listen(port, host);
  process.stdout.write(`riskgraph server listening on ${address}\n`);

  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

if (require.main === module) {
  start().catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`);
    process.exit(1);
  });
}
