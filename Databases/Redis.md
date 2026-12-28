# Redis Cheatsheet

**Redis (and Valkey)** — the ultra-fast in-memory data structure store used for caching, session storage, distributed locks, rate limiting, leaderboards, pub/sub messaging, and event streams. Understanding its single-threaded command loop, memory eviction policies, persistence trade-offs, and key-scanning rules keeps sub-millisecond latency from collapsing in production.

---

## **1. Daily `redis-cli` Commands**

```bash
# Connect to Redis (plain, password, or TLS)
redis-cli -h redis.internal -p 6379 -a "$REDIS_PASSWORD"
redis-cli -u "rediss://default:${REDIS_PASSWORD}@redis.internal:6379/0" --tls

# Check connectivity & live server info
redis-cli PING
redis-cli INFO memory
redis-cli INFO stats
redis-cli INFO replication
redis-cli INFO clients

# Safe key scanning (NEVER run KEYS * in production!)
redis-cli --scan --pattern "session:user:*" | head -n 50

# Find giant keys consuming excessive memory
redis-cli --bigkeys
redis-cli --memkeys

# Measure live latency spikes
redis-cli --latency
redis-cli --intrinsic-latency 10
```

---

## **2. Core Data Structures & Commands**

```redis
# 1. Strings — caching, counters, distributed locks
SET user:42:profile '{"name":"Ada"}' EX 3600
GET user:42:profile
SET lock:billing:99 "worker-1" NX PX 15000   # Atomic lock (NX = only if absent, PX = ms TTL)
INCRBY pageviews:/home 1
MGET user:42:profile user:43:profile

# 2. Hashes — structured objects (memory-efficient for small maps)
HSET session:abc user_id 42 role admin ip 10.0.1.5
HGETALL session:abc
HINCRBY session:abc requests 1
EXPIRE session:abc 1800

# 3. Lists — lightweight queues & bounded activity feeds
LPUSH queue:emails '{"to":"a@b.com"}'
BRPOP queue:emails 5                          # Blocking pop (5s timeout)
LRANGE feed:user:42 0 19
LTRIM feed:user:42 0 99                       # Cap list to latest 100 items

# 4. Sets — unique memberships, tags, deduplication
SADD online:users "u1" "u2" "u3"
SISMEMBER online:users "u2"
SCARD online:users
SINTER roles:admin roles:oncall

# 5. Sorted Sets (ZSET) — leaderboards, rate-limit sliding windows, delayed queues
ZADD leaderboard 1500 "alice" 2100 "bob"
ZREVRANGE leaderboard 0 9 WITHSCORES
ZINCRBY leaderboard 50 "alice"
ZREMRANGEBYSCORE ratelimit:u42 0 1715000000

# 6. Streams — durable append-only event log with consumer groups
XADD events:orders MAXLEN ~ 100000 * order_id 501 amount 4900
XGROUP CREATE events:orders billing-workers $ MKSTREAM
XREADGROUP GROUP billing-workers worker-1 COUNT 10 BLOCK 2000 STREAMS events:orders >
XACK events:orders billing-workers 1715000000123-0
```

---

## **3. TTL, Key Expiration & Eviction Policies**

```redis
# Inspect and manage TTLs
TTL user:42:profile          # Seconds remaining (-1 = no expiry, -2 = key missing)
PTTL user:42:profile         # Milliseconds remaining
PERSIST user:42:profile      # Remove expiration
UNLINK huge:legacy:hash      # Async non-blocking delete (prefer over DEL for large keys!)
```

```ini
# redis.conf — memory ceiling & eviction behavior
maxmemory 8gb
maxmemory-policy allkeys-lru
```

| Eviction Policy | Behavior when `maxmemory` is reached | Best Use Case |
| --- | --- | --- |
| `allkeys-lru` | Evicts least-recently-used keys across **all** keys | Dedicated cache clusters (most common) |
| `allkeys-lfu` | Evicts least-frequently-used keys across **all** keys | Hot-key skewed caches |
| `volatile-lru` | Evicts LRU keys **only among keys with a TTL** | Mixed cache + persistent session/queue data |
| `volatile-ttl` | Evicts keys with shortest remaining TTL | Short-lived token/OTP caches |
| `noeviction` (default) | Returns `OOM` error on writes; reads still work | Primary queues, job brokers, rate-limit state |

---

## **4. Persistence — RDB Snapshots vs AOF**

| Mode | How it works | Pros | Cons |
| --- | --- | --- | --- |
| **None** | Pure in-memory | Max speed, zero disk I/O | Full data loss on restart |
| **RDB** | Periodic point-in-time binary snapshot (`dump.rdb`) | Compact files, fast restarts, great for backups | Loses writes since last snapshot |
| **AOF** (`appendonly yes`) | Logs every write operation (`appendfsync everysec`) | Max ~1 second data loss | Larger disk footprint, slower replay |
| **RDB + AOF** (hybrid) | RDB preamble + AOF tail (`aof-use-rdb-preamble yes`) | Best durability + fast restarts | Requires ~2× RAM headroom during `BGSAVE` fork |

```ini
# redis.conf — durable hybrid persistence
save 900 1
save 300 10
appendonly yes
appendfsync everysec
aof-use-rdb-preamble yes
```

---

## **5. Production Patterns (Caching, Rate Limiting & Locks)**

```text
Cache-Aside (Lazy Loading):
  1. App checks Redis: GET product:123
  2. Hit  -> return cached JSON immediately (<1ms)
  3. Miss -> query Postgres -> SET product:123 <json> EX 300 -> return

Preventing Cache Stampede (Thundering Herd):
  - Add jittered TTLs: EX (300 + random(0..60)) so keys don't expire simultaneously
  - Use single-flight / per-key mutex lock on cache miss
  - Refresh hot keys proactively in the background before expiry
```

```lua
-- Atomic Token-Bucket / Sliding-Window Check (Lua runs atomically on Redis)
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
return current
```

---

## **6. High Availability — Sentinel vs Redis Cluster**

```bash
# Redis Sentinel — automatic primary failover (single shard, read replicas)
redis-cli -p 26379 SENTINEL masters
redis-cli -p 26379 SENTINEL get-master-addr-by-name mymaster
redis-cli -p 26379 SENTINEL failover mymaster

# Redis Cluster — horizontal sharding across 16,384 hash slots
redis-cli --cluster info 10.0.1.10:6379
redis-cli --cluster check 10.0.1.10:6379
redis-cli -c -h 10.0.1.10 -p 6379 CLUSTER NODES   # -c follows MOVED redirects

# Hash tags force multi-key operations onto the same cluster slot
# Both keys hash only on "{user:42}" so MGET / Lua scripts work cleanly
SET {user:42}:profile "..."
SET {user:42}:prefs   "..."
```

---

## **7. Debugging Latency, Slowlog & Security**

```redis
# Inspect slow commands (default threshold: 10ms)
SLOWLOG GET 15
CONFIG GET slowlog-log-slower-than

# Inspect connected clients & memory hogs
CLIENT LIST
MEMORY USAGE user:42:sessions

# Redis 6+ ACLs (least-privilege service users)
ACL SETUSER app_reader on >StrongPass123 ~cache:* +@read -@dangerous
ACL LIST
```

```bash
# Check kernel THP warning (Transparent Huge Pages causes fork latency spikes)
cat /sys/kernel/mm/transparent_hugepage/enabled
# Recommended: echo never > /sys/kernel/mm/transparent_hugepage/enabled
```

---

## **8. Gotchas — Read Before You Ship**

| Gotcha | What happens | The fix |
| --- | --- | --- |
| Running `KEYS *` or `FLUSHALL` in production | Freezes the single-threaded event loop for seconds and triggers cascading timeouts | Always use `SCAN` with `COUNT`; rename or disable `KEYS`/`FLUSHALL` via ACLs |
| `DEL` on a 500k-item Hash/Set/List | Blocks Redis while freeing memory synchronously | Use `UNLINK` (lazy background free) and enable `lazyfree-lazy-eviction yes` |
| Leaving `maxmemory-policy noeviction` on a cache | Once memory fills, all writes throw `OOM` errors and break app flows | Explicitly set `maxmemory` and `allkeys-lru` / `allkeys-lfu` |
| Running `MONITOR` on a busy primary | Cuts throughput by ~50% and spikes memory buffers | Use `SLOWLOG` and `redis-cli --hotkeys` instead |
| Forking `BGSAVE` at 90% RAM usage | Copy-on-Write (CoW) spikes RAM and triggers Linux OOM killer | Keep `maxmemory` at ≤ 60–70% of node RAM when persistence is enabled |
| Multi-key `MGET`/`Lua` in Redis Cluster | Fails with `CROSSSLOT Keys in request don't hash to the same slot` | Co-locate related keys with hash tags: `{tenant:7}:key` |


## **9. Hidden, Rare & Redis / Valkey Forensics Commands**

```bash
# Safe key/memory diagnostics (avoid KEYS * in prod — blocks the single thread!)
# find largest keys per data type with 50ms sleep throttling
redis-cli --bigkeys -i 0.05
# rank keys by actual RAM bytes (catches giant hashes/lists)
redis-cli --memkeys --memkeys-samples 10000
# find hottest accessed keys (requires maxmemory-policy LFU)
redis-cli --hotkeys
# measure OS/hypervisor jitter independent of Redis commands
redis-cli --intrinsic-latency 10
# continuously chart RTT spikes every 5 seconds
redis-cli --latency-history -i 5
# live compact ticker of keys, mem, clients, ops/sec & evicted
redis-cli --stat
# built-in diagnostic report on fragmentation & allocator waste
redis-cli MEMORY DOCTOR
# inspect the 20 slowest commands + exact execution microseconds
redis-cli SLOWLOG GET 20
# rank commands by call volume & CPU cost
redis-cli INFO commandstats | sort -t= -k2 -nr | head -15
# verify all 16,384 hash slots, replicas & cluster consistency
redis-cli --cluster check 127.0.0.1:7000
```

> [!WARNING]
> **Never run `MONITOR` or `KEYS *` on a busy production Redis primary.** `MONITOR` can cut throughput by 50%+ and spike memory; use `SLOWLOG GET` and `--scan --pattern` instead.

---

## **Learning Resources**

* 🔗 [Official Redis Documentation](https://redis.io/docs/latest/)
* 📦 [Valkey — Linux Foundation Open-Source Fork](https://valkey.io/documentation/)
* 🛡️ [Redis Security & ACL Guide](https://redis.io/docs/latest/operate/oss_and_stack/management/security/acl/)
