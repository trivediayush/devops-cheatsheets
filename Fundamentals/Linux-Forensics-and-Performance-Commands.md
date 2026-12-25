# Linux Forensics & Performance — Advanced Commands

**The commands that distinguish a quick symptom check from a useful host investigation.**

---

## **1. Process & Syscall Inspection**

```bash
ps -eo pid,ppid,stat,%cpu,%mem,etimes,cmd --sort=-%cpu | head
pstree -aps <pid>
cat /proc/<pid>/status
cat /proc/<pid>/limits
strace -ff -tt -T -p <pid> -o /tmp/trace   # attach briefly with approval
lsof -nP -p <pid>
```

---

## **2. CPU, Memory & I/O Pressure**

```bash
mpstat -P ALL 1 5
pidstat -w 1 5
iostat -xz 1 5
sar -n DEV 1 5
numastat -m
grep -E 'MemAvailable|Dirty|Writeback|Slab' /proc/meminfo
cat /proc/pressure/{cpu,memory,io}
```

---

## **3. Filesystem & Kernel State**

```bash
findmnt --verify
lsblk -f
tune2fs -l /dev/<device> | head -30
sysctl -a 2>/dev/null | grep -E 'somaxconn|file-max|swappiness'
journalctl -k -p warning..alert --since today
```

---

## **4. Namespace & Capability Inspection**

```bash
lsns
readlink /proc/<pid>/ns/{mnt,pid,net,user}
capsh --print
getcap -r /usr/local/bin 2>/dev/null
unshare --mount --pid --fork --mount-proc sh
```

**Caution:** syscall tracing and recursive capability scans can add load. Use narrow filters, time-box collection, and protect captured arguments because they may contain credentials or customer data.