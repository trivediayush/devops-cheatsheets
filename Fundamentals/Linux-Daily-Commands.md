# Linux Daily Commands — The Ops Workbench

**The commands you actually type every day.** Organized by task, not alphabet — system info, disk, memory, processes, services, files, network, packages, logs.

---

## **1. System & Hardware Info**

```bash
uname -a                    # kernel version
hostnamectl                 # hostname + OS
cat /etc/os-release         # distro + version
uptime                      # load average (1/5/15 min) — >CPU count = overloaded
lscpu                       # CPU count/arch
lsblk                       # disks + partitions
lspci | grep -i net         # hardware (NIC, GPU)
free -h                     # RAM usage — check "available", not "free"
df -h                       # disk usage per mount
du -sh /var/* 2>/dev/null | sort -rh | head   # what's eating space
date; timedatectl           # time/timezone/NTP sync
whoami; id                  # current user + groups
w; last | head              # who's logged in / login history
```

---

## **2. Processes — Find, Watch, Kill**

```bash
ps aux | grep <name>        # find a process
ps aux --sort=-%cpu | head  # top CPU hogs
ps aux --sort=-%mem | head  # top memory hogs
pgrep -fl nginx             # find PID by name
top / htop                  # live view (htop is better — install it)
kill <pid>                  # SIGTERM — ask nicely first
kill -9 <pid>               # SIGKILL — last resort, no cleanup
kill -HUP <pid>             # reload signal (nginx, sshd respect it)
pkill -f pattern            # kill by name/pattern
jobs; fg %1; bg %1          # job control
nohup cmd > out.log 2>&1 &  # survive terminal close
```

---

## **3. Files & Text — The Daily Grind**

```bash
ls -lah                     # size-readable list
find /var -name "*.log" -mtime +30     # find old files
find / -size +500M -type f 2>/dev/null # space hogs
find . -type f -name "*.conf" -exec grep -l "pattern" {} \;
tail -f app.log             # follow a log — the #1 command
tail -n 500 app.log         # last 500 lines
head -50 file; less +F file # read start / follow in less
wc -l file                  # line count
cp -r src dest; mv old new  # copy/move
rm -rf dir                  # ⚠️ triple-check the path first
ln -s /real/path link       # symlink
chmod 755 file; chown user:group file
stat file                   # full metadata (atime/mtime/inode)
file mystery.bin            # what is this file?
which cmd; type cmd         # where does this command come from
```

---

## **4. Archives & Transfer**

```bash
tar czf app.tar.gz app/           # compress
tar xzf app.tar.gz                # extract
tar tzf app.tar.gz | head         # list contents first
zip -r app.zip app/               # zip
scp file user@host:/path/         # copy to remote
rsync -avz --progress src/ user@host:/dest/   # incremental sync (the right way)
rsync -avz --delete src/ dest/    # mirror — deletes extras at dest
curl -O https://x/file            # download
wget -q https://x/file
```

---

## **5. Services & systemd**

```bash
systemctl status nginx            # is it up?
systemctl start|stop|restart nginx
systemctl reload nginx            # reread config, no drop
systemctl enable nginx            # start on boot
systemctl list-units --failed     # what's broken right now
journalctl -u nginx -f            # live logs for a service
journalctl -u nginx --since "10 min ago"
journalctl -p err -b              # errors only, this boot
journalctl --disk-usage           # log space
```

---

## **6. Networking — Daily Checks**

```bash
ip addr; ip route                 # interfaces + routes
ss -tlnp                          # who's listening on which port
ss -tn state established          # active connections
ping -c4 host                     # alive?
curl -vI https://site.com         # HTTP + headers + TLS info
curl -s -o /dev/null -w "%{http_code} %{time_total}\n" url
dig domain.com; nslookup domain.com
dig domain.com @8.8.8.8           # bypass local DNS
traceroute host / mtr host        # path to a host (mtr is better)
nc -zv host 443                   # is the port open? (refused vs timeout!)
ethtool eth0                      # NIC speed/duplex
ip link show                      # interface up/down + MAC
hostname -I                       # all local IPs quickly
```

---

## **7. Packages**

```bash
# Debian/Ubuntu
apt update && apt upgrade -y
apt install htop -y; apt remove pkg
apt list --installed | grep pkg
dpkg -l | grep pkg; dpkg -S /path/file   # which package owns a file

# RHEL/CentOS/Fedora
dnf install htop -y   # or yum on older
rpm -qa | grep pkg; rpm -qf /path/file
```

---

## **8. Users & Permissions**

```bash
useradd -m -s /bin/bash deploy    # create user
usermod -aG sudo deploy           # add to sudo group
passwd deploy                     # set password
su - deploy                       # switch user (with env)
sudo -i                           # root shell
groups deploy                     # group membership
ls -l /etc/sudoers.d/             # sudo rules
chmod 644 file; chmod 755 dir     # file=644 dir=755 (the safe defaults)
chown -R deploy:deploy /app
getent passwd | tail              # list local users
```

---

## **9. Cron — Scheduled Tasks**

```bash
crontab -e                        # edit your crontab
crontab -l                        # list
# ┌min ┬hour ┬dom ┬month ┬dow
#  0   3     *    *      *     → 3:00 AM daily
#  */5 *     *    *      *     → every 5 min
#  0   0     *    *      0     → Sunday midnight

0 3 * * * /opt/backup.sh >> /var/log/backup.log 2>&1
# ⚠️ cron has a minimal env — use ABSOLUTE paths, declare needed vars
grep CRON /var/log/syslog         # did it run?
```

---

## **10. The "Something's Wrong" Sequence**

```bash
# When a server feels sick, in order:
uptime                            # load — is it overloaded?
df -h                             # disk full? (the #1 silent killer)
free -h                           # out of memory?
dmesg | tail -20                  # OOM kills, hardware errors
journalctl -p err -b | tail -20   # recent errors
systemctl list-units --failed     # failed services
ss -s                             # connection overload?
top                               # what's consuming
```


## **11. Hidden, Rare & Power-User Linux Commands**

Rarely taught, frequently life-saving commands for production incidents, mystery disk leaks, stuck mounts, and resource isolation.

```bash
# Deleted files still held open (when df says 100% full but du disagrees)
lsof +L1  # list unlinked open files and the PID holding them
# inspect exact deleted file descriptors for a PID
ls -la /proc/<pid>/fd | grep '(deleted)'
# truncate open deleted log WITHOUT restarting the process
: > /proc/<pid>/fd/<fd>

# Stuck mounts & busy devices ("target is busy" on umount)
fuser -vm /mnt/data  # show every PID, user, and access mode using a mount
# send SIGKILL to all processes locking the mount (last resort)
fuser -km /mnt/data
# lazy unmount — detach namespace immediately, clean up when idle
umount -l /mnt/data

# Filesystem attributes & immutable protection (even root gets EPERM!)
# show ext4/xfs flags (i = immutable, a = append-only)
lsattr /etc/resolv.conf
# lock file against modification, rename, or deletion
sudo chattr +i /etc/resolv.conf
sudo chattr -i /etc/resolv.conf  # remove immutable flag before editing
# allow appends only — blocks truncation/tampering
sudo chattr +a /var/log/audit.log

# Instant space allocation & safe zero-fill truncation
# allocate 10G file instantaneously without writing blocks
fallocate -l 10G /tmp/test.img
# shrink log to 0 bytes safely while preserving inode
truncate -s 0 /var/log/huge.log

# Process affinity, I/O priority & ephemeral cgroup caps
taskset -cp 0,1 <pid>  # pin a noisy process to CPU cores 0 and 1
numactl --hardware  # inspect NUMA nodes and cross-socket memory latency
# run backup in idle I/O class so DB latency stays flat
ionice -c3 tar czf backup.tar.gz /data
chrt -p <pid>  # inspect real-time scheduling policy and priority
prlimit --pid <pid>  # view live soft/hard limits (nofile, memlock, nproc)
# raise open-file limit on a running PID without restart
prlimit --pid <pid> --nofile=65536:65536
# run any one-off script inside a hard 2G cgroup cap
systemd-run --scope -p MemoryMax=2G ./job.sh

# Privilege dropping, locking & safer scripts
# prevent overlapping cron/ops runs using a kernel file lock
flock -n /tmp/job.lock /opt/sync.sh
# drop root cleanly without PAM/su overhead
setpriv --reuid=nobody --regid=nogroup --clear-groups id
# send SIGTERM at 30s, escalate to SIGKILL 5s later
timeout --kill-after=5s 30s ./flaky-cmd

# sudo redirection gotchas (no `sudo su` needed!)
# WRONG: sudo echo 3 > /proc/sys/vm/drop_caches  (shell opens '>' as you!)
# RIGHT: pipe into `sudo tee` (writes as root; >/dev/null hides echo)
sync && echo 3 | sudo tee /proc/sys/vm/drop_caches >/dev/null
echo "127.0.0.1 app.local" | sudo tee -a /etc/hosts  # append safely
sudo sh -c 'echo 1 > /proc/sys/vm/drop_caches'  # when writing multiple files
sudoedit /etc/nginx/nginx.conf  # edit root files safely in YOUR $EDITOR
sudo !!  # re-run the previous command with sudo
sudo -u postgres -H psql  # run command as service user with its own $HOME
sudo -v && sudo -l  # refresh cached ticket & list allowed sudo commands

# Rare hardware, memory & process life-savers
: | sudo tee /var/log/huge.log >/dev/null  # zero root-owned log safely
sudo dmesg -T --level=err,crit,alert,emerg  # only real kernel emergencies
# Force Linux to detect a newly resized block volume without rebooting
echo 1 | sudo tee /sys/class/block/nvme0n1/device/rescan >/dev/null
# Show exact mount options, source & filesystem for any path
findmnt -T /var/lib/docker
# Copy/create a file atomically with exact owner & mode in one step
sudo install -o root -g root -m 600 secret.env /etc/app/secret.env
```

> [!WARNING]
> **Immutable flag trap:** If even `root` receives `Operation not permitted` when editing or deleting a file, always run `lsattr <file>` before blaming disk corruption or SELinux.

---

## **Learning Resources**

* 🔗 [Linux man pages](https://man7.org/linux/man-pages/)
* 📦 [tldr — simplified man pages](https://tldr.sh/) — `tldr tar` for instant examples
* 🛠️ [explainshell](https://explainshell.com/) — paste a command, get it decoded
