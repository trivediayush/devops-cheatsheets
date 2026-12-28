# systemd & journalctl Cheatsheet

**systemd** is the init system, service supervisor, timer scheduler, and cgroup manager on modern Linux distributions, and **journalctl** is its structured log reader. Mastering unit overrides, socket activation, resource limits, sandboxing, and targeted journal queries saves critical minutes during outages.

---

## **1. Service & Unit Lifecycle (`systemctl`)**

```bash
# Status, start, stop, restart & zero-downtime reload
systemctl status nginx --no-pager -l          # full lines, no pager
systemctl start nginx
systemctl stop nginx
systemctl restart nginx
systemctl reload nginx                        # sends ExecReload (e.g., SIGHUP)
systemctl reload-or-restart nginx             # falls back safely if unsupported

# Boot persistence & hard disabling
systemctl enable --now nginx                  # enable at boot + start now
systemctl disable --now nginx
systemctl mask nginx                          # symlink to /dev/null (unstartable)
systemctl unmask nginx

# Inspect fleet health & failures immediately
systemctl --failed                            # all failed system units
systemctl list-units --type=service --state=running
systemctl list-unit-files --type=service --state=enabled
systemctl list-dependencies nginx.service     # dependency tree

# Rootless / per-user services (no sudo needed)
systemctl --user status app.service
loginctl enable-linger "$USER"                # keep user units alive after logout
```

---

## **2. Writing Production Units & Safe Drop-In Overrides**

**Never edit files under `/lib/systemd/system/`** — package updates silently overwrite them. Use drop-in overrides under `/etc/systemd/system/<unit>.d/override.conf` via `systemctl edit`.

```ini
# /etc/systemd/system/myapp.service
[Unit]
Description=MyApp HTTP Service
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=60
StartLimitBurst=5

[Service]
Type=simple
User=myapp
Group=myapp
WorkingDirectory=/opt/myapp
EnvironmentFile=-/etc/myapp/env               # '-' = ignore if file missing
ExecStart=/usr/local/bin/myapp --port 8080
ExecReload=/bin/kill -HUP $MAINPID
Restart=on-failure
RestartSec=3s
TimeoutStopSec=30s                            # graceful drain before SIGKILL

# Resource & cgroup v2 guardrails
LimitNOFILE=65535
MemoryHigh=1G                                 # soft throttle pressure threshold
MemoryMax=1500M                               # hard cgroup OOM cap
CPUQuota=200%                                 # max 2 full CPU cores
TasksMax=512

# Security hardening (verify with systemd-analyze security)
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths=/var/lib/myapp

[Install]
WantedBy=multi-user.target
```

```bash
# Create/edit drop-in override safely (auto-runs daemon-reload on save)
systemctl edit myapp.service
systemctl edit --full myapp.service           # copy whole unit to /etc/systemd
systemctl cat myapp.service                   # show base unit + ALL overrides
systemctl show myapp.service -p MemoryMax,Restart,MainPID,Environment

# Validate unit syntax BEFORE starting or deploying via Ansible/Packer
systemd-analyze verify /etc/systemd/system/myapp.service
systemctl daemon-reload                       # always run after manual edits
```

> [!TIP]
> To clear a previously defined list directive like `ExecStart=` inside a drop-in override, put an empty assignment first (`ExecStart=`) before your new `ExecStart=/new/path` line.

---

## **3. `systemd` Timers (Modern Cron Replacement)**

Timers give you centralized logging in `journalctl`, randomized jitter (no thundering herd), `Persistent=true` catch-up after downtime, and exact dependency ordering.

```ini
# /etc/systemd/system/db-backup.timer
[Unit]
Description=Nightly DB Backup Timer

[Timer]
OnCalendar=*-*-* 02:30:00 UTC
RandomizedDelaySec=10m                        # smear load across fleet
Persistent=true                               # run missed job after reboot
Unit=db-backup.service

[Install]
WantedBy=timers.target
```

```bash
systemctl enable --now db-backup.timer
systemctl list-timers --all                   # next/last trigger & elapsed time
systemd-analyze calendar "Mon..Fri 09:00 UTC" # validate schedule syntax
systemd-analyze calendar --iterations=5 "hourly"
```

---

## **4. `journalctl` — Fast Structured Log Investigation**

```bash
# By unit, multiple units, or kernel messages
journalctl -u nginx -f                        # live tail
journalctl -u nginx -u postgresql --since "15 min ago"
journalctl -k -b -0                           # kernel ring buffer (this boot)
journalctl -b -1 -p err                       # previous boot errors (post-crash!)

# Exact time windows & priorities (0=emerg .. 3=err .. 4=warning .. 7=debug)
journalctl --since "2026-12-28 08:00:00" --until "2026-12-28 08:30:00"
journalctl -p err..emerg --no-pager -n 100
journalctl --list-boots                       # discover boot IDs & timestamps

# Structured JSON output for jq / incident snapshots
journalctl -u myapp -n 50 -o json | jq -r '.MESSAGE'
journalctl -u myapp --grep="timeout|502" --since "1 hour ago"

# Filter by PID, UID, executable, or systemd field
journalctl _PID=1234
journalctl _COMM=sshd --since today
journalctl -F _SYSTEMD_UNIT                   # list all units present in journal

# Disk usage & cleanup
journalctl --disk-usage
journalctl --vacuum-time=14d                  # keep last 14 days
journalctl --vacuum-size=1G                   # cap total journal size
journalctl --rotate                           # force rotate active journal file
```

---

## **5. Boot, Cgroup & Security Diagnostics**

```bash
# Find slow boot culprits
systemd-analyze
systemd-analyze blame | head -20              # slowest units sequentially
systemd-analyze critical-chain nginx.service  # blocking dependency chain
systemd-analyze plot > /tmp/boot.svg          # visual SVG timeline

# Real-time CPU, RAM & I/O per service cgroup (like top for systemd!)
systemd-cgtop --depth=2
systemd-cgls                                  # inspect cgroup hierarchy

# Audit sandboxing score (0.0 = hardened, 10.0 = wide open)
systemd-analyze security nginx.service | head -30

# Run any ad-hoc command in an isolated, resource-capped transient unit!
systemd-run --unit=tmp-job --property=MemoryMax=512M \
  --property=CPUQuota=50% /opt/scripts/backfill.sh
systemd-run --scope -p MemoryMax=1G python3 heavy_report.py
```

---

## **6. Common Outage Patterns & Fixes**

| Symptom | Root Cause | Fix / Command |
| --- | --- | --- |
| `start-limit-hit` | Unit crashed > `StartLimitBurst` times | Inspect logs (`journalctl -u svc -n 50`), run `systemctl reset-failed svc` |
| Works in shell, fails in systemd | Missing `PATH`, env var, or `WorkingDirectory` | Check `systemctl show svc -p Environment,ExecStart`; use absolute paths |
| Process killed silently (exit `137`) | Hit `MemoryMax=` or global OOM killer | `journalctl -k \| grep -iE 'oom\|killed'`; check `MemoryMax` |
| `status=203/EXEC` | Binary missing, not executable, or bad shebang | Check `ls -la`, `file`, SELinux/AppArmor context |
| `status=217/USER` | Configured `User=` does not exist | Verify `id <user>` or use `DynamicUser=yes` |
| Service restarts before port free | Slow shutdown / lingering child | Increase `TimeoutStopSec=`; set `KillMode=control-group` |

---

## **7. Hidden, Rare & Power-User Tricks**

```bash
# Reset ALL failed units' crash counters after fixing an upstream outage
systemctl reset-failed

# Reload only changed config files without leaking stale drop-ins
systemctl revert myapp.service                # remove /etc drop-ins back to vendor

# Check which systemd unit owns ANY arbitrary PID
systemctl status 4812                         # or: ps -o unit= -p 4812

# Compare live unit values against defaults (find hidden overrides!)
systemd-delta --type=overridden,extended

# Run a service with an ephemeral auto-created user (no /etc/passwd entry!)
# Add DynamicUser=yes + StateDirectory=myapp (maps to /var/lib/private/myapp)

# Follow journal from exact cursor across restarts (idempotent log readers)
journalctl -u myapp -n 1 --show-cursor --no-pager
journalctl -u myapp --after-cursor="s=abc..."

# Check journal corruption cleanly
journalctl --verify

# Test systemd-style socket activation without modifying the daemon
systemd-socket-activate -l 8080 python3 -m http.server
```

> [!NOTE]
> Use `journalctl -b -1 -p warning` immediately after an unexpected server reboot — it shows the exact kernel OOM kills, hardware errors, or watchdog timeouts from the **previous** boot before the host went down.

---

## **Learning Resources**

* 🔗 [systemd Documentation (freedesktop.org)](https://www.freedesktop.org/software/systemd/man/)
* 📘 [Arch Wiki — systemd](https://wiki.archlinux.org/title/Systemd)
* 🐧 [Linux Daily Commands](./Linux-Daily-Commands.md)
* ⏰ [Cron Cheatsheet](./Cron.md)
* 🔐 [OpenSSL, TLS & PKI Cheatsheet](./OpenSSL-TLS-and-PKI.md)
