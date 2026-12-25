# Production Triage Command Deck

**Commands for time drift, DNS failure, disk pressure, and partial dependency outages.**

---

## **1. Clock & DNS**

```bash
timedatectl status
chronyc tracking
chronyc sources -v
date -u '+%Y-%m-%dT%H:%M:%SZ'
dig +trace example.com
dig +tcp @<resolver> example.com
resolvectl status
getent ahosts example.com
```

## **2. Disk & Deleted-Open Files**

```bash
df -hT
df -ih
findmnt
sudo lsof +L1
sudo du -xhd1 /var 2>/dev/null | sort -h
sudo journalctl --disk-usage
```

## **3. Network & Process Pressure**

```bash
ss -s
ss -tan state time-wait | wc -l
cat /proc/pressure/{cpu,memory,io}
vmstat 1 5
pidstat -dru 1 5
dmesg -T | tail -100
```

**Triage order:** establish blast radius → preserve evidence → identify the saturated resource or failed dependency → mitigate reversibly → validate user-facing SLIs → record the timeline.