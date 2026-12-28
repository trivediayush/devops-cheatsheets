# DevOps Python Libraries Cheatsheet

Beyond the standard library and `boto3`, production DevOps automation relies on a tight set of Python libraries: **`psutil`** for system & process telemetry, **`paramiko`/`fabric`** for SSH fleets, **`httpx`/`requests`** for resilient HTTP, **`typer`/`rich`** for internal CLIs, **`ruamel.yaml`/`jinja2`** for config templating, **`docker`/`kubernetes`** SDKs, **`tenacity`**, **`prometheus_client`**, **`structlog`**, **`cryptography`**, **`dnspython`**, and **`watchdog`**.

| Library | DevOps Job | Install |
| --- | --- | --- |
| `psutil` | CPU, RAM, disk, network, processes & sensors | `uv pip install psutil` |
| `paramiko` / `fabric` | SSH commands, SFTP & multi-host fleets | `uv pip install paramiko fabric` |
| `httpx` / `requests` | Resilient HTTP clients, pools & async checks | `uv pip install httpx requests` |
| `typer` / `rich` | Typed CLIs, tables, progress bars & logs | `uv pip install typer rich` |
| `ruamel.yaml` / `jinja2` | Comment-preserving YAML & config rendering | `uv pip install ruamel.yaml jinja2` |
| `docker` / `kubernetes` | Container & cluster automation SDKs | `uv pip install docker kubernetes` |
| `tenacity` | Exponential backoff, jitter & retries | `uv pip install tenacity` |
| `prometheus_client` | Custom metrics for jobs & sidecars | `uv pip install prometheus-client` |
| `structlog` | Structured JSON logs for Loki / ELK | `uv pip install structlog` |
| `cryptography` | X.509 / TLS cert inspection & signing | `uv pip install cryptography` |
| `dnspython` | A/AAAA/CNAME/TXT/SRV & DNS propagation | `uv pip install dnspython` |
| `watchdog` | React to file changes / auto-reload configs | `uv pip install watchdog` |

---

## **1. `psutil` — System, Network & Process Monitoring**

Cross-platform Linux/macOS/Windows API over `/proc` and OS counters — the standard way to write health agents, watchdogs, and diagnostic dumpers without parsing brittle shell output.

```python
import datetime as dt
import psutil

# CPU & Load Average
cpu_pct = psutil.cpu_percent(interval=1.0)         # total % over 1s
per_core = psutil.cpu_percent(interval=0.5, percpu=True)
phys_cores = psutil.cpu_count(logical=False)
log_cores = psutil.cpu_count(logical=True)
load_1, load_5, load_15 = psutil.getloadavg()        # POSIX 1/5/15m load

# Memory & Swap (bytes — divide by 1024**3 for GiB)
vm = psutil.virtual_memory()
print(f"RAM {vm.percent}% used ({vm.available / 1024**3:.2f} GiB free)")
sw = psutil.swap_memory()
print(f"Swap {sw.percent}% used ({sw.used / 1024**2:.1f} MiB)")

# Disks & I/O counters
disk = psutil.disk_usage("/")
print(f"/ {disk.percent}% ({disk.free / 1024**3:.1f} GiB free)")
for p in psutil.disk_partitions(all=False):
    print(p.device, p.mountpoint, p.fstype)
io = psutil.disk_io_counters()
print(f"read={io.read_bytes} write={io.write_bytes}")

# Network I/O, Interfaces & Open Sockets
net = psutil.net_io_counters()
print(f"tx={net.bytes_sent} rx={net.bytes_recv} drop={net.dropin}")
for iface, stats in psutil.net_if_stats().items():
    if stats.isup:
        print(f"UP {iface} speed={stats.speed}Mbps mtu={stats.mtu}")

# Listening TCP sockets (PID requires root/same-user privileges)
for c in psutil.net_connections(kind="tcp"):
    if c.status == psutil.CONN_LISTEN and c.laddr:
        print(f"LISTEN {c.laddr.ip}:{c.laddr.port} pid={c.pid}")

# Boot time & logged-in users
boot = dt.datetime.fromtimestamp(psutil.boot_time(), dt.timezone.utc)
print("Booted:", boot.isoformat(), "Users:", len(psutil.users()))
```

### **Fast Process Inspection (`oneshot()` avoids repeated syscalls)**

```python
import psutil

def top_processes(limit: int = 5, by: str = "rss") -> list[dict]:
    procs = []
    attrs = ["pid", "name", "username", "cmdline", "memory_info", "status"]
    for p in psutil.process_iter(attrs):
        try:
            with p.oneshot():
                info = p.info
                rss_mb = (info["memory_info"].rss / 1024**2
                          if info["memory_info"] else 0.0)
                procs.append({
                    "pid": info["pid"],
                    "name": info["name"],
                    "user": info["username"],
                    "rss_mb": round(rss_mb, 1),
                    "status": info["status"],
                })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue
    return sorted(procs, key=lambda r: r["rss_mb"], reverse=True)[:limit]

for row in top_processes():
    print(row)
```

| `psutil` Attribute / Method | What It Returns |
| --- | --- |
| `virtual_memory().available` | True usable RAM (includes reclaimable page cache) |
| `Process(pid).open_files()` | Open file handles (spots FD leaks before EMFILE) |
| `Process(pid).net_connections()` | Sockets owned by a single service PID |
| `Process(pid).num_fds()` | Open descriptor count (Linux/POSIX) |
| `Process(pid).cpu_times()` | `user`, `system`, `children_user` seconds |
| `psutil.wait_procs(list, timeout=10)` | Graceful SIGTERM wait → returns `(gone, alive)` |
| `psutil.sensors_temperatures()` | Hardware thermal readings (Linux hosts) |

> [!TIP]
> Always check `virtual_memory().available` (not `free`) when alerting on Linux RAM exhaustion — Linux intentionally fills `free` RAM with disk cache that gets reclaimed instantly.

---

## **2. `paramiko` & `fabric` — SSH & Remote Fleet Ops**

```python
import paramiko

def ssh_exec(host: str, user: str, key_path: str, cmd: str) -> str:
    client = paramiko.SSHClient()
    client.load_system_host_keys()     # verify known_hosts — never AutoAdd!
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    try:
        client.connect(
            hostname=host,
            username=user,
            key_filename=key_path,
            timeout=10,
        )
        _, stdout, stderr = client.exec_command(cmd, timeout=30)
        code = stdout.channel.recv_exit_status()
        out = stdout.read().decode().strip()
        if code != 0:
            raise RuntimeError(f"{host} exit={code}: {stderr.read().decode()}")
        return out
    finally:
        client.close()
```

```python
# fabric — higher-level SSH runner across a server fleet
from fabric import SerialGroup

group = SerialGroup("web-1.internal", "web-2.internal", user="ops")
for conn, result in group.run("systemctl is-active nginx", hide=True).items():
    print(conn.host, result.stdout.strip())
```

---

## **3. `httpx` & `requests` — Resilient HTTP Clients**

```python
import asyncio
import httpx
from requests import Session
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

# requests — production Session with retries & connection pooling
def make_session() -> Session:
    s = Session()
    retry = Retry(
        total=4,
        backoff_factor=0.5,
        status_forcelist=[429, 500, 502, 503, 504],
        allowed_methods=["GET", "HEAD", "OPTIONS"],   # safe retries only
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=20, pool_maxsize=20)
    s.mount("https://", adapter)
    s.mount("http://", adapter)
    return s

# httpx — async concurrent health probes across many endpoints
async def check_urls(urls: list[str]) -> list[tuple[str, int]]:
    limits = httpx.Limits(max_connections=50, max_keepalive_connections=20)
    async with httpx.AsyncClient(timeout=5.0, limits=limits) as client:
        async def probe(u: str) -> tuple[str, int]:
            try:
                r = await client.get(u)
                return u, r.status_code
            except httpx.HTTPError:
                return u, 0
        return await asyncio.gather(*(probe(u) for u in urls))
```

---

## **4. `typer`, `click` & `rich` — Internal DevOps CLIs**

```python
import typer
from rich.console import Console
from rich.table import Table

app = typer.Typer(help="Platform helper CLI")
console = Console()

@app.command()
def status(
    env: str = typer.Option("prod", "--env", "-e", help="Target environment"),
    dry_run: bool = typer.Option(True, help="Print actions without mutating"),
) -> None:
    """Display deployment status as a formatted terminal table."""
    table = Table(title=f"Services ({env}, dry_run={dry_run})")
    table.add_column("Service")
    table.add_column("Replicas")
    table.add_row("api", "3/3")
    table.add_row("worker", "2/2")
    console.print(table)

if __name__ == "__main__":
    app()
```

---

## **5. `ruamel.yaml` & `jinja2` — Safe Config Editing & Templating**

Unlike `PyYAML`, `ruamel.yaml` preserves comments, key order, and quoting — critical for editing GitOps manifests and Helm values in automated PRs.

```python
from pathlib import Path
from jinja2 import Environment, FileSystemLoader, StrictUndefined
from ruamel.yaml import YAML

# Comment-preserving YAML image tag bump
yaml = YAML()
yaml.preserve_quotes = True
path = Path("values.yaml")
data = yaml.load(path.read_text())
data["image"]["tag"] = "v2.4.1"
with path.open("w") as f:
    yaml.dump(data, f)

# Strict Jinja2 config rendering (fails loudly on missing variables!)
env = Environment(
    loader=FileSystemLoader("templates"),
    undefined=StrictUndefined,
    autoescape=False,
)
nginx_cfg = env.get_template("nginx.conf.j2").render(
    server_name="api.internal", upstream_port=8000
)
```

---

## **6. `docker` SDK & `kubernetes` Python Client**

```python
import docker
from kubernetes import client, config, watch

# Docker SDK — find unhealthy or exited containers
d = docker.from_env(timeout=15)
for c in d.containers.list(all=True):
    health = c.attrs.get("State", {}).get("Health", {}).get("Status", "none")
    if c.status != "running" or health == "unhealthy":
        print(f"CONTAINER {c.name} status={c.status} health={health}")

# Kubernetes SDK — find CrashLoopBackOff pods in a namespace
config.load_kube_config()          # use load_incluster_config() inside a Pod
v1 = client.CoreV1Api()
for pod in v1.list_namespaced_pod("prod").items:
    for cs in pod.status.container_statuses or []:
        w = cs.state.waiting
        if w and w.reason == "CrashLoopBackOff":
            print(f"CRASH {pod.metadata.name}/{cs.name} restarts={cs.restart_count}")

# Stream live pod events with watch()
w = watch.Watch()
for event in w.stream(v1.list_namespaced_pod, "prod", timeout_seconds=30):
    print(event["type"], event["object"].metadata.name)
```

---

## **7. `tenacity`, `prometheus_client` & `structlog`**

```python
import logging
import structlog
from prometheus_client import CollectorRegistry, Gauge, push_to_gateway
from tenacity import retry, stop_after_attempt, wait_random_exponential

# Structured JSON logging (ready for Loki / Datadog / ELK)
structlog.configure(
    processors=[
        structlog.contextvars.merge_contextvars,
        structlog.processors.TimeStamper(fmt="iso"),
        structlog.processors.add_log_level,
        structlog.processors.JSONRenderer(),
    ]
)
log = structlog.get_logger()

# Retries with full exponential backoff + jitter
@retry(
    stop=stop_after_attempt(5),
    wait=wait_random_exponential(multiplier=0.5, max=20),
    reraise=True,
)
def flaky_call() -> str:
    log.info("attempting_upstream_call", target="registry")
    return "ok"

# Push custom batch-job metric to Pushgateway
reg = CollectorRegistry()
g = Gauge("backup_age_seconds", "Seconds since last backup", registry=reg)
g.set(120)
push_to_gateway("pushgateway.internal:9091", job="nightly_pg", registry=reg)
```

---

## **8. `cryptography`, `dnspython` & `watchdog`**

```python
import datetime as dt, socket, ssl, time
import dns.resolver
from cryptography import x509
from watchdog.events import FileSystemEventHandler
from watchdog.observers import Observer

# Inspect live TLS certificate expiry & SANs
def tls_days_left(host: str, port: int = 443) -> tuple[int, list[str]]:
    ctx = ssl.create_default_context()
    with socket.create_connection((host, port), timeout=5) as sock:
        with ctx.wrap_socket(sock, server_hostname=host) as tls:
            der = tls.getpeercert(binary_form=True)
    cert = x509.load_der_x509_certificate(der)
    days = (cert.not_valid_after_utc - dt.datetime.now(dt.timezone.utc)).days
    sans = cert.extensions.get_extension_for_class(
        x509.SubjectAlternativeName
    ).value.get_values_for_type(x509.DNSName)
    return days, sans

# DNS lookup (A / TXT / CNAME / SRV)
answers = dns.resolver.resolve("example.com", "A", lifetime=5.0)
ips = [r.to_text() for r in answers]

# Watch a config directory and trigger reloads on change
class ConfigReloadHandler(FileSystemEventHandler):
    def on_modified(self, event):
        if not event.is_directory and event.src_path.endswith(".yaml"):
            print(f"reload triggered by {event.src_path}")

def watch_dir(path: str) -> None:
    obs = Observer()
    obs.schedule(ConfigReloadHandler(), path, recursive=False)
    obs.start()
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        obs.stop()
    obs.join()
```

---

## **9. Complete Daily-Used Multi-Library DevOps Script**

### **Host Resource Watchdog + JSON Incident Snapshot (`psutil` + `structlog`)**

```python
#!/usr/bin/env python3
"""Emit a structured JSON alert snapshot if CPU, RAM, or disk exceeds threshold."""
import json, sys
import psutil

CPU_MAX = 85.0
MEM_MAX = 85.0
DISK_MAX = 90.0

def collect_snapshot() -> dict:
    vm = psutil.virtual_memory()
    disk = psutil.disk_usage("/")
    cpu = psutil.cpu_percent(interval=1.0)
    top = []
    for p in psutil.process_iter(["pid", "name", "memory_info"]):
        try:
            mi = p.info["memory_info"]
            if mi:
                top.append({
                    "pid": p.info["pid"],
                    "name": p.info["name"],
                    "rss_mb": round(mi.rss / 1024**2, 1),
                })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            continue
    top.sort(key=lambda r: r["rss_mb"], reverse=True)
    return {
        "cpu_pct": cpu,
        "load_1m": round(psutil.getloadavg()[0], 2),
        "mem_pct": vm.percent,
        "mem_avail_mb": round(vm.available / 1024**2, 1),
        "disk_pct": disk.percent,
        "top_mem_procs": top[:5],
    }

def main() -> int:
    snap = collect_snapshot()
    breaches = []
    if snap["cpu_pct"] >= CPU_MAX:
        breaches.append("cpu")
    if snap["mem_pct"] >= MEM_MAX:
        breaches.append("memory")
    if snap["disk_pct"] >= DISK_MAX:
        breaches.append("disk")
    if breaches:
        snap["alerts"] = breaches
        print(json.dumps(snap))
        return 2                       # non-zero exit hooks cleanly into cron/CI
    return 0

if __name__ == "__main__":
    sys.exit(main())
```

---

## **10. Hidden, Rare & Power-User Library Tricks**

```bash
# Run any script with ephemeral deps — zero venv setup or host pollution!
uv run --with psutil --with rich host_audit.py
uv run --with boto3 --with typer aws_cleanup.py --help
```

```python
import psutil
from tenacity import retry, retry_if_exception

# Graceful process-tree shutdown with psutil.wait_procs
def kill_tree(pid: int, timeout: float = 10.0) -> None:
    parent = psutil.Process(pid)
    children = parent.children(recursive=True)
    for p in children + [parent]:
        p.terminate()
    _, alive = psutil.wait_procs(children + [parent], timeout=timeout)
    for p in alive:
        p.kill()                       # SIGKILL only stubborn survivors

# Retry ONLY on transient HTTP 429/5xx errors in tenacity
def is_retryable(exc: BaseException) -> bool:
    code = getattr(getattr(exc, "response", None), "status_code", None)
    return code in (429, 502, 503, 504)

@retry(retry=retry_if_exception(is_retryable))
def fetch(): ...
```

> [!NOTE]
> Use `kubernetes.watch.Watch().stream(..., resource_version=rv)` and handle `410 Gone` by re-listing to keep long-running controllers from missing events or spinning endlessly.

---

## **Learning Resources**

* 🔗 [psutil Documentation](https://psutil.readthedocs.io/)
* ⚡ [FastAPI Cheatsheet](./FastAPI.md)
* ☁️ [Boto3 (AWS SDK for Python) Cheatsheet](./Boto3.md)
* 🐍 [Python Cheatsheet](./Python.md)
* 📦 [HTTPX Docs](https://www.python-httpx.org/) · [Tenacity Docs](https://tenacity.readthedocs.io/) · [Typer Docs](https://typer.tiangolo.com/)
