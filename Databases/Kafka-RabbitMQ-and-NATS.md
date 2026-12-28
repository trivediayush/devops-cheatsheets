# Kafka, RabbitMQ & NATS Cheatsheet

Event streaming and message queues are core building blocks of distributed systems and common mid/senior DevOps and SRE interview topics. Choose **Kafka** for durable, replayable high-throughput event logs; **RabbitMQ** for complex routing, task queues, and per-message ACK/DLQ workflows; and **NATS (with JetStream)** for ultra-low-latency cloud-native messaging, microservices RPC, and lightweight edge deployments.

---

## **1. Quick Comparison — When to Use What**

| Dimension | Apache Kafka (KRaft) | RabbitMQ (Quorum) | NATS / JetStream |
| --- | --- | --- | --- |
| Primary Model | Distributed append-only log | Smart broker, dumb consumer | Lightweight pub/sub + stream |
| Retention / Replay | Replayable by offset/time | Deleted once ACKed | Core: ephemeral; JetStream: replay |
| Routing | Topic + partition key | Direct, fanout, topic, headers | Subject wildcards (`*`, `>`) |
| Ordering | Strict per partition | Per queue (single consumer) | Strict per subject/stream |
| Typical Latency | ~5–20 ms (batched) | ~1–10 ms | Sub-millisecond |
| Scaling Unit | Partitions + consumer groups | Competing consumers / streams | Queue groups + clustered streams |
| Default Port(s) | `9092` (client), `9093` (KRaft) | `5672` (AMQP), `15672` (UI) | `4222` (client), `8222` (HTTP mon) |
| Ops Footprint | Heavy (disk, JVM, page cache) | Medium (Erlang/BEAM, RAM) | Tiny (single Go binary) |

---

## **2. Apache Kafka — Topics, Consumer Groups & Lag Ops**

```bash
# List, create & inspect topics (bootstrap-server works without ZooKeeper)
kafka-topics.sh --bootstrap-server localhost:9092 --list
kafka-topics.sh --bootstrap-server localhost:9092 --create \
  --topic orders.events --partitions 12 --replication-factor 3 \
  --config min.insync.replicas=2 --config retention.ms=604800000
kafka-topics.sh --bootstrap-server localhost:9092 --describe \
  --topic orders.events                       # inspect ISR & leaders

# Highlight under-replicated or leaderless partitions (run during outages)
kafka-topics.sh --bootstrap-server localhost:9092 --describe \
  --under-replicated-partitions
kafka-topics.sh --bootstrap-server localhost:9092 --describe \
  --unavailable-partitions

# Increase partitions (WARNING: changes key-to-partition hashing!)
kafka-topics.sh --bootstrap-server localhost:9092 --alter \
  --topic orders.events --partitions 24

# Update per-topic config dynamically (retention, compaction, cleanup)
kafka-configs.sh --bootstrap-server localhost:9092 --alter \
  --entity-type topics --entity-name orders.events \
  --add-config cleanup.policy=compact,retention.ms=86400000
```

### **Producing, Consuming & Debugging Consumer Lag**

```bash
# Produce with keys (key:value separated by colon)
kafka-console-producer.sh --bootstrap-server localhost:9092 \
  --topic orders.events --property parse.key=true \
  --property key.separator=:

# Read from beginning with partition, offset, key & timestamp
kafka-console-consumer.sh --bootstrap-server localhost:9092 \
  --topic orders.events --from-beginning --max-messages 20 \
  --property print.partition=true --property print.offset=true \
  --property print.key=true --property print.timestamp=true

# Check consumer groups & exact lag (LAG = LOG-END-OFFSET - CURRENT-OFFSET)
kafka-consumer-groups.sh --bootstrap-server localhost:9092 --list
kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
  --describe --group billing-svc
kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
  --describe --group billing-svc --members --verbose

# Dry-run offset reset (ALWAYS preview with --dry-run first!)
kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
  --group billing-svc --topic orders.events \
  --reset-offsets --to-datetime 2026-12-01T00:00:00.000 --dry-run

# Apply offset reset (group MUST be stopped / inactive first)
kafka-consumer-groups.sh --bootstrap-server localhost:9092 \
  --group billing-svc --topic orders.events \
  --reset-offsets --to-earliest --execute
```

### **KRaft Metadata, Rebalancing & `kcat` (formerly `kafkacat`)**

```bash
# Inspect KRaft quorum health & active controller (Kafka 3.3+ / 4.x)
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 \
  describe --status
kafka-metadata-quorum.sh --bootstrap-server localhost:9092 \
  describe --replication

# kcat — fast native C CLI for debugging clusters without JVM startup
kcat -b localhost:9092 -L                     # cluster & topic metadata
kcat -b localhost:9092 -t orders.events -C -o -10 -e \
  -f 'p=%p o=%o k=%k ts=%T v=%s\n'            # tail last 10 msgs & exit
echo 'order-1:{"ok":true}' | kcat -b localhost:9092 \
  -t orders.events -P -K:                     # produce keyed message
```

> [!WARNING]
> Durability checklist for production Kafka: set `acks=all`, `replication.factor=3`, `min.insync.replicas=2`, and `enable.idempotence=true` (default in modern clients). Setting `acks=1` silently loses acknowledged messages on leader failover.

---

## **3. RabbitMQ — Exchanges, Quorum Queues & DLQs**

```bash
# Node health, alarms (disk/memory watermark blocks publishers!) & cluster
rabbitmq-diagnostics check_running
rabbitmq-diagnostics check_local_alarms
rabbitmq-diagnostics status
rabbitmqctl cluster_status
rabbitmq-diagnostics check_port_connectivity

# Queues, message depth, consumers, memory & unacked counts
rabbitmqctl list_queues name type messages messages_ready \
  messages_unacknowledged consumers memory state
rabbitmqctl list_exchanges name type durable
rabbitmqctl list_bindings source_name routing_key destination_name
rabbitmqctl list_connections user peer_host state recv_oct send_oct

# Policies — configure Quorum DLQ / TTL / max-length declaratively
rabbitmqctl set_policy dlq-policy "^jobs\." \
  '{"dead-letter-exchange":"jobs.dlx","message-ttl":86400000}' \
  --apply-to queues --priority 10

# Drain a queue safely / manage stuck consumers
rabbitmqctl purge_queue jobs.email.retry      # destructive! empties queue
rabbitmqctl close_connection "<conn-pid>" "Stuck consumer"

# Inspect HTTP Management API (port 15672) with curl + jq
curl -s -u admin:pass http://localhost:15672/api/queues/%2F \
  | jq -r '.[] | "\(.name)\tready=\(.messages_ready)\tunack=\(.messages_unacknowledged)"'
```

| Exchange Type | Routing Rule | Example Use Case |
| --- | --- | --- |
| `direct` | Exact `routing_key` match | Worker job queues (`resize.img`) |
| `fanout` | Broadcast to all bound queues | Cache invalidation across nodes |
| `topic` | Dot-delimited wildcards (`*` one, `#` many) | `orders.*.eu` / `logs.#` |
| `headers` | Matches message header map | Complex multi-tenant routing |

> [!TIP]
> Prefer **Quorum queues** (Raft-replicated) over deprecated Classic Mirrored queues for HA, and always monitor `messages_unacknowledged` + `delivery_limit` to prevent poison-pill messages from looping forever.

---

## **4. NATS & JetStream — Fast Cloud-Native Messaging**

```bash
# Install `nats` CLI, then check server health & connected clients
nats server info
nats server ping                              # measure RTT across cluster
nats server report jetstream                  # memory/storage/stream summary
nats server report connections --sort msgs    # spot noisy/slow consumers
curl -s http://localhost:8222/varz | jq '{connections,slow_consumers,mem}'

# Core NATS — ephemeral pub/sub & request-reply RPC
nats sub "orders.*"                           # '*' matches 1 token
nats sub "events.>"                           # '>' matches 1+ tail tokens
nats pub orders.created '{"id":42}'
nats reply "auth.verify" '{"valid":true}'     # responder service
nats request "auth.verify" '{"tok":"abc"}'    # RPC client with timeout

# Queue groups — automatic load balancing across subscribers (zero config)
nats sub --queue workers "jobs.send"

# JetStream — durable, replicated streams & pull/push consumers
nats stream add EVENTS --subjects "events.>" \
  --storage file --retention limits --max-age 7d --replicas 3
nats stream ls
nats stream info EVENTS
nats stream view EVENTS --last 5              # inspect stored messages

nats consumer add EVENTS worker --filter "events.orders" \
  --ack explicit --pull --deliver all --replay instant
nats consumer ls EVENTS
nats consumer info EVENTS worker              # check num_pending & redelivered
nats consumer next EVENTS worker --count 5    # pull & inspect manually
```

---

## **5. SRE Troubleshooting & Interview Edge Cases**

| Symptom | Likely Root Cause | First Command / Fix |
| --- | --- | --- |
| Kafka lag spikes suddenly | Consumer crash, GC pause, slow DB, or rebalance storm | `kafka-consumer-groups.sh --describe`; check `max.poll.interval.ms` |
| Kafka consumer stuck rebalancing | Cooperative vs eager strategy, slow `poll()` loop | Use `CooperativeStickyAssignor` + static `group.instance.id` |
| Kafka poison-pill stalls partition | Unparseable payload blocks commit | Route bad records to a Dead-Letter Topic (`orders.dlt`) |
| RabbitMQ stops accepting publishes | Memory or free-disk alarm tripped | `rabbitmq-diagnostics check_local_alarms` (free disk/RAM) |
| RabbitMQ `unacked` grows to `prefetch` | Consumer hung without `ack`/`nack` | Check consumer threads, raise timeout, close stuck conn |
| NATS `slow_consumers` climbing | Subscriber reads slower than publish rate | Switch to JetStream pull consumer or queue group |

---

## **6. Hidden, Rare & Power-User Tricks**

```bash
# Kafka — benchmark real disk + network throughput before prod cutover
kafka-producer-perf-test.sh --topic bench --num-records 500000 \
  --record-size 1024 --throughput -1 \
  --producer-props bootstrap.servers=localhost:9092 acks=all

# Kafka — delete records up to a specific offset (surgical poison cleanup)
kafka-delete-records.sh --bootstrap-server localhost:9092 \
  --offset-json-file delete.json

# Kafka — verify ACLs & quotas quickly
kafka-acls.sh --bootstrap-server localhost:9092 --list --topic orders.events
kafka-configs.sh --bootstrap-server localhost:9092 --describe \
  --entity-type users --entity-default

# RabbitMQ — export/import full topology (exchanges/queues/bindings/policies)
rabbitmqctl export_definitions /tmp/rabbit-defs.json
rabbitmqctl import_definitions /tmp/rabbit-defs.json

# RabbitMQ — live traffic tap for debugging without touching app code
rabbitmqctl trace_on                          # WARNING: disable after debugging!
rabbitmqctl trace_off

# NATS — live traffic watch across ALL subjects (great for RPC debugging)
nats sub '>' --translate "jq -c ."            # pipe JSON payloads live
nats bench pub "bench.test" --msgs 100000 --size 128
nats kv put CONFIG feature_x true             # built-in JetStream KV store
nats kv get CONFIG feature_x
```

> [!NOTE]
> Use `group.instance.id` (Static Group Membership) in Kafka Kubernetes deployments so rolling pod restarts within `session.timeout.ms` do **not** trigger stop-the-world consumer group rebalances.

---

## **Learning Resources**

* 🔗 [Apache Kafka Documentation](https://kafka.apache.org/documentation/)
* 🐇 [RabbitMQ Production Checklist](https://www.rabbitmq.com/docs/production-checklist)
* ⚡ [NATS & JetStream Docs](https://docs.nats.io/)
* 🗄️ [Redis & Valkey Cheatsheet](./Redis.md)
* 🐘 [PostgreSQL Cheatsheet](./PostgreSQL.md)
