# Linux Internals for DevOps

**The layer under everything.** Every container, every VM, every CI runner is Linux. This sheet covers the internals that actually matter in production — processes, memory, IO, namespaces, systemd — not textbook OS theory.

---

## **1. Processes — How Linux Really Runs Your Code**

| Concept | What it actually is |
| --- | --- |
| **Process** | A running program with its own virtual memory, file descriptors, and a PID. Created via `fork()`/`clone()` then `exec()`. |
| **Thread** | A task sharing the process's memory/FDs (created with `clone()` flags). Cheaper to create/context-switch. |
| **Zombie** | Dead child whose exit status the parent hasn't reaped — leaks a process-table slot, not memory. Parent bug. |
| **Orphan** | Parent died → reparented to PID 1 (or a subreaper). PID 1's real job in containers: **reaping zombies**. |
| **Daemon** | Background process detached from terminal — today: just a systemd service. |

**Q: Why does `kill -9` sometimes not kill a process?**
A: It's in **uninterruptible sleep (`D` state)** — blocked on kernel IO (usually NFS/disk). The signal queues until the syscall returns. No amount of `-9` fixes it; find the blocked IO with `ps -o state,wchan` or check NFS/storage.

**Q: What is PID 1 and why do containers break without a proper one?**
A: PID 1 reaps orphans and handles signals differently (Linux ignores unhandled signals for PID 1). Your app as PID 1 won't reap grandchildren zombies and won't get SIGTERM unless it installs a handler — that's why `--init` (tini) exists.

```bash
ps aux --sort=-%cpu | head           # top CPU consumers
ps -eo pid,ppid,stat,wchan,cmd       # states + what each is blocked on
ps -ef --forest                      # process tree
pstree -p <pid>                      # children of a process
ls /proc/<pid>/fd | wc -l            # open FDs (leak check)
cat /proc/<pid>/limits               # ulimits (nofile etc.)
strace -p <pid> -c                   # which syscalls is it making
lsof -p <pid>                        # open files/sockets
```

---

## **2. Memory — What the Numbers Actually Mean**

| Metric | Meaning |
| --- | --- |
| **VSZ** | Virtual size — mostly meaningless (includes reserved, never-touched pages). |
| **RSS** | Resident — physical pages actually in RAM. *This* is what OOM-killer scores. |
| **Shared** | Pages shared between processes (libc, mmap'd files) — RSS overcounts. |
| **Buffers/cache** | Kernel page cache — **free memory ≠ wasted memory**. Linux uses spare RAM as disk cache; `free -h` shows it as `buff/cache` with `available` = real headroom. |
| **Swap** | Disk overflow. Swapping isn't evil; constant swap *activity* (`si/so` in `vmstat`) is. |

```bash
free -h                    # 'available' is the real number, not 'free'
vmstat 1 5                 # si/so = swap in/out, cs = context switches
cat /proc/meminfo          # raw counters
pmap -x <pid>              # per-mapping memory of a process
cat /proc/<pid>/status | grep VmRSS
dmesg | grep -i "oom"      # who did OOM-killer kill?
```

**OOM killer:** picks the process with the worst `oom_score` (roughly: memory used + `oom_score_adj` bias). Kubernetes translates `requests/limits` into `oom_score_adj` — that's why exceeding your *limit* (not node pressure) kills your pod.

---

## **3. Disk & IO**

**Q: Disk is full but `du` shows nothing — the classic trap.**
A: A deleted file held open by a running process still occupies space. `lsof +L1` or `lsof | grep deleted` finds it; restart/truncate the holder (`: > /proc/<pid>/fd/<fd>`).

```bash
df -h                      # filesystem usage
df -i                      # INODES — yes, you can run out with free space
du -sh /* 2>/dev/null | sort -rh | head   # what's eating the disk
lsof +L1                   # deleted-but-open files holding space
iostat -xz 1               # %util ≈ saturation; await = latency
lsblk                      # block device tree
iotop -o                   # per-process IO
```

**inode exhaustion:** millions of tiny files (Docker layers, node_modules, build caches) exhaust inodes while bytes remain. `df -i` shows it; fix = delete files, not grow disk.

---

## **4. File Descriptors & ulimits — The Silent Killer**

Every socket, file, pipe = an FD. Default limit is often **1024** — a moderately busy service hits it fast and fails with `Too many open files`.

```bash
ulimit -n                  # current soft limit (often 1024)
cat /proc/<pid>/limits | grep "open files"
ls /proc/<pid>/fd | wc -l  # current usage

# Raise for a systemd service — .service file:
[Service]
LimitNOFILE=65536
```

> [!IMPORTANT]
> For systemd services, `ulimit` in shell profiles does **nothing** — set `LimitNOFILE=` in the unit file. This bites everyone exactly once.

---

## **5. systemd — The Real Init System**

```bash
systemctl status/start/stop/enable <svc>   # lifecycle (enable = start at boot)
systemctl daemon-reload                    # after editing a unit file
journalctl -u <svc> -f                     # live service logs
journalctl -u <svc> --since "1h ago" -p err
systemd-analyze blame                      # boot-time breakdown
systemctl cat <svc>                        # unit file + drop-ins
systemd-run --scope --user <cmd>           # run a command under systemd
```

Key concepts: **units** (service/socket/timer/mount), `After=`/`Wants=`/`Requires=` dependencies, `Restart=always|on-failure` (your process supervisor), `*.timer` units (better cron — logs, deps, random delays), `systemd-cgls` to view the cgroup tree.

---

## **6. Namespaces & cgroups — What Containers Actually Are**

A container is **not a lightweight VM** — it's a normal Linux process with:

| Mechanism | What it does |
| --- | --- |
| **Namespaces** (isolation) | What the process *sees*: `mnt` (filesystem), `net` (own IP/ports), `pid` (own PID 1), `uts` (hostname), `ipc`, `user` (UID mapping — rootless!), `cgroup`, `time` |
| **cgroups** (limits) | What the process *gets*: CPU shares/quota, memory limit, IO, PID count. OOM + throttling enforced here. |

```bash
lsns                          # list namespaces on the host
lsns -p <pid>                 # namespaces of a process
nsenter -t <pid> -n curl localhost:8080   # enter container's net namespace
systemd-cgls                  # cgroup tree
cat /sys/fs/cgroup/.../memory.max         # cgroup v2 memory limit
cat /sys/fs/cgroup/.../cpu.stat           # nr_throttled = CPU throttling!
```

**Q: Container CPU-throttled but host CPU is idle — why?**
A: cgroup CPU quota (`cpu.max`) throttles by *time slice*, not cores — your app hits its `limits.cpu` budget even on an idle box. Check `cpu.stat` `nr_throttled`. Classic cause of mystery latency.

---

## **7. Debugging Toolkit — The Senior's Arsenal**

```bash
strace -f -p <pid>                    # every syscall live (-c for summary)
strace -e trace=openat,connect <cmd>  # what it opens/connects to
ss -tulpn                             # listening sockets (replaces netstat)
ss -s                                 # socket summary — find FD leaks
tcpdump -i any port 443 -w cap.pcap   # packet capture
nc -zv host 443                       # TCP connectivity test
perf top                              # kernel-level CPU hotspots
```

**Method that beats tools:** check in order — is it running? → is it listening? (`ss`) → can you reach it? (`nc`/`curl`) → is it doing what you think? (`strace`/`logs`) → is it starved? (`vmstat`/`iostat`/throttling).

---

## **8. Kernel Architecture — The Big Picture**

```text
┌──────────────────────────── USER SPACE ────────────────────────────┐
│  your app   shell   nginx   systemd   dockerd   kubectl            │
│        │                                                            │
│        ▼  (libc wrappers: printf→write, malloc→brk/mmap)            │
│  glibc / musl                                                       │
├──────────────────────── SYSTEM CALL INTERFACE ─────────────────────┤
│  read() write() open() fork() execve() mmap() socket() clone()     │
├──────────────────────────── KERNEL SPACE ──────────────────────────┤
│ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌───────────┐ │
│ │ Process  │ │ Memory   │ │   VFS    │ │ Network  │ │   IPC     │ │
│ │Scheduler │ │ Mgmt(mm) │ │+Filesystems│ │  Stack  │ │ signals  │ │
│ │  (CFS)   │ │ paging,  │ │ ext4,xfs,│ │TCP/IP,   │ │ pipes,   │ │
│ │          │ │ OOM,swap │ │overlayfs │ │netfilter │ │ sockets  │ │
│ └──────────┘ └──────────┘ └──────────┘ └──────────┘ └───────────┘ │
│ ┌─────────────────── BLOCK I/O + DEVICE DRIVERS ──────────────────┐│
│ │  block layer (mq, iosched)  NIC drivers  GPU  USB  ...          ││
│ └─────────────────────────────────────────────────────────────────┘│
├───────────────────────────── HARDWARE ─────────────────────────────┤
│  CPU cores    RAM    NVMe/SATA    NIC    interrupts                 │
└────────────────────────────────────────────────────────────────────┘

Everything user space does that touches hardware or shared state
goes through one door: the syscall interface.
```

---

## **9. Process Lifecycle — fork → exec → exit**

```text
parent process                     child
     │                                │
     ├── fork() ──► clone() syscall   │  child = copy of parent
     │   (copy-on-write pages,        │  (same memory until written)
     │    new PID, shares FDs)        │
     │                                ├── execve("/bin/app")
     │                                │   → replace image entirely
     ├── wait() ◄──── zombie ◄────────┤  exit() → status stored
     │   (parent reads exit code)     │  until parent wait()s
     ▼                                ▼
   reaped — entry gone from process table
```

**Process states you'll see in `ps`/`top`:**

| State | Meaning | Why you care |
| --- | --- | --- |
| `R` | Running/runnable | On CPU or queued |
| `S` | Sleeping (interruptible) | Waiting for IO/event — normal |
| `D` | Uninterruptible sleep | Disk/NFS IO wait — **can't be killed**; high D count = storage problems |
| `Z` | Zombie | Exited, parent didn't `wait()` — leaks a PID slot |
| `T` | Stopped | SIGSTOP/debugger |

```bash
ps aux | awk '$8 ~ /Z/ {print}'        # find zombies
ps -o ppid= -p <zombie_pid>            # who's the bad parent — kill THAT
cat /proc/<pid>/status                 # raw process state, threads, memory
```

---

## **10. Virtual Memory Layout — Where Things Live**

```text
high addr ┌─────────────────────────┐
          │  Kernel space           │  (unmapped for user processes)
          ├─────────────────────────┤
          │  Stack        ↓ grows   │  local vars, call frames (~8MB default)
          ├─────────────────────────┤
          │  Memory mappings        │  shared libs, mmap'd files
          │  (mmap region) ↑ grows  │
          ├─────────────────────────┤
          │  Heap         ↑ grows   │  malloc/new (brk/sbrk)
          ├─────────────────────────┤
          │  BSS                    │  uninitialized globals
          │  Data                   │  initialized globals
          │  Text                   │  your compiled code (read-only, exec)
low addr  └─────────────────────────┘
```

**Page fault flow** — every memory access goes through it:

```text
app accesses addr → MMU looks up page table
        │
        ├── page present → translate VA→PA, done (fast, ~ns)
        │
        └── page fault → kernel mm handler:
                ├── minor fault: page exists (page cache/COW) → map it, resume
                ├── major fault: must read from disk → block process, IO, resume
                └── invalid access → SIGSEGV → segfault/core dump
```

```bash
cat /proc/<pid>/maps          # the actual memory map of a process
cat /proc/<pid>/smaps | less  # per-mapping RSS/PSS/Dirty detail
```

**The RSS illusion:** `ps` RSS counts *shared* pages fully in every process — 10 processes sharing libc look 10× heavier than they are. **PSS** (proportional set size, in smaps) is the honest number.

---

## **11. The I/O Path — `read()` to Disk and Back**

```text
app: read(fd, buf, n)
   │
   ▼ syscall
VFS (virtual filesystem switch — same API for ext4/xfs/nfs/procfs)
   │
   ▼
Page Cache ──── hit? ──► copy to user buffer, done (RAM speed)
   │ miss
   ▼
Filesystem (ext4/xfs) — map file offset → block number
   │
   ▼
Block layer + IO scheduler (mq-deadline/none/bfq)
   │
   ▼
Device driver → disk/NVMe → DMA → kernel buffer
   │
   ▼
Page cache (now cached) → user buffer — process resumes
```

**The write path** — `write()` returns BEFORE data hits disk:

```text
write() → copy to page cache (dirty page) → return "success"
              │
              ├── pdflush/writeback threads flush later (dirty_ratio)
              ├── fsync() forces it NOW
              └── O_DIRECT bypasses cache entirely (databases use this)
```

**Why it matters:** "file copied but disk full next boot" — write sat in cache, never flushed, then OOM/reboot. `sync` and `fsync` exist for a reason. `free -h` showing low "available" is usually fine — the page cache is reclaimable.

---

## **12. Network Packet Path — Through the Kernel Stack**

**Inbound (packet arrives at NIC):**

```text
NIC → DMA → ring buffer → IRQ → driver (NAPI poll)
   │
   ▼
netfilter PREROUTING (conntrack, DNAT, mangle)
   │
   ▼
Routing decision ──── forward? ──► FORWARD chain → POSTROUTING → out
   │ local delivery
   ▼
INPUT chain (iptables/nftables filter)
   │
   ▼
TCP/UDP stack → socket receive buffer → app reads it
```

**Outbound (app sends):**

```text
app: send() → socket buffer → TCP stack (segments, retransmit queue)
   │
   ▼
OUTPUT chain (local process filter)
   │
   ▼
Routing decision → netfilter POSTROUTING (SNAT/MASQUERADE)
   │
   ▼
qdisc (queue discipline: pacing, shaping, tc) → driver → NIC
```

```bash
# Trace where a packet dies:
conntrack -L | grep <ip>            # connection tracking table
iptables -L -n -v                   # rule hit counters — which rules are dropping
nft list ruleset                    # modern equivalent
tc -s qdisc                         # queue stats — drops/overlimits
ss -tinp 'dst = :443'               # per-socket TCP internals (cwnd, rtt)
ethtool -S eth0                     # NIC-level drops (ring buffer overrun)
```

**The netfilter hooks** are exactly where `kube-proxy`, Docker port mapping, and CNI policy engines hang their rules — same machinery, different frontend.

---

## **13. Boot Sequence — Power Button to Login**

```text
Power on
  │
  ▼
Firmware (UEFI/BIOS) — POST, finds boot device
  │
  ▼
Bootloader (GRUB2) — loads kernel + initramfs into RAM
  │
  ▼
Kernel decompresses, mounts initramfs (early drivers),
pivots to real root filesystem
  │
  ▼
/sbin/init = PID 1 (systemd) — the ancestor of EVERYTHING
  │
  ▼
systemd: mounts filesystems, starts targets
(default.target → multi-user/graphical)
  │
  ▼
services, sockets, timers → getty → login → shell
```

```bash
systemd-analyze                # total boot time breakdown
systemd-analyze blame          # which service took longest
journalctl -b                  # logs since this boot
journalctl -b -1               # previous boot — post-crash forensics
systemctl list-dependencies    # unit dependency tree
```

---

## **14. Where Containers Plug In — The Kernel Hooks**

```text
docker run app
   │
   ▼ clone() with namespace flags
   ├── CLONE_NEWNS    mount ns  → own / view (overlay root)
   ├── CLONE_NEWUTS   hostname  → own hostname
   ├── CLONE_NEWIPC   IPC       → own shared memory/semaphores
   ├── CLONE_NEWPID   PID ns    → app is PID 1 inside
   ├── CLONE_NEWNET   net ns    → own interfaces/iptables/lo
   └── CLONE_NEWUSER  user ns   → root-in-container ≠ root-on-host
   │
   ▼ cgroup v2 attach
   ├── cpu.max          CPU quota/throttle
   ├── memory.max       memory limit → OOM-kill boundary
   ├── io.max           disk bandwidth limits
   └── pids.max         fork-bomb protection
   │
   ▼ security layers
   ├── seccomp-bpf      syscall filter (which syscalls allowed)
   ├── capabilities     split root powers (CAP_NET_ADMIN etc.)
   └── SELinux/AppArmor mandatory access control labels
```

**One command that proves it all:**

```bash
lsns -p <container_pid>     # list the actual namespaces a container joined
cat /proc/<pid>/cgroup      # which cgroup it lives in
```

---

## **15. DevOps Engineer's Linux Investigation Roadmap (12 Core Areas)**

| # | Investigation Area | Focus |
| --- | --- | --- |
| 01 | **Process management** | PID, PPID, threads, signals, process tree |
| 02 | **Namespaces** | PID, network, mount, UTS, IPC, user *(see `Container-Internals.md` §10.1)* |
| 03 | **Cgroups** | CPU, RAM, swap, I/O, process limits *(see `Container-Internals.md` §9–§10.2)* |
| 04 | **Filesystem and mounts** | Disks, partitions, mount points, Docker storage |
| 05 | **Networking** | Interfaces, routes, ports, sockets, DNS *(see `Networking-for-DevOps.md` §9)* |
| 06 | **Docker internals** | Images, containers, layers, volumes, networks *(see `Docker-Architecture.md` §15)* |
| 07 | **Systemd and services** | Service lifecycle, logs, dependencies |
| 08 | **Logs and troubleshooting** | Journal, application logs, kernel logs |
| 09 | **CPU and memory performance** | Load, RSS, cache, pressure, bottlenecks |
| 10 | **Security and permissions** | Users, groups, capabilities, ownership |
| 11 | **Storage and I/O** | Block devices, inode usage, disk latency |
| 12 | **Kubernetes internals** | Pods, nodes, kubelet, container runtime *(see `Kubernetes-Internals.md` §11)* |

**Six core foundations to master:**

* **Linux fundamentals:** Processes, `/proc`, `/sys`, permissions, filesystem.
* **Linux resource management:** Namespaces, cgroups v2, CPU, memory, and I/O.
* **Docker internals:** Container lifecycle, storage drivers, networking, volumes.
* **Linux networking:** TCP/IP, DNS, routing, sockets, firewall, and network namespaces.
* **Production troubleshooting:** Logs, monitoring, resource bottlenecks, and root-cause analysis.
* **Kubernetes internals:** Pods, kubelet, container runtime, CNI, CSI, and cgroups.

---

## **16. Process Management Investigation — One Step at a Time**

**When to use:** Application not starting, high CPU, zombie processes, process crashes, or unexpected parent processes.

```text
Application / Service
     │
     ▼
ps aux
     │
     ▼
Find PID
     │
     ▼
ps -p PID -f
     │
     ▼
pstree -ap PID
     │
     ▼
/proc/PID/
     │
     ▼
status / cmdline / exe / fd
     │
     ▼
Inspect process behavior
```

**Step 1. List all processes**

```bash
ps aux
```

**Step 2. Find a particular application**

```bash
ps aux | grep nginx
```

**Step 3. Inspect a specific process**

```bash
ps -p 3697 -f
```

**Step 4. Find parent and child processes**

```bash
pstree -ap 3697
```

**Step 5. See process details**

```bash
cat /proc/3697/status
```

**Step 6. See the actual command line**

```bash
cat /proc/3697/cmdline | tr '\0' ' '
```

**Step 7. See the executable path**

```bash
sudo readlink -f /proc/3697/exe
```

**Step 8. See open file descriptors**

```bash
sudo ls -l /proc/3697/fd/
```

**Step 9. See process resource limits**

```bash
cat /proc/3697/limits
```

**Step 10. See process threads**

```bash
ps -T -p 3697
```

**Important `/proc/PID/` paths:**

| Path | Information |
| --- | --- |
| `/proc/PID/status` | Process status and memory |
| `/proc/PID/cmdline` | Command arguments |
| `/proc/PID/exe` | Executable file |
| `/proc/PID/cwd` | Working directory |
| `/proc/PID/fd/` | Open file descriptors |
| `/proc/PID/maps` | Memory mappings |
| `/proc/PID/limits` | Resource limits |
| `/proc/PID/task/` | Threads |

**Combined Process Management Commands:**

```bash
ps aux
ps aux | grep nginx
ps -p 3697 -f
pstree -ap 3697
cat /proc/3697/status
cat /proc/3697/cmdline | tr '\0' ' '
sudo readlink -f /proc/3697/exe
sudo ls -l /proc/3697/fd/
cat /proc/3697/limits
ps -T -p 3697
```

---

## **17. Filesystem, Mounts & Storage I/O Investigation**

### 17.1 Filesystem and Mount Investigation

**When to use:** Disk full, container filesystem issues, volume mounting problems, missing files, or permission problems.

```text
Server / Container
     │
     ▼
lsblk
     │
     ▼
Identify disk and partition
     │
     ▼
df -h
     │
     ▼
Find mounted filesystem
     │
     ▼
findmnt
     │
     ▼
Inspect mount
  ├── /proc/mounts
  └── /proc/PID/mountinfo
        │
        ▼
Container mount investigation
```

**Step 1. List disks and partitions**

```bash
lsblk -f
```

**Step 2. Check filesystem usage**

```bash
df -h
```

**Step 3. Check inode usage**

```bash
df -i
```

**Step 4. Show mount points**

```bash
findmnt
```

**Step 5. Inspect filesystem mounts**

```bash
cat /proc/mounts
```

**Step 6. Inspect a specific process's mounts**

```bash
cat /proc/3219/mountinfo
```

**Step 7. Find large directories**

```bash
sudo du -xhd1 /var
```

**Step 8. Check Docker directory size**

```bash
sudo du -sh /var/lib/docker
```

**Step 9. Check largest log files**

```bash
sudo find /var/log -type f -size +100M -ls
```

**Critical Docker paths:**

| Path | Purpose |
| --- | --- |
| `/var/lib/docker/` | Docker data directory on a conventional installation |
| `/var/lib/docker/overlay2/` | Overlay filesystem layers |
| `/var/lib/docker/containers/` | Container metadata and logs |
| `/var/lib/docker/volumes/` | Docker-managed volumes |
| `/etc/docker/daemon.json` | Docker daemon configuration |

Check Docker's actual data root:

```bash
docker info --format '{{.DockerRootDir}}'
```

**Combined Filesystem & Mount Commands:**

```bash
lsblk -f
df -h
df -i
findmnt
cat /proc/mounts
cat /proc/3219/mountinfo
sudo du -xhd1 /var
sudo du -sh /var/lib/docker
sudo find /var/log -type f -size +100M -ls
docker info --format '{{.DockerRootDir}}'
```

---

### 17.2 Storage and Disk I/O Investigation

**When to use:** Database slow, disk utilization high, storage latency, or slow write operations.

```text
Disk performance issue
     │
     ▼
lsblk
     │
     ▼
Identify block device
     │
     ▼
iostat
     │
     ▼
Check I/O utilization and latency
     │
     ▼
iotop
     │
     ▼
Identify processes doing I/O
     │
     ▼
Inspect /proc/PID/io
     │
     ▼
Find source of I/O
```

**Step 1. List block devices**

```bash
lsblk
```

**Step 2. Check disk statistics**

```bash
iostat -xz 1 5
```

**Step 3. Check per-process I/O**

```bash
sudo iotop
```

**Step 4. Read process I/O counters**

```bash
cat /proc/3219/io
```

**Step 5. Check filesystem capacity**

```bash
df -h
```

**Step 6. Check inode usage**

```bash
df -i
```

**Step 7. Check disk usage by directory**

```bash
sudo du -xhd1 /var
```

**Step 8. Check open files for a process**

```bash
sudo lsof -p 3219
```

> [!TIP]
> * `df` tells you **filesystem capacity**.
> * `du` tells you **directory usage**.
> * `iostat` tells you **device-level performance**.
> * `/proc/PID/io` provides **process I/O counters**.

**Combined Storage & Disk I/O Commands:**

```bash
lsblk
iostat -xz 1 5
sudo iotop
cat /proc/3219/io
df -h
df -i
sudo du -xhd1 /var
sudo lsof -p 3219
```

---

## **18. Systemd, Logs, Kernel & Performance Investigation**

### 18.1 Systemd and Service Investigation

**When to use:** Docker daemon stopped, application service failing, service restarting repeatedly, or boot issues.

```text
Linux boot
     │
     ▼
systemd PID 1
     │
     ▼
Service unit
     │
     ▼
Service process
     │
     ▼
Service status
     │
     ▼
Logs
     │
     ▼
Troubleshoot failure
```

**Step 1. Check Docker service status**

```bash
sudo systemctl status docker
```

**Step 2. Start Docker**

```bash
sudo systemctl start docker
```

**Step 3. Restart Docker**

```bash
sudo systemctl restart docker
```

**Step 4. Enable Docker at boot**

```bash
sudo systemctl enable docker
```

**Step 5. List running services**

```bash
systemctl list-units --type=service
```

**Step 6. View service dependencies**

```bash
systemctl list-dependencies docker
```

**Step 7. View Docker logs**

```bash
sudo journalctl -u docker
```

**Step 8. View last 100 log lines**

```bash
sudo journalctl -u docker -n 100
```

**Step 9. Follow live logs**

```bash
sudo journalctl -u docker -f
```

**Step 10. View logs since boot**

```bash
sudo journalctl -b
```

**Combined Systemd Commands:**

```bash
sudo systemctl status docker
sudo systemctl start docker
sudo systemctl restart docker
sudo systemctl enable docker
systemctl list-units --type=service
systemctl list-dependencies docker
sudo journalctl -u docker
sudo journalctl -u docker -n 100
sudo journalctl -u docker -f
sudo journalctl -b
```

---

### 18.2 Logs and Kernel Investigation

**When to use:** OOM kills, kernel errors, unexpected reboots, or application failures.

**Step 1. View system logs with explanations**

```bash
sudo journalctl -xe
```

**Step 2. View kernel messages with timestamps**

```bash
sudo dmesg -T
```

**Step 3. Search for out-of-memory events**

```bash
sudo journalctl -k | grep -i oom
```

**Step 4. Search for killed processes**

```bash
sudo journalctl -k | grep -i 'killed process'
```

**Step 5. Check Docker container logs**

```bash
docker logs zomato-redis
```

**Step 6. Check Docker container log configuration**

```bash
docker inspect -f '{{json .HostConfig.LogConfig}}' zomato-redis
```

**Step 7. Check system boot history**

```bash
last reboot
```

> [!WARNING]
> A container can be killed by the kernel **OOM killer** even when its application logs do not explain the reason. Always check kernel logs (`journalctl -k` / `dmesg -T`).

**Combined Logs & Kernel Commands:**

```bash
sudo journalctl -xe
sudo dmesg -T
sudo journalctl -k | grep -i oom
sudo journalctl -k | grep -i 'killed process'
docker logs zomato-redis
docker inspect -f '{{json .HostConfig.LogConfig}}' zomato-redis
last reboot
```

---

### 18.3 CPU and Memory Performance Investigation

**When to use:** Server slow, CPU high, memory exhausted, or application latency.

```text
Performance issue
     │
     ▼
top / htop
     │
     ▼
Identify CPU or RAM bottleneck
  ├── free -h   ──► Inspect memory
  ├── vmstat    ──► Inspect system activity
  └── pidstat   ──► Inspect process activity
        │
        ▼
Identify bottleneck
```

**Step 1. Overall live performance**

```bash
top
```

**Step 2. Memory usage**

```bash
free -h
```

**Step 3. CPU and memory statistics**

```bash
vmstat 1 5
```

**Step 4. CPU architecture and core information**

```bash
lscpu
```

**Step 5. Detailed system memory counters**

```bash
cat /proc/meminfo
```

**Step 6. Load average**

```bash
uptime
```

**Step 7. Per-process CPU and memory activity**

```bash
pidstat 1 5
```

**Step 8. Top processes by memory**

```bash
ps aux --sort=-%mem | head
```

**Step 9. Top processes by CPU**

```bash
ps aux --sort=-%cpu | head
```

**Step 10. Detailed process memory summary**

```bash
cat /proc/3219/smaps_rollup
```

**Important `/proc/` performance paths:**

| Path | Information |
| --- | --- |
| `/proc/meminfo` | System memory |
| `/proc/loadavg` | Load average |
| `/proc/stat` | CPU statistics |
| `/proc/uptime` | System uptime |
| `/proc/PID/smaps_rollup` | Process memory summary |
| `/proc/pressure/` | System resource pressure |

**Combined Performance Commands:**

```bash
top
free -h
vmstat 1 5
lscpu
cat /proc/meminfo
uptime
pidstat 1 5
ps aux --sort=-%mem | head
ps aux --sort=-%cpu | head
cat /proc/3219/smaps_rollup
```

---

## **19. Linux Users, Permissions & Security Investigation**

**When to use:** Permission denied, Docker access problems, application unable to read files, or service running under the wrong user.

```text
Application process
     │
     ▼
Identify UID and GID
     │
     ▼
Check groups
     │
     ▼
Check file ownership
     │
     ▼
Check permissions
     │
     ▼
Check ACL
     │
     ▼
Check Linux capabilities
     │
     ▼
Find permission issue
```

**Step 1. Check current user**

```bash
whoami
```

**Step 2. Check user ID and group ID**

```bash
id
```

**Step 3. List users**

```bash
cat /etc/passwd
```

**Step 4. List groups**

```bash
cat /etc/group
```

**Step 5. Check file permissions**

```bash
ls -l /path/to/file
```

**Step 6. Check permissions along the full directory path**

```bash
namei -l /path/to/file
```

**Step 7. Check ACL permissions**

```bash
getfacl /path/to/file
```

**Step 8. Check process UID/GID**

```bash
cat /proc/3219/status
```

**Step 9. Check process Linux capabilities**

```bash
grep Cap /proc/3219/status
```

**Step 10. Check current user's sudo permissions**

```bash
sudo -l
```

**Important files:**

* `/etc/passwd` — user account information.
* `/etc/shadow` — protected password hashes.
* `/etc/group` — group definitions.
* `/etc/sudoers` — sudo configuration.
* `/proc/PID/status` — process UID, GID, and capability information.

**Combined Users & Permissions Commands:**

```bash
whoami
id
cat /etc/passwd
cat /etc/group
ls -l /path/to/file
namei -l /path/to/file
getfacl /path/to/file
cat /proc/3219/status
grep Cap /proc/3219/status
sudo -l
```

---

## **20. Master Linux Directory Map & Production Troubleshooting Matrix**

### 20.1 Most Important Linux Directories to Memorize

| Directory | What You Investigate |
| --- | --- |
| `/proc/` | Running processes and kernel information |
| `/sys/` | Kernel devices, drivers, and resource controls |
| `/sys/fs/cgroup/` | CPU, memory, I/O, and process limits |
| `/sys/class/net/` | Network interfaces |
| `/dev/` | Device files |
| `/etc/` | System configuration |
| `/var/log/` | Application and system logs |
| `/var/lib/docker/` | Docker persistent internal data |
| `/run/` | Runtime state, sockets, and PID files |
| `/tmp/` | Temporary files |
| `/home/` | User directories |
| `/boot/` | Kernel and bootloader files |
| `/mnt/` | Temporary mount points |
| `/opt/` | Optional application installations |

---

### 20.2 Production Troubleshooting — Which Path to Follow?

| Problem | Start Here | Then Investigate |
| --- | --- | --- |
| Container memory high | `docker stats` | cgroups → `memory.stat` |
| Container CPU high | `docker stats` | cgroups → `cpu.stat` |
| Container won't start | `docker ps -a` | `docker logs` → `inspect` |
| Application not responding | `ss -tulpn` | PID → logs → network |
| Port already occupied | `ss -lntp` | PID → process details |
| Disk full | `df -h` | `du` → `find` |
| Too many processes | `ps aux` | `pids.current` → `pids.max` |
| Container networking failure | `docker network inspect` | namespaces → routes |
| Container killed unexpectedly | `docker inspect` | `memory.events` → kernel logs |
| Docker daemon stopped | `systemctl status docker` | `journalctl` |
| Database slow | `top` | `iostat` → process I/O |
| Permission denied | `ls -l` | UID/GID → ACL → capabilities |

---

### 20.3 Final Combined Quick-Reference Commands

```bash
# Process inspection
ps aux
ps -ef
pstree -ap PID
cat /proc/PID/status
ls -l /proc/PID/fd/

# Docker inspection
docker ps -a
docker inspect CONTAINER
docker stats
docker logs CONTAINER
docker system df -v

# Cgroup resource inspection
cat /proc/PID/cgroup
cat memory.current
cat memory.max
cat memory.stat
cat cpu.stat
cat io.stat

# Networking inspection
ip addr
ip route
ss -tulpn
nsenter -t PID -n ip addr
curl -v URL

# Storage & mounts inspection
lsblk -f
df -h
df -i
du -sh PATH
findmnt

# Systemd, kernel logs & performance
systemctl status SERVICE
journalctl -u SERVICE -n 100
dmesg -T
free -h
vmstat 1 5
```


## **21. Hidden, Rare & Kernel-Level Diagnostic Commands**

Deep kernel inspection commands rarely used day-to-day, but irreplaceable when user-space tools lie or a box behaves inexplicably.

```bash
# Namespace surgery — enter any container/process context directly
# enter mount, UTS, IPC, net, and PID namespaces of <pid>
sudo nsenter -t <pid> -m -u -i -n -p -- sh
# run host ss inside a distroless container's netns (no tools needed in image)
sudo nsenter -t <pid> -n -- ss -tulpn
# spawn an isolated sandbox with private net & mount namespaces
unshare --net --mount --fork bash

# Live syscall, library & kernel-event tracing
# trace syscalls across threads with microsecond duration & network only
strace -ff -tt -T -e trace=network -p <pid>
strace -c -p <pid>  # summarize syscall counts, time %, and errors on exit
# trace dynamic library calls (SSL, libc) instead of syscalls
ltrace -f -p <pid>
perf top -g  # real-time CPU hotspot profiler with call graphs
# capture 15s system-wide stack samples for flamegraphs
perf record -F 99 -ag -- sleep 15 && perf report
# watch every process exec across the host with near-zero overhead
sudo bpftrace -e 'tracepoint:syscalls:sys_enter_execve { printf("%s %s\n", comm, str(args->filename)); }'

# eBPF, audit & kernel crash forensics
# list every loaded eBPF program (XDP, TC, Cilium, Tetragon)
sudo bpftool prog list
sudo bpftool map list  # inspect live eBPF kernel maps
# show recent SELinux denials that broke a service
sudo ausearch -m avc -ts recent
# search auditd watch rules with human-readable UIDs/timestamps
sudo ausearch -k sshd_config -i
# read kernel logs from the PREVIOUS boot (post-panic / OOM reboot)
sudo journalctl -k -b -1
# check human-timestamped OOM kills, GPU Xid, NIC resets, hardware errors
dmesg -T | grep -iE 'oom|killed|xid|reset|mce'
slabtop -o  # inspect kernel slab cache growth (dentry/inode/ext4 leaks)
# Linux PSI (Pressure Stall Information) — exact % of stalled tasks
cat /proc/pressure/cpu /proc/pressure/memory

# /proc/sys/vm/drop_caches & why `sudo echo 1 > ...` gives Permission denied!
# WRONG: shell opens `>` redirect BEFORE sudo runs (runs as non-root!)
# sudo echo 1 > /proc/sys/vm/drop_caches    # -> bash: Permission denied
# RIGHT: flush dirty pages with sync first, then write via sudo tee
sync && echo 1 | sudo tee /proc/sys/vm/drop_caches  # free pagecache
sync && echo 2 | sudo tee /proc/sys/vm/drop_caches  # free slab (dentry/inode)
sync && echo 3 | sudo tee /proc/sys/vm/drop_caches  # free pagecache + slab
echo 4 | sudo tee /proc/sys/vm/drop_caches  # silence drop_caches dmesg logs
# Alternative without spawning sudo su:
sudo sh -c 'sync; echo 3 > /proc/sys/vm/drop_caches'

# Live kernel VM, OOM & file-limit knobs (temporary until persisted in sysctl.d)
echo 10 | sudo tee /proc/sys/vm/swappiness  # prefer RAM over swap
echo 0 | sudo tee /proc/sys/vm/panic_on_oom  # OOM-kill instead of panic
# Protect a critical daemon (e.g. sshd) from OOM killer (-1000 = never kill)
echo -1000 | sudo tee /proc/$(pgrep -o sshd)/oom_score_adj
# Show top 10 processes most likely to be killed by the OOM killer
for p in /proc/[0-9]*; do printf "%4s %s\n" "$(cat $p/oom_score 2>/dev/null)" "$(cat $p/comm 2>/dev/null)"; done | sort -rn | head
cat /proc/<pid>/smaps_rollup  # true PSS (shared memory counted honestly!)
cat /proc/<pid>/environ | tr '\0' '\n'  # live env vars of a running PID
cat /proc/sys/fs/file-nr  # allocated / unused / max kernel file descriptors
echo 524288 | sudo tee /proc/sys/fs/inotify/max_user_watches  # fix ENOSPC watch errs
# Emergency disk-sync (SysRq) if shell/systemd hangs (if sysrq enabled)
echo s | sudo tee /proc/sysrq-trigger  # sync all mounted filesystems
```

> [!TIP]
> `cat /proc/pressure/memory` detects memory thrashing **minutes before** the OOM killer fires — look at `some avg10` > 10% or any non-zero `full avg10`.

> [!WARNING]
> **`drop_caches` explained:** `1` drops pagecache, `2` drops reclaimable slabs (dentries & inodes), `3` drops both, and `4` does **not** free extra memory — it sets the kernel quiet flag (`fs/drop_caches.c`) so future drops stop logging `drop_caches: N` to `dmesg`. Always run `sync` first, and remember it causes a temporary I/O spike while caches refill (use it for benchmarking or brief relief, never as a cron "memory fix").

---

## **Learning Resources**

* 🔗 [Linux Performance — Brendan Gregg](https://www.brendangregg.com/linuxperf.html)
* 📦 [USE Method](https://www.brendangregg.com/usemethod.html) — Utilization/Saturation/Errors debugging
* 🛠️ [cgroups v2 docs](https://docs.kernel.org/admin-guide/cgroup-v2.html)
