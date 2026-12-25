# Monitoring & Alerting Forensics Cheatsheet

**Rare commands for Prometheus TSDB, alert routing, cardinality, and telemetry pipeline diagnosis.**

---

## **1. Prometheus TSDB & Cardinality**

```bash
promtool check config prometheus.yml
promtool check rules rules/*.yml
promtool tsdb analyze /var/lib/prometheus
curl -fsS http://prometheus:9090/api/v1/status/tsdb | jq .
curl -fsS 'http://prometheus:9090/api/v1/label/__name__/values' | jq .
```

---

## **2. Alertmanager**

```bash
amtool check-config alertmanager.yml
amtool alert query
amtool silence query
amtool config routes test --config.file=alertmanager.yml --tree service=payments severity=page
```

---

## **3. Grafana & Loki**

```bash
grafana-cli plugins ls
logcli labels
logcli series '{namespace="prod"}' --since=1h
logcli query '{app="api"} |= "timeout"' --limit=100
```

---

## **4. Elasticsearch / OpenSearch**

```bash
curl -fsS "$ES/_cluster/health?pretty"
curl -fsS "$ES/_cat/shards?v"
curl -fsS "$ES/_cat/thread_pool?v"
curl -fsS "$ES/_nodes/stats/jvm,fs,thread_pool?pretty"
```

**Alert hygiene:** inspect rule evaluation errors, missing series, label cardinality, notification routing, and silence expiry. A green dashboard does not prove telemetry is fresh.