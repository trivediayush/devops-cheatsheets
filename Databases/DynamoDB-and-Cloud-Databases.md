# DynamoDB & Managed Cloud Databases

Serverless key-value / wide-column operations with **AWS DynamoDB** alongside a production architecture guide to industry-standard managed cloud databases (**AWS RDS / Aurora**, **Google Cloud SQL / Spanner**, **Azure Cosmos DB**, **Neon**, **PlanetScale**, and **CockroachDB**).

---

## Choosing a Managed Cloud Database

| Engine / Service | Model | Scaling Architecture | Best For |
| :--- | :--- | :--- | :--- |
| **AWS DynamoDB** | Key-Value / Document | Serverless partition-based (single-digit ms at any scale) | Predictable access patterns, sessions, shopping carts, high-RPS APIs |
| **AWS RDS / Aurora** | Relational (Postgres / MySQL) | Storage auto-scales (Aurora), up to 15 low-lag read replicas | General OLTP apps on AWS, seamless Postgres/MySQL compatibility |
| **Google Cloud SQL** | Relational (Postgres / MySQL / SQL Server) | Managed primary + HA standby + read replicas | Standard relational workloads on GCP |
| **Google Cloud Spanner** | Distributed Relational SQL | Horizontally sharded with TrueTime external consistency | Global multi-region financial/inventory systems requiring strong SQL consistency |
| **Azure Cosmos DB** | Multi-Model (NoSQL, Mongo, Cassandra, Postgres) | Turnkey multi-region active-active replication | Global Azure workloads with tunable consistency levels |
| **Neon** | Serverless PostgreSQL | Separated storage & compute, scale-to-zero, instant DB branching | Preview environments per PR, spiky SaaS workloads, modern Postgres stacks |
| **PlanetScale / Vitess** | Horizontally Sharded MySQL / Postgres | Vitess sharding, non-blocking schema deploys, branching | High-scale MySQL SaaS needing zero-downtime migrations & sharding |
| **CockroachDB** | Distributed SQL (Postgres wire) | Raft consensus across regions, survivable multi-region nodes | Active-active multi-region apps needing Postgres SQL + resilience |

---

## AWS DynamoDB Core Concepts

DynamoDB routes every item using its **Primary Key** — either a simple **Partition Key (`PK`)** or a composite **Partition Key (`PK`) + Sort Key (`SK`)**.

| Concept | What It Does | Key Limit / Rule |
| :--- | :--- | :--- |
| **Partition Key (`PK`)** | Hashes item onto an internal storage partition | Choose high cardinality (e.g., `USER#123`, `TENANT#42`) to prevent hot partitions |
| **Sort Key (`SK`)** | Orders items within the same `PK` for range queries (`begins_with`, `BETWEEN`) | Enables hierarchical keys like `ORDER#2026-05-01#901` |
| **GSI (Global Secondary Index)** | Alternate `PK` + `SK` projected asynchronously across the whole table | Up to 20 per table; eventually consistent reads only |
| **LSI (Local Secondary Index)** | Alternate `SK` sharing the same `PK` | Must be created at table creation; 10 GB max per item collection |
| **TTL (Time to Live)** | Background deletion of expired epoch-second items | Free (no WCU cost); deletion occurs within ~48 hours (filter expired items in reads if strict) |
| **DynamoDB Streams** | Ordered 24-hour changelog of item inserts/updates/deletes | Triggers Lambda, EventBridge Pipes, or OpenSearch sync |

---

## Single-Table Design Pattern

Model related entities in one table using generic `PK` / `SK` attributes so a single `Query` fetches an entire aggregate in < 10 ms without joins.

| Entity | `PK` | `SK` | `GSI1PK` | `GSI1SK` |
| :--- | :--- | :--- | :--- | :--- |
| User Profile | `USER#u_42` | `PROFILE` | `EMAIL#ava@ex.com` | `USER#u_42` |
| User's Order | `USER#u_42` | `ORDER#2026-05-01#o_99` | `STATUS#PAID` | `2026-05-01#o_99` |
| Order Item | `ORDER#o_99` | `ITEM#sku_108` | — | — |

- Fetch a user and all recent orders in **one request**: `PK = "USER#u_42"`
- Fetch a user by email via `GSI1`: `GSI1PK = "EMAIL#ava@ex.com"`
- Fetch all paid orders chronologically via `GSI1`: `GSI1PK = "STATUS#PAID"` sorted by `GSI1SK`

---

## Daily AWS CLI Commands for DynamoDB

```bash
# Create an On-Demand table with PK/SK and a GSI
aws dynamodb create-table \
  --table-name app_prod_core \
  --attribute-definitions \
    AttributeName=PK,AttributeType=S \
    AttributeName=SK,AttributeType=S \
    AttributeName=GSI1PK,AttributeType=S \
    AttributeName=GSI1SK,AttributeType=S \
  --key-schema AttributeName=PK,KeyType=HASH AttributeName=SK,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST \
  --global-secondary-indexes '[{
    "IndexName": "GSI1",
    "KeySchema": [
      {"AttributeName": "GSI1PK", "KeyType": "HASH"},
      {"AttributeName": "GSI1SK", "KeyType": "RANGE"}
    ],
    "Projection": {"ProjectionType": "ALL"}
  }]'

# Enable Point-in-Time Recovery (continuous 35-day backups) & TTL
aws dynamodb update-continuous-backups \
  --table-name app_prod_core \
  --point-in-time-recovery-specification PointInTimeRecoveryEnabled=true

aws dynamodb update-time-to-live \
  --table-name app_prod_core \
  --time-to-live-specification "Enabled=true,AttributeName=expiresAt"

# Put an item with conditional write (prevent overwrite)
aws dynamodb put-item \
  --table-name app_prod_core \
  --item '{"PK":{"S":"USER#u_42"},"SK":{"S":"PROFILE"},"name":{"S":"Ava"}}' \
  --condition-expression "attribute_not_exists(PK)"

# Query items by PK + SK prefix (NEVER use Scan in production request paths)
aws dynamodb query \
  --table-name app_prod_core \
  --key-condition-expression "PK = :pk AND begins_with(SK, :prefix)" \
  --expression-attribute-values '{":pk":{"S":"USER#u_42"},":prefix":{"S":"ORDER#"}}' \
  --scan-index-forward false \
  --limit 20

# Inspect table status, size, item count, and PITR window
aws dynamodb describe-table --table-name app_prod_core \
  --query 'Table.{Status:TableStatus,Items:ItemCount,Bytes:TableSizeBytes,Billing:BillingModeSummary.BillingMode}'
```

---

## Capacity Modes, Cost & Performance

| Mode | Pricing Model | When to Use |
| :--- | :--- | :--- |
| **On-Demand (`PAY_PER_REQUEST`)** | Per million read/write request units | Spiky, unpredictable, or new workloads; zero capacity planning |
| **Provisioned + Auto Scaling** | Fixed RCU/WCU capacity (reserved discounts available) | Steady, predictable high-throughput workloads (can be 3–5× cheaper) |
| **DAX (DynamoDB Accelerator)** | In-memory write-through cache cluster | Read-heavy microsecond latency requirements (not for strong consistency) |
| **Global Tables** | Multi-region active-active replication | Sub-50 ms global reads/writes & regional failover (last-writer-wins) |

> **Capacity math**: `1 RCU` = 1 strongly consistent read (or 2 eventually consistent reads) up to **4 KB**. `1 WCU` = 1 write up to **1 KB**. Keep items compact to cut both latency and cost.

---

## Managed Cloud SQL Quick Operations

### AWS RDS / Aurora CLI

```bash
# List clusters/instances and endpoints
aws rds describe-db-instances \
  --query 'DBInstances[*].{ID:DBInstanceIdentifier,Engine:Engine,Class:DBInstanceClass,MultiAZ:MultiAZ,Endpoint:Endpoint.Address}' \
  --output table

# Take a manual snapshot before a risky migration
aws rds create-db-snapshot \
  --db-instance-identifier prod-postgres \
  --db-snapshot-identifier prod-postgres-pre-mig-$(date +%Y%m%d)

# Generate short-lived IAM database auth token (no static passwords)
aws rds generate-db-auth-token \
  --hostname prod-postgres.abc123.us-east-1.rds.amazonaws.com \
  --port 5432 --region us-east-1 --username iam_app_user

# Trigger manual Multi-AZ failover drill
aws rds reboot-db-instance --db-instance-identifier prod-postgres --force-failover
```

### Google Cloud SQL CLI

```bash
# Inspect instances & private IP configuration
gcloud sql instances list

# Connect securely via Cloud SQL Auth Proxy (auto IAM + mTLS, no public IP needed)
cloud-sql-proxy my-project:us-central1:prod-pg --port 5432

# Run an on-demand backup before schema changes
gcloud sql backups create --instance=prod-pg --description="pre-release-v2.4"

# Clone an instance at a specific point in time (PITR drill / staging refresh)
gcloud sql instances clone prod-pg staging-pg-clone \
  --point-in-time="2026-05-01T10:15:00Z"
```

### Neon & Serverless Postgres Branching Workflow

```bash
# Create an instant copy-on-write database branch for a PR / migration test
neonctl branches create --name pr-482-billing-schema --parent main

# Retrieve pooled connection string for that branch
neonctl connection-string pr-482-billing-schema --pooled

# Clean up branch once PR merges
neonctl branches delete pr-482-billing-schema
```

---

## Common Production Gotchas

- **Using DynamoDB `Scan` on live endpoints**: `Scan` reads every item in the table, consumes massive RCU, slows down as the table grows, and triggers throttling. Always design keys/GSIs for `GetItem` or `Query`.
- **Hot partitions & GSI throttling**: Writing > 1,000 WCU/sec or reading > 3,000 RCU/sec on a single `PK` value throttles that partition even with On-Demand billing. If a GSI throttles, backpressure also throttles writes on the base table.
- **Unbounded DynamoDB item size (400 KB limit)**: Store large blobs/attachments in S3 and keep only the S3 key and metadata in DynamoDB.
- **RDS connection storms from Lambda/Serverless**: Serverless functions open hundreds of concurrent TCP connections; put **RDS Proxy** (AWS) or **PgBouncer / Supavisor** in front of Postgres/MySQL.
- **Publicly accessible cloud DBs**: Never enable public IP + `0.0.0.0/0` on RDS or Cloud SQL. Keep databases in private subnets and connect via VPC peering, PrivateLink, Cloud SQL Auth Proxy, or Tailscale/SSM bastion.
- **Skipping restore drills**: Automated snapshots and PITR only protect you if you regularly test restoring to a fresh clone and verify RTO/RPO.


## **Hidden, Rare & DynamoDB CLI Power Commands**

```bash
# Query with PartiQL, inspect capacity burn & verify PITR backups
aws dynamodb execute-statement --statement "SELECT pk, status FROM orders WHERE pk='USER#42'" \
# run SQL-like PartiQL and inspect exact RCU cost
  --return-consumed-capacity TOTAL
aws dynamodb describe-table --table-name orders \
# instant schema, billing mode & GSI health check
  --query 'Table.{Status:TableStatus,Items:ItemCount,Bytes:TableSizeBytes,Billing:BillingModeSummary.BillingMode,GSIs:GlobalSecondaryIndexes[].IndexName}'
# confirm Point-in-Time Recovery (PITR) window before migrations
aws dynamodb describe-continuous-backups --table-name orders
# verify TTL expiration is actually enabled so tables don't grow forever
aws dynamodb describe-time-to-live --table-name sessions
```

---

## Learning Resources

- [AWS DynamoDB Developer Guide](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/)
- [The DynamoDB Book & Single-Table Patterns (Alex DeBrie)](https://www.dynamodbbook.com/)
- [AWS RDS & Aurora Best Practices](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/CHAP_BestPractices.html)
- [Google Cloud SQL & Spanner Documentation](https://cloud.google.com/sql/docs)
- [Neon Serverless Postgres Docs](https://neon.tech/docs)
- [CockroachDB Architecture & Production Docs](https://www.cockroachlabs.com/docs/stable/)
