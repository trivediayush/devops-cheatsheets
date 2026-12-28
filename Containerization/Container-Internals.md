# Container Internals — How It Actually Works

**"Docker" isn't magic — it's Linux namespaces + cgroups + a filesystem trick.** Understanding this layer is the difference between debugging a container issue and guessing at it.

---

## **1. The Three Linux Ingredients**

| Mechanism | Job | Kernel feature |
| --- | --- | --- |
| **Namespaces** | Isolation — what the process *sees* | `mount, net, pid, uts, ipc, user, cgroup, time` |
| **cgroups** | Limits — what the process *gets* (CPU, memory, IO, PIDs) | cgroup v2 unified hierarchy |
| **OverlayFS** | Filesystem — layered image stack as one view | union mount filesystem |

A container = a normal process started with `clone()` namespace flags + cgroup limits + an overlay mount as its rootfs. No hypervisor, no guest kernel. That's the whole trick.

```bash
lsns                        # see the namespaces your containers create
lsns -p <container-pid>
nsenter -t <pid> -n         # step inside a container's network namespace
cat /proc/<pid>/cgroup      # which cgroups it belongs to
```

---

## **2. Namespaces — Each One, With the Gotcha**

| Namespace | Isolates | Production gotcha |
| --- | --- | --- |
| `mnt` | Mount table — container sees its own `/` | `hostPath` mounts punch holes through it |
| `net` | Interfaces, IPs, iptables, route table | Container "localhost" ≠ host localhost — binding to `127.0.0.1` breaks external access |
| `pid` | Process tree — container's PID 1 | PID 1 doesn't reap zombies or get default signals → use `--init` (tini) |
| `uts` | Hostname/domainname | Trivial — but explains why pods have pod-name hostnames |
| `ipc` | Shared memory, semaphores | `shareProcessNamespace: true` in K8s merges this between containers |
| `user` | UID/GID mapping | **Rootless containers** — UID 0 inside maps to unprivileged UID outside |
| `cgroup` | View of cgroup filesystem | K8s `requests/limits` live here |
| `time` | System clock offset | Rarely used — clock is still shared |

```bash
unshare --net --pid --mount --fork bash    # DIY "container" in one command
ip netns add test && ip netns exec test ip link   # named net namespace
```

---

## **3. cgroups v2 — The Limit Machinery**

```text
/sys/fs/cgroup/<slice>/<container>/
  cpu.max          → "200000 100000" = 2 cores quota per 100ms period
  cpu.stat         → nr_throttled, throttled_usec  ← THE throttling metric
  memory.max       → hard memory limit → OOMKill on breach
  memory.current   → current usage
  memory.events    → oom, oom_kill counters
  pids.max         → fork-bomb protection
  io.max           → IO bandwidth limits
```

**Q: App throttled while node CPU is idle?**
A: `cpu.max` quota is time-budget based, not core-count based — hitting `limits.cpu: 500m` throttles at half a core regardless of idle capacity. Check `cpu.stat.nr_throttled`. This is the #1 hidden cause of "random" K8s latency.

**Q: Memory limit hit → what exactly happens?**
A: cgroup OOM-killer (not node OOM) kills the process → container exits `137`. Node-level OOM (all containers + system compete) is a different, rarer event.

---

## **4. The Runtime Stack — Who Does What**

```text
docker CLI
  → containerd  (image pull, unpack, snapshot management — the "container engine")
    → runc      (OCI runtime spec: creates namespaces/cgroups, execs your process)
      → your process
```

| Component | Role | Where you meet it |
| --- | --- | --- |
| **OCI Image spec** | Image format (manifest + layers + config) | Any `docker pull` result |
| **OCI Runtime spec** | How to start a container (config.json + rootfs) | `runc`, `crun` |
| **containerd** | Daemon: pulls, stores, runs images via runc | `ctr`, `nerdctl` CLIs |
| **runc / crun** | The actual process spawner (C vs C++ impls) | Invisible — until it crashes |
| **CRI-O** | Kubernetes-native containerd alternative | OpenShift default |
| **K8s CRI** | Kubelet ↔ containerd/CRI-O via gRPC | "container runtime" choice in K8s |

> [!NOTE]
> **Docker (the product)** = CLI + BuildKit + containerd + nice UX. **Kubernetes doesn't need Docker** — it uses containerd/CRI-O directly via the CRI. That's why "dockershim removal" changed nothing about images.

```bash
crictl ps                     # CRI-level containers on a K8s node
ctr -n k8s.io images ls       # images containerd knows about
runc list                     # running containers at the runtime level
docker inspect <id> | grep -i runtime
```

---

## **5. Image Anatomy — Layers, Manifests, Digests**

```text
image.tar = manifest.json + config.json + layer1.tar.gz + layer2.tar.gz ...
```

* Each Dockerfile instruction that changes the fs (`RUN`, `COPY`, `ADD`) → one **layer** (content-addressed by hash — that's the cache).
* **Manifest** = which layers + config (env, cmd, user). **Image digest** = hash of the manifest — the *real* identity.
* `tag` (`:latest`) is a mutable pointer; `digest` (`@sha256:...`) is immutable. **Pin by digest in prod.**
* Multi-arch images = manifest *list* pointing to per-arch images (`docker buildx` produces them).

```bash
docker image inspect <img> | jq '.[0].RepoTags, .[0].RepoDigests'
docker history <img>               # see layer sizes
dive <img>                         # interactive layer explorer — find bloat
crane digest <img>                 # digest without pulling
```

**Layer gotcha:** `RUN apt-get install foo` then a later `RUN rm foo` — the data is *still in the image* (earlier layer). Secrets `COPY`d then deleted are still extractable from layer history. Delete secrets in the same layer or use BuildKit secrets (`--mount=type=secret`).

---

## **6. OverlayFS — The Copy-on-Write Trick**

```text
lowerdir = image layers (read-only, shared between containers)
upperdir = container's writable layer
merged   = what the container sees
```

* Shared lower layers = why 100 nginx containers don't cost 100× storage.
* Writes go to the thin upper layer → slow for write-heavy workloads (DBs should use volumes, which bypass overlay).
* `docker system df` shows the real overlay accounting.

---

## **7. Isolation Gaps — What Containers DON'T Isolate**

| Shared with host | Implication |
| --- | --- |
| **Kernel** | Kernel exploits escape the container; all containers share syscall surface → seccomp/AppArmor exist |
| **Kernel subsystems** | `/proc`, `/sys` values are host's (containers see host CPU/mem unless tools fake it — JVM/Go used to misread this) |
| **Clock** | One wall clock, no time isolation |
| **Capabilities** | `CAP_SYS_ADMIN`, `CAP_NET_ADMIN` ≈ root on the host. `--privileged` = no isolation at all |
| **User namespace** | Container `root` = host `root` by default (UID 0 inside = UID 0 outside) → use `USER` + rootless |

```bash
# Quick isolation audit
docker inspect <img> | jq '.[0].Config.User'          # empty = running as root!
docker inspect <id> | jq '.[0].HostConfig.Privileged'
```

**The mental model for interviews:** VM = hardware virtualization (separate kernel, real isolation). Container = process virtualization (shared kernel, namespace isolation). Container on VM = belt + suspenders — the standard cloud model.

---

## **8. Rootless & User Namespaces**

```bash
# Docker rootless mode
dockerd-rootless-setuptool.sh install

# Check the UID mapping
cat /etc/subuid /etc/subgid          # "alice:100000:65536" = UIDs 100000-165535 map to container 0-65535
```

Inside a rootless container, "root" is host UID 100000 — even a container escape lands as an unprivileged user. Podman does this by default; Docker needs `userns-remap` or rootless mode. This is why Podman is the default on RHEL/Fedora.

---

## **9. Container Memory Investigation — Process to Cgroup Walkthrough**

A step-by-step lab tracing a running Docker container from its name to its host PID, `/proc/PID/cgroup`, and actual kernel memory accounting files under `/sys/fs/cgroup/`.

### 9.1 Complete Architecture

```text
Docker container (zomato-redis / nginx-server)
     │
     ▼ docker inspect
Container host PID  (Redis: 3219  |  Nginx: 3697)
     │
     ▼ Linux process information
/proc/PID/   (cgroup, status, mountinfo, ns)
     │
     ▼ read cgroup membership
/proc/PID/cgroup
  → 0::/system.slice/docker-CONTAINER_ID.scope
     │
     ▼ resolve cgroup path
/sys/fs/cgroup/system.slice/docker-CONTAINER_ID.scope/
     │
     ▼ read container memory files
  ├── memory.current
  ├── memory.max
  ├── memory.stat
  └── memory.peak
```

This is the complete process-to-memory path from a Docker container to the Linux kernel's cgroup accounting files.

---

### 9.2 Path A: Redis — Process-Based Approach (`zomato-redis`)

**Step 1. Find the container's host PID**

```bash
docker inspect -f '{{.State.Pid}}' zomato-redis
```

Output:

```text
3219
```

Meaning: Redis's main process runs as PID `3219` on the Ubuntu host.

**Step 2. Verify the process**

```bash
ps -p 3219 -f
```

Output:

```text
UID    PID   PPID   CMD
999    3219  3196   redis-server *:6379
```

**Step 3. Inspect namespaces**

```bash
sudo lsns -p 3219
```

> [!IMPORTANT]
> Namespaces isolate resources such as networking, processes, mounts, and hostnames. They are **not** the mechanism that reports container memory usage.

**Step 4. Enter the process directory**

```bash
cd /proc/3219
```

**Step 5. Read its cgroup membership**

```bash
cat /proc/3219/cgroup
```

Output:

```text
0::/system.slice/docker-4a7163a28815363cc5c5aea1c4fc1bb7e9fa21faf4f79a56ea7a0a70bdd712f1.scope
```

This tells you Redis belongs to this cgroup:

```text
/system.slice/docker-4a7163a28815363cc5c5aea1c4fc1bb7e9fa21faf4f79a56ea7a0a70bdd712f1.scope
```

**Step 6. Go to the cgroup filesystem**

```bash
cd /sys/fs/cgroup
```

**Step 7. Enter `system.slice`**

```bash
cd system.slice
```

**Step 8. Enter Redis's Docker cgroup**

```bash
cd docker-4a7163a28815363cc5c5aea1c4fc1bb7e9fa21faf4f79a56ea7a0a70bdd712f1.scope
```

**Step 9. Read memory information**

Current memory usage:

```bash
cat memory.current
```

Output:

```text
9183232
```

Approximately **8.76 MiB**.

Configured memory limit:

```bash
cat memory.max
```

Output:

```text
max
```

This means Redis has no explicit memory limit configured through this cgroup.

Detailed memory breakdown:

```bash
cat memory.stat
```

Peak memory usage (where supported):

```bash
cat memory.peak
```

---

### 9.3 Path B: Nginx — Process-Based Approach (`nginx-server`)

Same investigation for Nginx — notice it has a different host PID and a different cgroup scope.

**Step 1. Find the container's host PID**

```bash
docker inspect -f '{{.State.Pid}}' nginx-server
```

Output:

```text
3697
```

**Step 2. Verify the process**

```bash
ps -p 3697 -f
```

**Step 3. Inspect namespaces**

```bash
sudo lsns -p 3697
```

**Step 4. Enter its `/proc` directory**

```bash
cd /proc/3697
```

**Step 5. Read cgroup membership**

```bash
cat cgroup
```

Output:

```text
0::/system.slice/docker-596ecd8a21731834938b28660e78af6b36290dd57bf8a38220175f1f41813f62.scope
```

Notice that this is a different container ID from Redis.

**Step 6. Go to the cgroup filesystem**

```bash
cd /sys/fs/cgroup
```

**Step 7. Enter `system.slice`**

```bash
cd system.slice
```

**Step 8. Enter Nginx's Docker cgroup**

```bash
cd docker-596ecd8a21731834938b28660e78af6b36290dd57bf8a38220175f1f41813f62.scope
```

**Step 9. Check memory limit**

```bash
cat memory.max
```

Output:

```text
536870912
```

Convert bytes to MiB:

```text
536870912 / (1024 × 1024) = 512 MiB
```

This matches a `--memory=512m` limit configured when creating the container.

---

### 9.4 Path C: Direct Docker Approach (Without Manually Finding PID)

You do not need to navigate `/proc` first if you already know the container ID:

```text
Docker container name
     │
     ▼ docker inspect
Container ID
     │
     ▼ direct cgroup path
/sys/fs/cgroup/system.slice/docker-ID.scope/
     │
     ▼ read files
memory.current, memory.max, memory.stat
```

**Step 1. Get the full container ID**

```bash
docker inspect -f '{{.Id}}' zomato-redis
```

**Step 2. Go to the systemd slice directory**

```bash
cd /sys/fs/cgroup/system.slice/
```

**Step 3. Enter the container's cgroup directory**

```bash
cd docker-4a7163a28815363cc5c5aea1c4fc1bb7e9fa21faf4f79a56ea7a0a70bdd712f1.scope
```

**Step 4. Read current memory usage**

```bash
cat memory.current
```

**Step 5. Read configured memory limit**

```bash
cat memory.max
```

**Step 6. Read memory breakdown**

```bash
cat memory.stat
```

> [!NOTE]
> This direct path assumes the `systemd` cgroup layout (`system.slice/docker-ID.scope`). Other Linux hosts can use a different cgroup mount or layout — always verify with `/proc/PID/cgroup`.

---

### 9.5 Every Important Cgroup v2 Memory File

| File | Meaning |
| --- | --- |
| `memory.current` | Current cgroup memory usage in bytes |
| `memory.max` | Maximum permitted memory |
| `memory.peak` | Peak memory usage (where supported) |
| `memory.stat` | Detailed memory breakdown |
| `memory.events` | Memory limit and OOM events |
| `memory.swap.current` | Current swap usage |
| `memory.swap.max` | Maximum swap allowance |
| `memory.pressure` | Memory pressure information (PSI) |

**Important distinction:**

* `ps aux` shows process-level **RSS** and **VSZ**.
* `memory.current` shows **cgroup memory usage**.
* `docker stats` displays Docker's **container-level resource statistics**.

These numbers are not necessarily identical.

---

### 9.6 What Happens When You Use Docker `--memory`?

```bash
docker run -d \
  --name nginx-test \
  --memory=512m \
  nginx:latest
```

Docker configures the container's cgroup memory limit, and the kernel exposes that configuration through:

```bash
cat memory.max
```

Expected output:

```text
536870912
```

Without an explicit memory limit, you may see:

```text
max
```

> [!NOTE]
> Seeing `max` does **not** mean the container can consume unlimited physical RAM. Host memory availability and other system constraints still apply.

---

### 9.7 Master Flowchart: Redis vs Nginx vs Any Container

```text
                Docker container name
                         │
                         ▼
                   docker inspect
                  /              \
                 ▼                ▼
          Container ID         Host PID
               │                  │
               │                  ▼
               │             ps -p PID -f
               │                  │
               │                  ▼
               │            sudo lsns -p PID
               │                  │
               │                  ▼
               │              /proc/PID/
               │                  │
               │                  ▼
               │              cat cgroup
               │                  │
               ▼                  ▼
     Identify Docker ID   Read cgroup membership
           scope                  path
               \                  /
                ▼                ▼
             Resolve cgroup directory
                         │
                         ▼
                  /sys/fs/cgroup/
                         │
                         ▼
                   system.slice/
                         │
                         ▼
            docker-CONTAINER_ID.scope/
             ├── memory.current
             ├── memory.max
             ├── memory.stat
             ├── memory.peak
             └── memory.events
```

---

### 9.8 Key Takeaways — Test Your Understanding

* `/proc/PID` tells you about a **process**.
* `/proc/PID/cgroup` tells you **which cgroup** the process belongs to.
* `/sys/fs/cgroup` contains the actual **cgroup resource-control and accounting files**.
* `lsns` is useful for understanding **isolation**, but it does **not** tell you the container's memory size — follow the cgroup path for memory accounting.

---

### 9.9 Combined Quick-Reference Commands (Any Container)

Replace `CONTAINER_NAME` and `PID` with your container's actual values. For future-proofing, use the cgroup path reported by `/proc/PID/cgroup` rather than assuming every host uses `system.slice`.

```bash
# 1. Find container ID
docker inspect -f '{{.Id}}' CONTAINER_NAME

# 2. Find host PID
docker inspect -f '{{.State.Pid}}' CONTAINER_NAME

# 3. Verify process
ps -p PID -f

# 4. Check namespaces
sudo lsns -p PID

# 5. Read cgroup membership
cat /proc/PID/cgroup

# 6. Check Docker cgroup directories
sudo ls /sys/fs/cgroup/system.slice/

# 7. Enter the matching docker-ID.scope directory
# cd /sys/fs/cgroup/system.slice/docker-CONTAINER_ID.scope

# 8. Read memory details
cat memory.current
cat memory.max
cat memory.stat
cat memory.peak
cat memory.events
```

---

## **10. Namespace & Cgroup Investigation Roadmap**

### 10.1 Namespace Investigation

**When to use:** Container isolation, networking issues, different hostnames, or process visibility problems.

```text
Container PID
     │
     ▼
sudo lsns -p PID
     │
     ▼
Identify namespace types
     │
     ▼
/proc/PID/ns/
     │
     ▼
Compare with host namespaces
     │
     ▼
nsenter -t PID -n
     │
     ▼
Inspect container network
```

**Step 1. List all namespaces**

```bash
sudo lsns
```

**Step 2. Find namespaces for a process**

```bash
sudo lsns -p 3219
```

**Step 3. Inspect namespace links**

```bash
sudo ls -l /proc/3219/ns/
```

**Step 4. Compare host and container network namespaces**

```bash
readlink /proc/1/ns/net
```

```bash
readlink /proc/3219/ns/net
```

**Step 5. Run a network command inside the container's network namespace**

```bash
sudo nsenter -t 3219 -n ip addr
```

**Step 6. Inspect routes in that namespace**

```bash
sudo nsenter -t 3219 -n ip route
```

> [!TIP]
> Remember the trio:
> * `lsns` = list namespaces.
> * `/proc/PID/ns/` = namespace references.
> * `nsenter` = execute a command inside a selected namespace.

**Combined Namespace Commands:**

```bash
sudo lsns
sudo lsns -p 3219
sudo ls -l /proc/3219/ns/
readlink /proc/1/ns/net
readlink /proc/3219/ns/net
sudo nsenter -t 3219 -n ip addr
sudo nsenter -t 3219 -n ip route
```

---

### 10.2 Cgroups Investigation — CPU, RAM, I/O & PIDs

Expand from memory accounting to CPU bandwidth, block-device I/O, swap, process limits, and pressure stall information (PSI).

```text
Container PID
     │
     ▼
/proc/PID/cgroup
     │
     ▼
Resolve cgroup directory
     │
     ▼
/sys/fs/cgroup/
  ├── CPU       ──► cpu.max / cpu.stat
  ├── Memory    ──► memory.current / memory.max
  ├── I/O       ──► io.stat / io.max
  └── Processes ──► pids.current / pids.max
```

**Step 1. Check CPU bandwidth limit**

```bash
cat cpu.max
```

**Step 2. Check CPU usage and throttling stats**

```bash
cat cpu.stat
```

**Step 3. Check CPU weight**

```bash
cat cpu.weight
```

**Step 4. Check current memory usage**

```bash
cat memory.current
```

**Step 5. Check memory limit**

```bash
cat memory.max
```

**Step 6. Check detailed memory breakdown**

```bash
cat memory.stat
```

**Step 7. Check memory limit and OOM events**

```bash
cat memory.events
```

**Step 8. Check disk I/O stats**

```bash
cat io.stat
```

**Step 9. Check disk I/O limits**

```bash
cat io.max
```

**Step 10. Check current process/thread count**

```bash
cat pids.current
```

**Step 11. Check max process/thread limit**

```bash
cat pids.max
```

**Step 12. Check current swap usage**

```bash
cat memory.swap.current
```

**Step 13. Check max swap allowance**

```bash
cat memory.swap.max
```

**Step 14. Check CPU, memory, and I/O pressure**

```bash
cat cpu.pressure
```

```bash
cat memory.pressure
```

```bash
cat io.pressure
```

**Key differences:**

* `cpu.max` controls **CPU bandwidth**.
* `memory.max` controls **memory usage**.
* `io.max` controls **block-device I/O limits**.
* `pids.max` controls the **maximum number of processes and threads** in the cgroup.

**Combined Cgroup Commands:**

```bash
# CPU configuration
cat cpu.max
cat cpu.stat
cat cpu.weight

# Memory
cat memory.current
cat memory.max
cat memory.stat
cat memory.events

# Disk I/O
cat io.stat
cat io.max

# Process count
cat pids.current
cat pids.max

# Swap
cat memory.swap.current
cat memory.swap.max

# Pressure
cat cpu.pressure
cat memory.pressure
cat io.pressure
```


## **11. Hidden, Rare & Low-Level Runtime Commands**

```bash
# Direct containerd (ctr) & OCI runtime (runc) inspection
# list raw Kubernetes containers directly in containerd
sudo ctr -n k8s.io containers list
# read raw cgroup CPU, memory, and I/O counters from containerd
sudo ctr -n k8s.io tasks metrics <container-id>
# inspect overlayfs snapshot storage per container
sudo ctr -n k8s.io snapshots usage
sudo runc list  # list every low-level OCI container tracked by runc
# print exact PID, bundle path, status & annotations
sudo runc state <container-id>
# stream raw cgroup v2 stats & OOM notifications
sudo runc events --stats <container-id>

# Cgroup v2 & filesystem boundary checks
systemd-cgls --no-pager  # draw full host cgroup hierarchy tree
# check high/max/oom/oom_kill counters directly from kernel
cat /sys/fs/cgroup/memory.events
# print inode IDs of every namespace (same inode = shared namespace!)
ls -l /proc/<pid>/ns/
# inspect exact lowerdir/upperdir/workdir mounts backing containers
findmnt -t overlay
```

---

## **Learning Resources**

* 🔗 [Containers from Scratch — Liz Rice talk/code](https://github.com/lizrice/containers-from-scratch)
* 📦 [OCI Specifications](https://github.com/opencontainers)
* 🛠️ [containerd docs](https://containerd.io/docs/)
* 🧪 [dive — image layer explorer](https://github.com/wagoodman/dive)
