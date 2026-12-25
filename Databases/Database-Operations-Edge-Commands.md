# Database Operations — Edge Commands Cheatsheet

**Rarely used but essential commands for replication, lock analysis, backup validation, and connection pressure.**

---

## **1. PostgreSQL Replication & WAL**

```sql
SELECT * FROM pg_stat_replication;
SELECT * FROM pg_stat_wal_receiver;
SELECT pg_wal_lsn_diff(pg_current_wal_lsn(), replay_lsn) AS byte_lag
FROM pg_stat_replication;
SELECT slot_name, active, restart_lsn FROM pg_replication_slots;
SELECT * FROM pg_stat_archiver;
```

```bash
pg_controldata "$PGDATA"
pg_waldump --path="$PGDATA/pg_wal" --limit=20
pg_verifybackup /path/to/basebackup
```

---

## **2. MySQL / MariaDB Replication & InnoDB**

```sql
SHOW REPLICA STATUS\G
SHOW ENGINE INNODB STATUS\G
SELECT * FROM performance_schema.data_locks;
SELECT * FROM performance_schema.replication_applier_status_by_worker;
SHOW GLOBAL STATUS LIKE 'Threads_connected';
```

---

## **3. Redis / Valkey Diagnostics**

```bash
redis-cli INFO replication
redis-cli INFO persistence
redis-cli SLOWLOG GET 20
redis-cli LATENCY DOCTOR
redis-cli MEMORY DOCTOR
redis-cli --bigkeys
redis-cli --hotkeys
```

---

## **4. MongoDB Diagnostics**

```javascript
rs.status()
db.currentOp({active: true, secs_running: {$gt: 5}})
db.serverStatus().wiredTiger.cache
db.adminCommand({getDiagnosticData: 1})
```

**Before failover:** verify replica health, replication lag, backup freshness, and fencing. Never promote a replica solely because a health endpoint is green.