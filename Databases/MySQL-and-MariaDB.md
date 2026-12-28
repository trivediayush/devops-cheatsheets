# MySQL & MariaDB

The workhorse open-source relational database powering LAMP stacks, WordPress, e-commerce, and high-throughput OLTP systems (MySQL 8.0 / 8.4 LTS and MariaDB 10.11 / 11.4 LTS).

---

## Quick Connection & Daily CLI

```bash
# Connect via TCP or local Unix socket
mysql -h db.internal -P 3306 -u app_user -p app_prod
mysql --defaults-extra-file=~/.my.cnf app_prod        # Passwordless via 0600 config file

# Run a one-liner query and output tab-separated or vertical
mysql -u root -p -e "SHOW GLOBAL STATUS LIKE 'Threads_connected';"
mysql -u root -p -N -B -e "SELECT schema_name FROM information_schema.schemata;"

# Inspect server version, engine, and uptime
mysqladmin -u root -p status
mysqladmin -u root -p extended-status | grep -E "Threads_running|Queries|Slow_queries"
```

### Essential Interactive Commands

| Command | Purpose |
| :--- | :--- |
| `SHOW DATABASES;` | List all schemas |
| `USE app_prod;` | Switch active schema |
| `SHOW TABLES;` | List tables in active schema |
| `SHOW CREATE TABLE orders\G` | Full DDL including indexes, engine, charset |
| `DESCRIBE orders;` | Column names, types, nullability, keys |
| `SHOW INDEX FROM orders;` | All indexes & cardinality on a table |
| `SHOW FULL PROCESSLIST;` | Active connections, states, and running SQL |
| `KILL QUERY 4821;` | Cancel query without dropping connection (`KILL 4821;` drops it) |
| `SHOW ENGINE INNODB STATUS\G` | Deadlocks, buffer pool, semaphore waits, history list length |
| `SELECT VERSION(), @@innodb_version, @@read_only;` | Verify version and replica read-only status |

---

## Users, Grants & Authentication

MySQL 8.0+ defaults to `caching_sha2_password` (requires TLS or RSA public key exchange); MariaDB supports `unix_socket` for local root auth.

```sql
-- Create least-privilege app user restricted to app subnet
CREATE USER 'app_rw'@'10.20.%' IDENTIFIED BY 'StrongRandomPass!2026';
GRANT SELECT, INSERT, UPDATE, DELETE ON app_prod.* TO 'app_rw'@'10.20.%';

-- Create read-only analytics / replica monitoring user
CREATE USER 'metrics'@'10.20.%' IDENTIFIED BY 'MetricsPass!2026';
GRANT PROCESS, REPLICATION CLIENT, SELECT ON performance_schema.* TO 'metrics'@'10.20.%';

-- Inspect & revoke grants
SHOW GRANTS FOR 'app_rw'@'10.20.%';
REVOKE DELETE ON app_prod.* FROM 'app_rw'@'10.20.%';

-- Force TLS for a user
ALTER USER 'app_rw'@'10.20.%' REQUIRE SSL;
```

---

## Schema, UTF-8 & InnoDB Indexing

Always use `utf8mb4` (real 4-byte UTF-8 including emojis) and InnoDB (`ENGINE=InnoDB`).

```sql
CREATE TABLE orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id INT UNSIGNED NOT NULL,
  status ENUM('pending', 'paid', 'shipped', 'cancelled') NOT NULL DEFAULT 'pending',
  total_cents INT UNSIGNED NOT NULL,
  metadata JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_tenant_status_created (tenant_id, status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Online DDL without blocking reads/writes (InnoDB)
ALTER TABLE orders
  ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'USD',
  ALGORITHM=INSTANT;

ALTER TABLE orders
  ADD INDEX idx_created_at (created_at),
  ALGORITHM=INPLACE, LOCK=NONE;
```

### Query Plan Analysis (`EXPLAIN`)

```sql
-- Traditional plan
EXPLAIN SELECT id, total_cents FROM orders WHERE tenant_id = 42 AND status = 'paid' ORDER BY created_at DESC LIMIT 20;

-- Actual execution timing & row counts (MySQL 8.0.18+)
EXPLAIN ANALYZE SELECT id, total_cents FROM orders WHERE tenant_id = 42 AND status = 'paid' ORDER BY created_at DESC LIMIT 20;
```

| `EXPLAIN` Column | Healthy | Warning Sign |
| :--- | :--- | :--- |
| `type` | `const`, `eq_ref`, `ref`, `range` | `index` (full index scan), `ALL` (full table scan) |
| `key` | Expected composite index | `NULL` (no index used) |
| `rows` | Small fraction of table | Close to full table row count |
| `Extra` | `Using index` (covering index) | `Using filesort`, `Using temporary` on large sets |

---

## InnoDB Tuning (`my.cnf`)

Core production settings in `/etc/mysql/mysql.conf.d/mysqld.cnf` (or `/etc/my.cnf.d/server.cnf` for MariaDB):

```ini
[mysqld]
# Memory — 60%–75% of dedicated DB host RAM
innodb_buffer_pool_size = 12G
innodb_buffer_pool_instances = 8

# Redo log (MySQL 8.0.30+ replaces innodb_log_file_size)
innodb_redo_log_capacity = 2G

# Durability — 1 = full ACID (flush per commit); 2 = flush OS cache/sec (faster, 1s risk on power loss)
innodb_flush_log_at_trx_commit = 1
sync_binlog = 1
innodb_flush_method = O_DIRECT

# Connections & tables
max_connections = 400
table_open_cache = 4000
tmp_table_size = 64M
max_heap_table_size = 64M

# Observability
slow_query_log = ON
slow_query_log_file = /var/log/mysql/slow.log
long_query_time = 0.5
log_queries_not_using_indexes = OFF
```

---

## Live Diagnostics & Lock Troubleshooting

```sql
-- Find long-running queries (> 5s)
SELECT id, user, host, db, command, time, state, LEFT(info, 120) AS query
FROM information_schema.processlist
WHERE command != 'Sleep' AND time > 5
ORDER BY time DESC;

-- Find lock waits & blocking transactions (MySQL 8.0+ performance_schema)
SELECT
  r.trx_id AS waiting_trx_id,
  r.trx_mysql_thread_id AS waiting_thread,
  LEFT(r.trx_query, 100) AS waiting_query,
  b.trx_id AS blocking_trx_id,
  b.trx_mysql_thread_id AS blocking_thread,
  LEFT(b.trx_query, 100) AS blocking_query
FROM performance_schema.data_lock_waits w
JOIN information_schema.innodb_trx b ON b.trx_id = w.blocking_engine_transaction_id
JOIN information_schema.innodb_trx r ON r.trx_id = w.requesting_engine_transaction_id;

-- Top 10 slowest normalized queries (Performance Schema digest)
SELECT
  SCHEMA_NAME,
  LEFT(DIGEST_TEXT, 100) AS query_sample,
  COUNT_STAR AS exec_count,
  ROUND(SUM_TIMER_WAIT / 1e12, 2) AS total_sec,
  ROUND(AVG_TIMER_WAIT / 1e9, 2) AS avg_ms
FROM performance_schema.events_statements_summary_by_digest
WHERE SCHEMA_NAME IS NOT NULL
ORDER BY SUM_TIMER_WAIT DESC
LIMIT 10;

-- Check InnoDB Buffer Pool hit ratio (target > 99%)
SELECT
  ROUND((1 - (
    (SELECT variable_value FROM performance_schema.global_status WHERE variable_name = 'Innodb_buffer_pool_reads') /
    NULLIF((SELECT variable_value FROM performance_schema.global_status WHERE variable_name = 'Innodb_buffer_pool_read_requests'), 0)
  )) * 100, 3) AS buffer_pool_hit_pct;
```

```bash
# Summarize slow query log with pt-query-digest (Percona Toolkit)
pt-query-digest /var/log/mysql/slow.log | head -n 80
```

---

## Backups & Point-in-Time Recovery (PITR)

| Tool | Backup Type | Best For |
| :--- | :--- | :--- |
| `mysqldump` | Logical SQL (single-threaded) | Small DBs (< 10 GB), schema exports, portable dumps |
| `mydumper` / `myloader` | Logical SQL (parallel multi-threaded) | Medium DBs (10–200 GB), fast parallel restores |
| Percona XtraBackup / `mariadb-backup` | Physical hot InnoDB backup | Large production DBs (> 50 GB), fast restore & replica seeding |

```bash
# Consistent, non-blocking logical backup (InnoDB)
mysqldump --single-transaction --quick --routines --triggers --events \
  --set-gtid-purged=OFF -u backup -p app_prod | zstd > app_prod_$(date +%F).sql.zst

# Restore compressed dump
zstd -dc app_prod_2026-05-01.sql.zst | mysql -u root -p app_prod

# Hot physical backup with Percona XtraBackup
xtrabackup --backup --target-dir=/backups/base_$(date +%F)
xtrabackup --prepare --target-dir=/backups/base_$(date +%F)

# Replay binary logs for Point-in-Time Recovery (PITR)
mysqlbinlog --start-datetime="2026-05-01 02:00:00" \
  --stop-datetime="2026-05-01 11:42:10" \
  /var/lib/mysql/binlog.000142 | mysql -u root -p
```

---

## GTID Replication & High Availability

Modern MySQL and MariaDB replication uses **GTID (Global Transaction Identifiers)** and row-based binary logging (`binlog_format = ROW`) so replicas auto-position cleanly on failover.

```ini
# Primary & Replica shared config
server-id = 1                      # Unique integer per node
gtid_mode = ON
enforce_gtid_consistency = ON
log_bin = /var/lib/mysql/binlog
binlog_format = ROW
binlog_expire_logs_seconds = 604800 # 7 days
```

```sql
-- On replica: point to primary with GTID auto-positioning (MySQL 8.0.23+ syntax)
CHANGE REPLICATION SOURCE TO
  SOURCE_HOST='10.20.1.10',
  SOURCE_USER='repl_user',
  SOURCE_PASSWORD='ReplStrongPassword!',
  SOURCE_AUTO_POSITION=1,
  SOURCE_SSL=1;

START REPLICA;

-- Verify replication health & lag
SHOW REPLICA STATUS\G
-- Key fields: Replica_IO_Running: Yes, Replica_SQL_Running: Yes, Seconds_Behind_Source: 0

-- Enforce read-only on replicas (prevents accidental writes breaking GTID)
SET PERSIST super_read_only = ON;
```

### MySQL vs MariaDB Key Differences

| Area | MySQL 8.0 / 8.4 LTS | MariaDB 10.11 / 11.4 LTS |
| :--- | :--- | :--- |
| **JSON storage** | Native binary `JSON` type | Alias for `LONGTEXT` with JSON validation |
| **HA clustering** | InnoDB Cluster / Group Replication + MySQL Router | Galera Cluster (multi-primary synchronous) + MaxScale |
| **Replica syntax** | `CHANGE REPLICATION SOURCE TO` / `SHOW REPLICA STATUS` | `CHANGE MASTER TO` / `SHOW SLAVE STATUS` (or `REPLICA` in 10.5+) |
| **Thread pool** | Enterprise only (community uses ProxySQL) | Built-in open-source thread pool |

---

## Common Production Gotchas

- **Missing `--single-transaction` on `mysqldump`**: Locks all tables with `FLUSH TABLES WITH READ LOCK`, freezing production writes during backup.
- **`utf8` is NOT real UTF-8 in MySQL**: Legacy `utf8` (`utf8mb3`) only stores 3-byte characters and throws errors on 4-byte emojis; always specify `utf8mb4`.
- **Huge InnoDB `History list length`**: An idle transaction left open (`BEGIN;` without `COMMIT;`) prevents InnoDB purge threads from cleaning undo logs, bloating disk and degrading all queries. Check `SHOW ENGINE INNODB STATUS\G`.
- **Large `ALTER TABLE` locking production**: Verify `ALGORITHM=INSTANT` or `ALGORITHM=INPLACE, LOCK=NONE`; for older schemas or column type changes, use `gh-ost` or `pt-online-schema-change`.
- **ProxySQL for connection multiplexing**: MySQL uses one OS thread per connection; put **ProxySQL** in front of high-concurrency microservices to pool connections and split read/write traffic.


## **Hidden, Rare & MySQL / InnoDB Rescue Commands**

```bash
# Live deadlock, lock wait & binlog inspection
# dump latest deadlock graph, buffer pool hit rate & I/O threads
mysql -e "SHOW ENGINE INNODB STATUS\G"
# inspect active row/gap locks in MySQL 8+
mysql -e "SELECT * FROM performance_schema.data_locks\G"
# execute and print ACTUAL per-operator rows & timing
mysql -e "EXPLAIN ANALYZE SELECT * FROM users WHERE email='a@b.com'\G"
# decode row-based binlogs into readable SQL for point-in-time forensics
mysqlbinlog --base64-output=DECODE-ROWS -vv --start-datetime="2026-01-10 02:00:00" mysql-bin.000042 | head -80
# consistent non-blocking InnoDB dump with exact replication coordinates
mysqldump --single-transaction --routines --triggers --source-data=2 mydb > backup.sql
# rank normalized slow queries by total DB time consumed
pt-query-digest /var/log/mysql/slow.log | head -60
# preview zero-downtime ALTER TABLE via shadow table + triggers
pt-online-schema-change --alter "ADD INDEX idx_x (x)" D=mydb,t=orders --dry-run
```

---

## Learning Resources

- [MySQL 8.4 Reference Manual](https://dev.mysql.com/doc/refman/8.4/en/)
- [MariaDB Knowledge Base](https://mariadb.com/kb/en/)
- [Percona XtraBackup & Toolkit Docs](https://docs.percona.com/)
- [Use The Index, Luke — MySQL Indexing](https://use-the-index-luke.com/)
