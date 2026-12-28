# PostgreSQL Cheatsheet

**PostgreSQL (Postgres)** — the industry-standard open-source relational database powering everything from transactional OLTP microservices to JSONB document stores and `pgvector` AI search. Mastering `psql`, indexing, `EXPLAIN ANALYZE`, connection pooling, WAL backups, and vacuum tuning is mandatory for DevOps, SRE, and Platform Engineers.

---

## **1. Daily `psql` CLI Commands & Meta-Commands**

```bash
# Connect to PostgreSQL
psql "postgresql://app_user:secret@db.internal:5432/prod_db?sslmode=require"
psql -h localhost -p 5432 -U postgres -d appdb

# Run single SQL query or file non-interactively
psql -U postgres -d appdb -c "SELECT version();"
psql -U postgres -d appdb -f migrations/001_init.sql -v ON_ERROR_STOP=1

# Export query results as CSV
psql -U postgres -d appdb -c "\copy (SELECT id, email FROM users) TO STDOUT WITH CSV HEADER" > users.csv
```

```text
Essential psql meta-commands (inside interactive session):
  \l              List all databases (+ for sizes)
  \c dbname       Connect / switch to another database
  \dt             List tables in current schema (\dt+ shows disk size)
  \d table_name   Describe table columns, indexes, constraints, and triggers
  \di+            List all indexes with sizes
  \du             List roles and permissions
  \dn             List schemas
  \df             List functions
  \x auto         Toggle expanded vertical output for wide rows
  \timing on      Show execution duration for every query
  \watch 2        Re-run the last query every 2 seconds
  \q              Quit psql
```

---

## **2. Essential SQL, JSONB & Upserts**

```sql
-- Create table with modern best practices (IDENTITY, TIMESTAMPTZ, JSONB)
CREATE TABLE orders (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     UUID NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'failed')),
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Atomic UPSERT (ON CONFLICT)
INSERT INTO feature_flags (key, enabled, updated_at)
VALUES ('new_checkout', true, now())
ON CONFLICT (key)
DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now()
RETURNING *;

-- JSONB querying & indexing
SELECT id, metadata->>'region' AS region
FROM orders
WHERE metadata @> '{"priority": "high"}'::jsonb;

CREATE INDEX CONCURRENTLY idx_orders_metadata_gin ON orders USING GIN (metadata jsonb_path_ops);
```

---

## **3. Indexing & Query Performance (`EXPLAIN ANALYZE`)**

```sql
-- Always inspect real runtime buffers & row estimates
EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
SELECT id, status, created_at
FROM orders
WHERE user_id = '550e8400-e29b-41d4-a716-446655440000'
  AND status = 'paid'
ORDER BY created_at DESC
LIMIT 20;

-- Zero-downtime index creation (NEVER omit CONCURRENTLY on live tables!)
CREATE INDEX CONCURRENTLY idx_orders_user_status_created
ON orders (user_id, status, created_at DESC);

-- Partial index (tiny, ultra-fast for hot subset of rows)
CREATE INDEX CONCURRENTLY idx_orders_pending
ON orders (created_at)
WHERE status = 'pending';

-- Covering index (enables Index-Only Scans without heap lookups)
CREATE INDEX CONCURRENTLY idx_orders_user_cover
ON orders (user_id) INCLUDE (status, amount_cents);
```

| Index Type | Best For | Example |
| --- | --- | --- |
| **B-Tree** (default) | Equality, ranges, sorting, `ORDER BY`, `LIKE 'abc%'` | `(user_id, created_at DESC)` |
| **GIN** | `JSONB`, arrays, full-text search (`tsvector`) | `USING GIN (metadata jsonb_path_ops)` |
| **GiST** | Geospatial (PostGIS), range types, nearest-neighbor | `USING GIST (location)` |
| **BRIN** | Huge append-only time-series / log tables | `USING BRIN (created_at)` |
| **HNSW / IVFFlat** (`pgvector`) | AI embeddings & semantic vector similarity | `USING hnsw (embedding vector_cosine_ops)` |

---

## **4. Live Diagnostics, Locks & `pg_stat_statements`**

```sql
-- Active queries & long-running transactions
SELECT pid, usename, state, now() - query_start AS duration, wait_event_type, left(query, 100) AS sql
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY duration DESC;

-- Find blocking locks (who is blocking whom)
SELECT
  blocked.pid AS blocked_pid,
  blocker.pid AS blocker_pid,
  now() - blocked.query_start AS wait_time,
  left(blocker.query, 80) AS blocker_sql
FROM pg_stat_activity blocked
JOIN pg_stat_activity blocker ON blocker.pid = ANY(pg_blocking_pids(blocked.pid));

-- Cancel a runaway query gracefully, or terminate the backend connection
SELECT pg_cancel_backend(12345);
SELECT pg_terminate_backend(12345);

-- Top 10 slowest queries by total time (requires pg_stat_statements extension)
SELECT calls, round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2) AS avg_ms, left(query, 90) AS sql
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 10;

-- Table & index bloat / cache hit ratio (aim for > 99% in OLTP)
SELECT round(100.0 * sum(heap_blks_hit) / NULLIF(sum(heap_blks_hit + heap_blks_read), 0), 2) AS cache_hit_pct
FROM pg_statio_user_tables;
```

---

## **5. Backups, Restore & Point-in-Time Recovery (PITR)**

```bash
# Logical backup (custom compressed format — supports parallel restore)
pg_dump -h db.internal -U backup_user -Fc -Z 6 -f prod_$(date +%F).dump prod_db

# Parallel directory dump for large databases
pg_dump -h db.internal -U backup_user -Fd -j 4 -f dump_dir/ prod_db

# Parallel restore into target database
pg_restore -h target.internal -U postgres -d prod_db -j 4 --clean --if-exists prod_2026-05-14.dump

# Physical base backup for streaming replication or PITR
pg_basebackup -h primary.internal -U replicator -D /var/lib/postgresql/data -Fp -Xs -P -R
```

```ini
# postgresql.conf — WAL archiving for PITR (e.g., with pgBackRest / WAL-G / Barman)
wal_level = replica
archive_mode = on
archive_command = 'wal-g wal-push %p'
max_wal_senders = 10
wal_keep_size = 2GB
```

---

## **6. Connection Pooling (PgBouncer) & Memory Tuning**

PostgreSQL spawns one OS process per client connection. Direct serverless or microservice traffic without pooling quickly exhausts RAM and causes context-switch storms.

```ini
# pgbouncer.ini — transaction pooling for microservices & serverless
[databases]
prod_db = host=10.0.1.20 port=5432 dbname=prod_db

[pgbouncer]
listen_addr = 0.0.0.0
listen_port = 6432
auth_type = scram-sha-256
pool_mode = transaction          # Releases server conn after each transaction
max_client_conn = 5000           # Many app clients
default_pool_size = 50           # Small, fast pool of actual Postgres backends
server_idle_timeout = 300
```

```ini
# postgresql.conf — starter tuning for a dedicated 32 GB RAM / 8 vCPU NVMe host
shared_buffers = 8GB                 # ~25% of total RAM
effective_cache_size = 24GB          # ~75% of total RAM (planner hint)
work_mem = 32MB                      # Per sort/hash op — keep modest under high concurrency
maintenance_work_mem = 1GB           # Speeds up VACUUM and CREATE INDEX
max_connections = 200                # Keep low; use PgBouncer in front
random_page_cost = 1.1               # SSD / NVMe storage (default 4.0 is for spinning HDD)
checkpoint_completion_target = 0.9
```

---

## **7. Streaming Replication & High Availability**

```sql
-- Run on primary: inspect replica lag in bytes and seconds
SELECT client_addr, application_name, state, sync_state,
       pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS lag_bytes,
       replay_lag
FROM pg_stat_replication;

-- Run on replica: check if currently in recovery mode
SELECT pg_is_in_recovery();
```

- For Kubernetes-native PostgreSQL HA with automated failover, WAL archiving, and rolling upgrades, see the [CloudNativePG (Postgres on K8s)](/Kubernetes/CloudNativePG-Postgres-on-K8s) cheatsheet.
- For VM-based HA, use **Patroni + etcd + HAProxy**.

---

## **8. Vacuum, Autovacuum & `pgvector`**

```sql
-- Inspect dead tuples & last autovacuum timestamps
SELECT relname, n_live_tup, n_dead_tup, last_autovacuum, last_autoanalyze
FROM pg_stat_user_tables
ORDER BY n_dead_tup DESC
LIMIT 15;

-- Check transaction ID (XID) wraparound age (alert before 1.5B; hard stop at 2B)
SELECT datname, age(datfrozenxid) AS xid_age
FROM pg_database
ORDER BY xid_age DESC;

-- pgvector semantic similarity search
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE docs (id BIGSERIAL PRIMARY KEY, content TEXT, embedding VECTOR(1536));
CREATE INDEX ON docs USING hnsw (embedding vector_cosine_ops);
SELECT id, content FROM docs ORDER BY embedding <=> '[0.01, -0.04, ...]' LIMIT 5;
```

---

## **9. Gotchas — Read Before You Ship**

| Gotcha | What happens | The fix |
| --- | --- | --- |
| `CREATE INDEX` without `CONCURRENTLY` | Takes a `SHARE` lock that blocks all writes until index finishes | Always use `CREATE INDEX CONCURRENTLY` in production |
| `ALTER TABLE ADD COLUMN` with non-constant default (old PG) or `SET NOT NULL` | Full table rewrite + `ACCESS EXCLUSIVE` lock | Add `CHECK (col IS NOT NULL) NOT VALID`, `VALIDATE CONSTRAINT`, then `SET NOT NULL` |
| Long-running `idle in transaction` sessions | Blocks `VACUUM` from reclaiming dead tuples, causing severe bloat | Set `idle_in_transaction_session_timeout = '60s'` |
| Missing connection pooler | 1,000+ connections eat gigabytes of RAM and tank throughput | Put **PgBouncer** or **RDS Proxy / Supavisor** in front of Postgres |
| Using `OFFSET 100000` for pagination | Postgres scans and discards 100k rows on every request | Use keyset (cursor) pagination: `WHERE (created_at, id) < ($1, $2)` |
| `VACUUM FULL` on a live table | Locks the entire table exclusively (`ACCESS EXCLUSIVE`) and doubles disk usage | Use `pg_repack` for online bloat removal |


## **10. Hidden, Rare & PostgreSQL SRE Commands**

```sql
-- Find exact blocking PID tree causing hung deploys or locked tables
SELECT blocked.pid AS blocked_pid, blocked.query AS blocked_query,
       blocking.pid AS blocking_pid, blocking.state AS blocker_state,
       now() - blocking.query_start AS blocker_age,
       blocking.query AS blocking_query
FROM pg_locks bl
JOIN pg_stat_activity blocked ON bl.pid = blocked.pid
JOIN pg_locks kl ON kl.locktype = bl.locktype
  AND kl.relation = bl.relation AND kl.pid <> bl.pid
JOIN pg_stat_activity blocking ON kl.pid = blocking.pid
WHERE NOT bl.granted;

-- Spot table bloat & vacuum starvation (dead tuples + xid wraparound check)
SELECT relname, n_live_tup, n_dead_tup,
       round(100.0 * n_dead_tup
         / NULLIF(n_live_tup + n_dead_tup, 0), 1) AS dead_pct,
       last_autovacuum
FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 15;

-- Check oldest transaction & TXID wraparound danger BEFORE emergency shutdown
SELECT datname, age(datfrozenxid) AS xid_age FROM pg_database ORDER BY xid_age DESC;

-- Full query execution forensics including actual buffer cache hits vs disk reads
EXPLAIN (ANALYZE, BUFFERS, VERBOSE, SETTINGS)
SELECT * FROM orders WHERE user_id = 42;
```

```bash
# CLI power commands for backup, WAL forensics & live polling
# live refresh connection states every 2 seconds
watch -n 2 "psql -c 'SELECT state, count(*) FROM pg_stat_activity GROUP BY 1;'"
# compressed custom format (supports parallel selective restore!)
pg_dump -Fc -Z 6 -f prod.dump "$DATABASE_URL"
# parallel 4-worker restore (massive speedup on large DBs)
pg_restore -j 4 -d "$TARGET_URL" prod.dump
# inspect raw WAL records to diagnose sudden replication/disk spikes
pg_waldump /var/lib/postgresql/data/pg_wal/000000010000000000000001 | head -30
```

---

## **Learning Resources**

* 🔗 [Official PostgreSQL Documentation](https://www.postgresql.org/docs/current/)
* 🛠️ [PGTune — Configuration Calculator](https://pgtune.leopard.in.ua/)
* 📖 [Use The Index, Luke — SQL Indexing Guide](https://use-the-index-luke.com/)
* 📦 [PgBouncer Documentation](https://www.pgbouncer.org/config.html)
