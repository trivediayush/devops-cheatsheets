# Senior Operations Command Drills

**Timed troubleshooting prompts: state your hypothesis, command, expected signal, and next branch.**

---

## **1. Linux & Networking**

```bash
pidstat -dur 1 5
iostat -xz 1 5
cat /proc/pressure/{cpu,memory,io}
ss -ltnp
ip route get <destination-ip>
traceroute -T -p 443 <host>
```

**Explain:** why can load average be high while CPU utilization is low? Discuss uninterruptible I/O, runnable queues, and PSI.

## **2. Kubernetes**

```bash
kubectl get events -A --sort-by=.lastTimestamp
kubectl logs <pod> --previous
kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[*].lastState}'
kubectl auth can-i create deployments -n prod --as=<user>
kubectl get --raw='/readyz?verbose'
```

**Explain:** distinguish readiness, liveness, startup probe, and node-pressure failures.

## **3. Supply Chain & Reliability**

```bash
gh run view <run-id> --log-failed
cosign verify <image>@sha256:<digest>
syft <image> -o spdx-json
git show --stat --oneline <sha>
```

**Explain:** prove that the deployed image was built from the reviewed commit; discuss rollback safety, blast radius, idempotency, and customer-visible recovery.