# DevOps Interview Command Drills — Advanced Revision

**Practical command prompts for senior-level troubleshooting interviews. Use these as timed drills: state the hypothesis, command, expected signal, and next branch.**

---

## **1. Linux & Networking**

```bash
# A process is slow: separate CPU, I/O, and scheduling pressure
pidstat -dur 1 5
iostat -xz 1 5
cat /proc/pressure/{cpu,memory,io}
# A port is unreachable: inspect listener, route, and packet path
ss -ltnp
ip route get <destination-ip>
traceroute -T -p 443 <host>
```

**Explain:** why does a process show high load but low CPU? Discuss uninterruptible I/O, run queues, and pressure stall information.

---

## **2. Kubernetes**

```bash
kubectl get events -A --sort-by=.lastTimestamp
kubectl logs <pod> --previous
kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[*].lastState}'
kubectl auth can-i create deployments -n prod --as=<user>
kubectl get --raw='/readyz?verbose'
```

**Explain:** distinguish readiness failure, liveness failure, startup probe failure, and node pressure.

---

## **3. CI/CD & Supply Chain**

```bash
gh run view <run-id> --log-failed
cosign verify <image>@sha256:<digest>
syft <image> -o spdx-json
git show --stat --oneline <sha>
```

**Explain:** how do you prove that the deployed image is the image built from the reviewed commit?

---

## **4. Database & Reliability**

```sql
SELECT * FROM pg_stat_activity WHERE state <> 'idle';
SELECT * FROM pg_stat_replication;
SELECT pg_blocking_pids(<pid>);
```

**Senior signal:** discuss rollback safety, blast radius, error budgets, idempotency, data consistency, and how you verify recovery from the customer perspective.