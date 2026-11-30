# CloudNativePG (CNPG) — Production PostgreSQL on Kubernetes Cheatsheet

For years, DevOps dogma said *"never run databases on Kubernetes."* In 2026–2027, **CloudNativePG (CNCF Sandbox/Incubating)** completely flipped that playbook: by bypassing StatefulSets and managing Pods, PVCs, streaming replication, automatic failover, S3 WAL archiving (PITR), and `pgvector` AI embeddings natively via a Kubernetes Operator, CNPG delivers **RDS-grade HA PostgreSQL** at 40–60% lower cloud cost and zero vendor lock-in.

---

## 1. CloudNativePG HA Architecture

```text
Application Pods
  ├─ Writes ──► svc/app-db-rw  (auto-updated selector -> ALWAYS points to current Primary!)
  ├─ Reads  ──► svc/app-db-ro  (load-balanced across Ready Standby Replicas!)
  └─ Pooled ──► svc/app-db-pooler-rw (Declarative PgBouncer Pooler CRD)
                    │
                    ▼
CloudNativePG Operator (No Patroni / No external etcd needed — uses K8s Lease API!)
  ├─ app-db-1 (Primary Pod + dedicated NVMe PVC + WAL PVC)
  ├─ app-db-2 (Sync/Async Streaming Replica in AZ-2)
  └─ app-db-3 (Streaming Replica in AZ-3)
                    │  Continuous WAL Archiving + Base Backups
                    ▼
Object Storage (S3 / GCS / MinIO via Barman Cloud Plugin) -> Point-in-Time Recovery (PITR)
```

---

## 2. Production HA `Cluster` Manifest (With `pgvector`, S3 PITR & Telemetry)

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: payments-pg
  namespace: payments
spec:
  instances: 3
  imageName: ghcr.io/cloudnative-pg/postgresql:17.2-standard-bookworm
  primaryUpdateStrategy: unsupervised    # Rolling replica update -> controlled switchover!

  # Guarantee zero data loss across AZ failover (Quorum Sync Replication)
  minSyncReplicas: 1
  maxSyncReplicas: 1

  postgresql:
    parameters:
      max_connections: "300"
      shared_buffers: "4GB"
      effective_cache_size: "12GB"
      work_mem: "32MB"
      pg_stat_statements.max: "10000"
      pg_stat_statements.track: "all"
    shared_preload_libraries:
      - "pg_stat_statements"

  # Separate data & WAL volumes on fast NVMe StorageClass for predictable IOPS
  storage:
    storageClass: gp3-nvme-3000iops
    size: 200Gi
  walStorage:
    storageClass: gp3-nvme-3000iops
    size: 50Gi

  # Spread instances strictly across Availability Zones
  affinity:
    topologyKey: topology.kubernetes.io/zone
    enablePodAntiAffinity: true
    podAntiAffinityType: required

  resources:
    requests: { cpu: "2", memory: "8Gi" }
    limits:   { cpu: "4", memory: "16Gi" }

  # Continuous WAL archiving to S3 via IRSA / Workload Identity (zero static keys)
  backup:
    retentionPolicy: "30d"
    barmanObjectStore:
      destinationPath: "s3://acme-prod-pg-backups/payments-pg/"
      wal:
        compression: zstd
        maxParallel: 4
      data:
        compression: zstd
        jobs: 2

  # Built-in Prometheus exporter (no sidecar container needed!)
  monitoring:
    enablePodMonitor: true
```

### Declarative PgBouncer Connection Pooler + Scheduled Daily Backup

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Pooler
metadata:
  name: payments-pg-pooler-rw
  namespace: payments
spec:
  cluster:
    name: payments-pg
  instances: 2
  type: rw
  pgbouncer:
    poolMode: transaction
    parameters:
      max_client_conn: "2000"
      default_pool_size: "40"
---
apiVersion: postgresql.cnpg.io/v1
kind: ScheduledBackup
metadata:
  name: payments-pg-nightly
  namespace: payments
spec:
  schedule: "0 0 2 * * *"            # 2:00 AM UTC daily (6-field cron with seconds!)
  backupOwnerReference: self
  cluster:
    name: payments-pg
  target: prefer-standby             # Offloads backup I/O off the Primary!
```

---

## 3. Point-in-Time Recovery (PITR) & Major Version Upgrades

### Restore a New Cluster to an Exact Timestamp Before an Accidental `DROP TABLE`

```yaml
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: payments-pg-restored
  namespace: payments
spec:
  instances: 3
  bootstrap:
    recovery:
      source: payments-backup-source
      recoveryTarget:
        targetTime: "2026-04-12 14:23:45.00000+00"   # Exact second before incident!
  externalClusters:
    - name: payments-backup-source
      barmanObjectStore:
        destinationPath: "s3://acme-prod-pg-backups/payments-pg/"
        serverName: payments-pg
```

---

## 4. Essential `kubectl cnpg` Day-2 Operations CLI

```bash
# Install the official kubectl cnpg plugin
brew install plugin-cnpg   # or kubectl krew install cnpg

# Instant cluster health: primary, streaming lag, WAL archive status, backups, certificates
kubectl cnpg status payments-pg -n payments --verbose

# Trigger controlled manual switchover to a healthy replica (sub-second write pause)
kubectl cnpg promote payments-pg payments-pg-2 -n payments

# Open an interactive psql session directly on the current Primary
kubectl cnpg psql payments-pg -n payments

# Trigger an on-demand immediate base backup before a risky schema migration
kubectl cnpg backup payments-pg -n payments

# Perform live cluster-wide PostgreSQL reload after tuning parameters
kubectl cnpg reload payments-pg -n payments

# Collect a full forensic support bundle (logs, metrics, CR status) during an incident
kubectl cnpg report cluster payments-pg -n payments --logs
```

---

## 5. Production Gotchas

1. **Always use `Pooler` (PgBouncer) for Kubernetes microservices**: 100 horizontally autoscaled pods each holding 20 idle DB connections will exhaust `max_connections` and burn GBs of Postgres backend RAM. Route app traffic through `payments-pg-pooler-rw` in `transaction` mode.
2. **Test PITR restores automatically every quarter**: An untested WAL archive is not a backup. Spin up an automated weekly CI job that restores the latest S3 backup into an ephemeral namespace, runs `SELECT count(*)`, and tears it down.
3. **Avoid `hostPath` or slow network HDDs for `walStorage`**: High-write workloads stall on `fsync` latency. Put `walStorage` on dedicated low-latency NVMe / `gp3` (3000+ IOPS) and set `PodDisruptionBudget` protection (CNPG manages PDBs automatically!).
4. **Never edit managed `Cluster` pods directly**: CNPG reconciles pods directly — use `kubectl cnpg fencing on payments-pg payments-pg-1` to safely isolate a misbehaving instance for forensic inspection without breaking quorum.
