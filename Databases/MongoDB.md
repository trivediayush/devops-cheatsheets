# MongoDB

Document-oriented NoSQL database storing flexible JSON-like **BSON** documents across collections, built for horizontal sharding, high availability via replica sets, and fast schema iteration (MongoDB 7.0 / 8.0 & Atlas).

---

## Quick Connection & `mongosh` Daily Commands

```bash
# Connect to local instance, replica set, or Atlas SRV URI
mongosh "mongodb://localhost:27017/app_prod"
mongosh "mongodb://app_user@db1.internal:27017,db2.internal:27017/app_prod?replicaSet=rs0&tls=true"
mongosh "mongodb+srv://cluster0.abcde.mongodb.net/app_prod" --username app_user

# Run one-liner script non-interactively
mongosh "mongodb://localhost:27017/app_prod" --quiet --eval "db.orders.estimatedDocumentCount()"
```

### Interactive Shell Helpers

| Command | Purpose |
| :--- | :--- |
| `show dbs` | List databases with storage size |
| `use app_prod` | Switch database context |
| `show collections` | List collections and views |
| `db.orders.stats()` | Storage, index size, avg document size |
| `db.orders.getIndexes()` | List all indexes on a collection |
| `db.serverStatus()` | Connections, WiredTiger cache, opcounters |
| `db.currentOp({ active: true, secs_running: { $gt: 3 } })` | Find active slow operations |
| `db.killOp(48219)` | Kill a runaway operation by `opid` |
| `rs.status()` | Replica set member roles, health, and lag |
| `sh.status()` | Sharded cluster chunks, balancer, and shard distribution |

---

## CRUD & Aggregation Pipeline

```javascript
// Insert & atomic upsert
db.users.insertOne({
  email: "ava@example.com",
  role: "admin",
  tags: ["devops", "sre"],
  createdAt: new Date()
});

db.users.updateOne(
  { email: "ava@example.com" },
  {
    $set: { lastLoginAt: new Date() },
    $addToSet: { tags: "k8s" },
    $inc: { loginCount: 1 }
  },
  { upsert: true }
);

// Query with projection, sort, and limit
db.orders.find(
  { tenantId: "t_42", status: { $in: ["paid", "shipped"] }, totalCents: { $gte: 5000 } },
  { _id: 1, status: 1, totalCents: 1, createdAt: 1 }
).sort({ createdAt: -1 }).limit(25);
```

### Aggregation Pipeline (Filter Early, Project Narrow)

```javascript
// Revenue per status over the last 30 days
db.orders.aggregate([
  { $match: { tenantId: "t_42", createdAt: { $gte: new Date(Date.now() - 30 * 86400e3) } } },
  { $group: {
      _id: "$status",
      orderCount: { $sum: 1 },
      grossCents: { $sum: "$totalCents" },
      avgCents: { $avg: "$totalCents" }
  }},
  { $sort: { grossCents: -1 } }
]);
```

> Put `$match` and `$sort` as early as possible so MongoDB can satisfy them using a single compound index before loading documents into memory.

---

## Indexing & The ESR Rule

Follow the **ESR Rule** when designing compound indexes:
1. **E**quality fields first (`tenantId: 1`, `status: 1`)
2. **S**ort fields second (`createdAt: -1`)
3. **R**ange fields last (`totalCents: 1`)

```javascript
// Compound ESR index
db.orders.createIndex(
  { tenantId: 1, status: 1, createdAt: -1 },
  { name: "idx_tenant_status_created" }
);

// Unique partial index (enforce uniqueness only on non-deleted docs)
db.users.createIndex(
  { email: 1 },
  { unique: true, partialFilterExpression: { deletedAt: { $exists: false } } }
);

// TTL index — auto-expire session/audit documents after 24 hours
db.sessions.createIndex(
  { createdAt: 1 },
  { expireAfterSeconds: 86400 }
);

// Inspect query plan (look for IXSCAN, avoid COLLSCAN)
db.orders.find({ tenantId: "t_42", status: "paid" })
  .sort({ createdAt: -1 })
  .explain("executionStats");
```

### Reading `explain("executionStats")`

| Metric | Target | Red Flag |
| :--- | :--- | :--- |
| `winningPlan.stage` | `IXSCAN` (or `PROJECTION_COVERED`) | `COLLSCAN` (full collection scan) |
| `totalDocsExamined / nReturned` | Close to `1.0` | `> 10` (poor index selectivity) |
| `totalKeysExamined / nReturned` | Close to `1.0` | Very high (wrong ESR key order) |
| `SORT` stage in memory | Absent (index satisfies sort) | Blocking in-memory sort (> 100 MB fails without `allowDiskUse`) |

---

## Data Modeling Patterns

| Pattern | When to Embed vs Reference |
| :--- | :--- |
| **Embed (1-to-few)** | Data is always read together and bounded (e.g., shipping address, order line items). Avoids `$lookup` joins. |
| **Reference (1-to-many / unbounded)** | Child array grows without bound (e.g., IoT telemetry, audit logs, comments) — embedding risks the **16 MB BSON document limit**. |
| **Bucket pattern** | Group time-series metrics/events into fixed-size documents (e.g., 1 hour per sensor) or use native **Time Series collections**. |
| **Extended reference** | Store the referenced `userId` plus frequently displayed fields (`userName`, `avatarUrl`) to skip joins on hot reads. |

---

## Replica Sets & High Availability

Production MongoDB **always** runs as a Replica Set with an **odd number of voting members** (minimum 3: 1 Primary + 2 Secondaries) to survive a single node failure and elect a new Primary cleanly.

```javascript
// Initialize a 3-node replica set
rs.initiate({
  _id: "rs0",
  members: [
    { _id: 0, host: "mongo-0.internal:27017", priority: 2 },
    { _id: 1, host: "mongo-1.internal:27017", priority: 1 },
    { _id: 2, host: "mongo-2.internal:27017", priority: 1 }
  ]
});

// Check replication lag on secondaries
rs.printSecondaryReplicationInfo();

// Planned maintenance: gracefully step down primary for 60s
rs.stepDown(60);
```

### Read & Write Concerns

| Setting | Behavior | Production Use |
| :--- | :--- | :--- |
| `w: "majority", j: true` | Ack only after majority of voting nodes persist to journal | Financial / critical writes (zero committed data loss on failover) |
| `w: 1` | Ack once primary writes to memory | High-volume telemetry / logs where small failover loss is acceptable |
| `readConcern: "majority"` | Read only data committed to majority (won't roll back) | Consistent reads during failovers |
| `readPreference: "secondaryPreferred"` | Route reads to secondaries when healthy | Analytics & reporting offload (accepts replication lag) |

---

## Sharding Essentials

Use sharding when working set RAM, write IOPS, or disk capacity exceeds a single replica set (typically > 1–2 TB or extreme write throughput).

- **Good shard key**: High cardinality, even write distribution, aligned with common query filters (e.g., `{ tenantId: 1, _id: 1 }` or `{ userId: "hashed" }`).
- **Bad shard key**: Monotonically increasing timestamp or `ObjectId` alone (causes **hot-spotting** — all inserts hit one shard).

```javascript
// Enable sharding and shard a collection
sh.enableSharding("app_prod");
sh.shardCollection("app_prod.events", { tenantId: "hashed" });

// Check chunk distribution across shards
db.events.getShardDistribution();
```

---

## Backups, Profiling & WiredTiger Operations

```bash
# Consistent logical backup of a replica set (compressed archive + oplog)
mongodump --uri="mongodb://backup:pass@mongo-1.internal:27017/app_prod?replicaSet=rs0" \
  --oplog --gzip --archive=/backups/app_prod_$(date +%F).gz

# Restore archive
mongorestore --uri="mongodb://admin:pass@mongo-0.internal:27017" \
  --gzip --archive=/backups/app_prod_2026-05-01.gz --drop

# Export / import single collection as JSON or CSV
mongoexport --uri="mongodb://localhost:27017/app_prod" --collection=users --out=users.jsonl
mongoimport --uri="mongodb://localhost:27017/app_prod" --collection=users --file=users.jsonl
```

### Database Profiler & WiredTiger Cache

```javascript
// Log queries slower than 100ms (level 1 = slow ops only; 0 = off; 2 = all ops)
db.setProfilingLevel(1, { slowms: 100 });

// Inspect slowest recorded queries
db.system.profile.find().sort({ millis: -1 }).limit(10);

// Check WiredTiger cache usage (default cache = 50% of (RAM - 1 GB))
const wt = db.serverStatus().wiredTiger.cache;
({
  usedGB: (wt["bytes currently in the cache"] / 1e9).toFixed(2),
  maxGB: (wt["maximum bytes configured"] / 1e9).toFixed(2),
  dirtyGB: (wt["tracked dirty bytes in the cache"] / 1e9).toFixed(2)
});
```

---

## Common Production Gotchas

- **Unbounded arrays in documents**: Growing arrays cause repeated document rewrites, bloated oplogs, massive multikey indexes, and eventually hit the 16 MB BSON limit.
- **Forgetting to create indexes before launch**: MongoDB creates collections lazily without schema errors; unindexed `$match` or `$lookup` queries silently turn into `COLLSCAN` outages at scale.
- **2-node + Arbiter (`PSA`) topology pitfalls**: If the secondary goes down, `w: "majority"` writes stall or cache pressure spikes because the arbiter holds no data. Prefer 3 full data-bearing nodes.
- **Default `mongod` exposed without auth**: Always enable `security.authorization: enabled`, keyfile/x.509 internal auth, and TLS (`net.tls.mode: requireTLS`).
- **Connection pool exhaustion**: Never open a new `MongoClient` per HTTP request — instantiate a single pooled client per process (default `maxPoolSize: 100`).


## **Hidden, Rare & MongoDB Forensics Commands**

```bash
# Live query killers, replication lag & disk profiling
# spot runaway queries holding locks > 5 seconds
mongosh --eval 'db.currentOp({"active": true, "secs_running": {"$gt": 5}})'
# check exact replication lag in seconds per secondary node
mongosh --eval 'rs.printSecondaryReplicationInfo()'
# catch COLLSCAN vs IXSCAN & totalDocsExamined waste
mongosh --eval 'db.orders.find({status:"open"}).explain("executionStats").executionStats'
# live ops/sec, dirty cache %, faults & queue depth
mongostat --rowcount 10 1
mongotop 2  # rank collections consuming the most read/write time right now
# consistent hot replica-set backup stream including oplog slice
mongodump --oplog --gzip --archive=mongo.gz
```

---

## Learning Resources

- [MongoDB Manual (Official Docs)](https://www.mongodb.com/docs/manual/)
- [MongoDB University (Free Courses)](https://learn.mongodb.com/)
- [MongoDB Data Modeling & ESR Guide](https://www.mongodb.com/docs/manual/tutorial/equality-sort-range-guideline/)
- [MongoDB Production Notes (Linux & WiredTiger)](https://www.mongodb.com/docs/manual/administration/production-notes/)
