# Service Mesh Advanced Diagnostics Cheatsheet

**Low-frequency commands for xDS, proxy clusters, certificates, and dataplane debugging.**

---

## **1. Istio / Envoy**

```bash
istioctl proxy-status
istioctl proxy-config clusters <pod> -n <ns>
istioctl proxy-config endpoints <pod> -n <ns>
istioctl proxy-config listeners <pod> -n <ns>
istioctl analyze -n <ns>
istioctl x describe pod <pod> -n <ns>
```

---

## **2. Envoy Admin (protect this endpoint)**

```bash
curl -sS http://127.0.0.1:15000/server_info
curl -sS http://127.0.0.1:15000/clusters
curl -sS http://127.0.0.1:15000/config_dump > config-dump.json
curl -sS http://127.0.0.1:15000/stats | grep -E 'upstream_cx|rq_timeout|ssl'
```

---

## **3. Linkerd & Consul**

```bash
linkerd check --proxy
linkerd diagnostics proxy-metrics -n <ns> <pod>
linkerd viz stat deploy -n <ns>
consul members
consul operator raft list-peers
consul catalog services
consul monitor -log-level=warn
```

---

## **4. Cilium / eBPF**

```bash
cilium status --verbose
cilium connectivity test
cilium endpoint list
cilium monitor --type drop
hubble observe --verdict DROPPED --since 5m
```

**Security note:** Envoy admin and proxy config dumps can expose routes, internal hostnames, and certificate metadata. Keep admin listeners local/private and sanitize evidence before sharing.