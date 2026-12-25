# SRE Incident & Reliability Commands

**Commands for incident command, graceful degradation, load shedding, and post-incident evidence.**

---

## **1. Service Health & Dependency Checks**

```bash
curl -fsS --max-time 2 https://service/readyz
curl -sS -o /dev/null -w 'code=%{http_code} connect=%{time_connect} ttfb=%{time_starttransfer}\n' https://service/
dig +short service.internal
nc -vz service.internal 5432
```

---

## **2. Kubernetes Reliability Operations**

```bash
kubectl get pdb -A
kubectl get hpa -A
kubectl get --raw='/metrics' | grep apiserver_request_total
kubectl get events -A --field-selector type=Warning --sort-by=.lastTimestamp
kubectl rollout status deploy/<name> --timeout=120s
```

---

## **3. Chaos & Recovery Validation**

```bash
kubectl get chaosresults -A 2>/dev/null
kubectl get workflows -A 2>/dev/null
velero backup get
velero backup describe <backup> --details
velero restore create --from-backup <backup> --dry-run
```

---

## **4. Incident Closeout**

- Record detection, acknowledgement, mitigation, and recovery timestamps.
- Compare user-facing SLI before and after mitigation; check delayed/backlogged work.
- Verify backup/restore evidence and failover fencing, not just control-plane status.
- Convert contributing conditions into owners, due dates, and measurable prevention work.

**Do not declare recovery from a single green health check.** Confirm representative user journeys and downstream consistency.