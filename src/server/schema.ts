import fs from 'fs';
import path from 'path';
import initSqlJs, { Database, SqlJsStatic } from 'sql.js';

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS events (
  event_id TEXT PRIMARY KEY,
  timestamp_ms INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  card_hash TEXT NOT NULL,
  device_fp TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  ip_subnet TEXT NOT NULL,
  email_domain TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  merchant_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_nodes (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  value TEXT NOT NULL,
  degree INTEGER NOT NULL,
  weighted_degree REAL NOT NULL,
  ppr_score REAL NOT NULL,
  label TEXT,
  first_seen_ms INTEGER NOT NULL,
  last_seen_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_edges (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  target TEXT NOT NULL,
  base_weight REAL NOT NULL,
  decayed_weight REAL NOT NULL,
  count INTEGER NOT NULL,
  first_seen_ms INTEGER NOT NULL,
  last_seen_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS fraud_labels (
  label_id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  label TEXT NOT NULL,
  source TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rings (
  ring_id TEXT PRIMARY KEY,
  pattern TEXT NOT NULL,
  node_ids_json TEXT NOT NULL,
  account_count INTEGER NOT NULL,
  device_count INTEGER NOT NULL,
  card_count INTEGER NOT NULL,
  subnet_count INTEGER NOT NULL,
  edge_count INTEGER NOT NULL,
  density REAL NOT NULL,
  max_ppr_score REAL NOT NULL,
  severity_score INTEGER NOT NULL,
  motifs_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS decisions (
  decision_id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  timestamp_ms INTEGER NOT NULL,
  account_id TEXT NOT NULL,
  card_hash TEXT NOT NULL,
  device_fp TEXT NOT NULL,
  ip_subnet TEXT NOT NULL,
  email_domain TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  score INTEGER NOT NULL,
  action TEXT NOT NULL,
  ring_id TEXT,
  ppr_risk REAL NOT NULL,
  isolation_score REAL NOT NULL,
  reasons_json TEXT NOT NULL,
  features_json TEXT NOT NULL,
  velocity_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS model_snapshots (
  id INTEGER PRIMARY KEY,
  trained_at_ms INTEGER NOT NULL,
  trained_on_count INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL
);
`;

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

function getSqlModule(): Promise<SqlJsStatic> {
  if (!sqlModulePromise) {
    const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm');
    const wasmBinary = fs.readFileSync(wasmPath);
    sqlModulePromise = initSqlJs({ wasmBinary });
  }
  return sqlModulePromise;
}

export async function openDatabase(dbPath?: string): Promise<Database> {
  const SQL = await getSqlModule();
  let db: Database;
  if (dbPath && dbPath !== ':memory:' && fs.existsSync(dbPath)) {
    const buffer = fs.readFileSync(dbPath);
    db = new SQL.Database(new Uint8Array(buffer));
  } else {
    db = new SQL.Database();
  }
  db.run(SCHEMA_SQL);
  return db;
}
