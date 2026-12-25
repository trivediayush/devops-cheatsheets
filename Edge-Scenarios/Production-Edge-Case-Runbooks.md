# Production Edge-Case Runbooks — Operator Cheatsheet

**A compact set of commands for degraded dependencies, clock drift, DNS failures, disk pressure, and partial outages.**

---

## **1. Time & Clock Drift**

```bash
timedatectl status
chronyc tracking
chronyc sources -v
ntpq -pn
date -u '+%Y-%m-%dT%H:%M:%SZ'
```

---

## **2. DNS & Resolver Path**

```bash
dig +trace example.com
dig +tcp @<resolver> example.com
resolvectl status
resolvectl statistics
getent ahosts example.com
tcpdump -ni any port 53
```

---

## **3. Disk, Inodes & Deleted-Open Files**

```bash
df -hT
df -ih
findmnt
sudo lsof +L1
sudo du -xhd1 /var 2>/dev/null | sort -h
sudo journalctl --disk-usage
```

---

## **4. Network & Process Pressure**

```bash
ss -s
ss -tan state time-wait | wc -l
cat /proc/pressure/{cpu,memory,io}
vmstat 1 5
pidstat -dru 1 5
dmesg -T | tail -100
```

**Triage order:** establish blast radius → preserve evidence → identify the saturated resource or failed dependency → mitigate reversibly → validate user-facing SLIs → write the timeline. Avoid rebooting before collecting volatile state unless safety requires it.