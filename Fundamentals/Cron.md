# Cron Cheatsheet

Schedule recurring commands on Unix-like systems with cron.

<CronBuilder />

## Basic Format

A user crontab entry has five time fields followed by the command:

```cron
┬───────────── minute (0–59)
│ ┬─────────── hour (0–23)
│ │ ┬───────── day of month (1–31)
│ │ │ ┬─────── month (1–12)
│ │ │ │ ┬───── day of week (0–7, Sunday = 0 or 7)
│ │ │ │ │
* * * * * <command-to-be-executed>
```

| Field | Allowed values | Meaning |
| --- | --- | --- |
| Minute | 0–59 | Minute of the hour |
| Hour | 0–23 | Hour of the day (24-hour clock) |
| Day of month | 1–31 | Calendar day |
| Month | 1–12 | January = 1, December = 12 |
| Day of week | 0–7 | Sunday = 0 or 7; Monday = 1 |

**Time zone:** Standard cron generally uses the system's local time zone. Check the host's time zone before relying on a schedule.

## Special Characters

| Character | Meaning | Example |
| --- | --- | --- |
| `*` | Every possible value | `* * * * *` — every minute |
| `,` | A list of values | `0 8,12,18 * * *` — at 08:00, 12:00 and 18:00 |
| `-` | An inclusive range | `0 9-17 * * 1-5` — weekdays, 09:00 through 17:00 |
| `/` | Step interval | `*/15 * * * *` — every 15 minutes |
| `*/n` | Every n units within the field | `0 */2 * * *` — every 2 hours |

Operators can be combined. For example, `1-30/5` means every five minutes from minute 1 through minute 30.

## Special Strings

| String | Runs | Equivalent expression |
| --- | --- | --- |
| `@reboot` | Once when the cron daemon starts (implementation dependent) | — |
| `@yearly` | Once a year, at midnight on January 1 | `0 0 1 1 *` |
| `@annually` | Same as `@yearly` | `0 0 1 1 *` |
| `@monthly` | Once a month, at midnight on the first day | `0 0 1 * *` |
| `@weekly` | Once a week, Sunday at midnight | `0 0 * * 0` |
| `@daily` | Once a day, at midnight | `0 0 * * *` |
| `@midnight` | Same as `@daily` | `0 0 * * *` |
| `@hourly` | At the start of every hour | `0 * * * *` |

## Common Cron Examples

| Schedule | Cron expression | Description |
| --- | --- | --- |
| Every minute | `* * * * *` | Once per minute |
| Every 5 minutes | `*/5 * * * *` | Minutes 0, 5, 10, …, 55 |
| Every 15 minutes | `*/15 * * * *` | Four times per hour |
| Every 30 minutes | `*/30 * * * *` | Twice per hour |
| Every hour | `0 * * * *` | At minute 0 |
| Every 2 hours | `0 */2 * * *` | At even-numbered hours |
| Daily at midnight | `0 0 * * *` | Every day at 00:00 |
| Daily at 2:30 AM | `30 2 * * *` | Every day at 02:30 |
| Daily at 6 PM | `0 18 * * *` | Every day at 18:00 |
| Weekdays at 9 AM | `0 9 * * 1-5` | Monday through Friday |
| Weekends at 8 AM | `0 8 * * 0,6` | Sunday and Saturday |
| Every Monday at 7 AM | `0 7 * * 1` | Weekly |
| First day of each month | `0 0 1 * *` | Monthly |
| Every quarter | `0 0 1 */3 *` | First day of Jan, Apr, Jul and Oct |
| December 25 at midnight | `0 0 25 12 *` | Annual schedule |
| Every 10 minutes, weekdays, 9–5 | `*/10 9-17 * * 1-5` | During selected hours |

## Managing Crontabs

A crontab is the schedule for one user.

```bash
crontab -e                  # edit the current user's crontab
crontab -l                  # list the current user's crontab
crontab -r                  # remove the current user's crontab (destructive)
crontab -u username -l      # list another user's crontab (requires privilege)
sudo crontab -u username -e # edit another user's crontab
```

**Caution:** `crontab -r` removes the entire current user's crontab. Back it up before making changes.

```bash
crontab -l > crontab.backup # back up the current crontab
crontab crontab.backup      # restore from the backup file
```

## Writing Reliable Cron Jobs

Cron runs commands with a limited environment. Use absolute paths, set required variables, and capture output.

```cron
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
MAILTO=ops@example.com

# Run a backup every day at 03:00; append stdout and stderr to a log
0 3 * * * /opt/scripts/backup.sh >> /var/log/backup.log 2>&1

# Run cleanup every Sunday at 04:30
30 4 * * 0 /usr/bin/find /var/tmp -type f -mtime +7 -delete

# Discard output when it is intentionally not needed
0 1 * * * /opt/scripts/maintenance.sh >/dev/null 2>&1
```

- Use absolute paths for commands, scripts, and files (for example, `/usr/bin/python3`).
- Make scripts executable when invoking them directly: `chmod +x /opt/scripts/job.sh`.
- Set required environment variables explicitly; interactive shell profiles are not normally loaded.
- Quote paths and arguments containing spaces.
- Redirect both output streams when logging: `>> /path/job.log 2>&1`.
- Ensure the cron user has permission to run the command and access its files.
- Keep scripts idempotent where possible so retries do not corrupt data.
- Prevent overlapping runs of long jobs with a lock.

Example using `flock`:

```cron
*/5 * * * * /usr/bin/flock -n /var/lock/report.lock /opt/scripts/report.sh >> /var/log/report.log 2>&1
```

## Cron Environment and System Locations

| Location / setting | Purpose |
| --- | --- |
| `crontab -e` | Per-user crontab editor |
| `/etc/crontab` | System-wide crontab; includes a user field |
| `/etc/cron.d/` | Additional system cron tables; entries include a user field |
| `/etc/cron.hourly/` | Periodic hourly scripts (distribution/configuration dependent) |
| `/etc/cron.daily/` | Periodic daily scripts (distribution/configuration dependent) |
| `/etc/cron.weekly/` | Periodic weekly scripts (distribution/configuration dependent) |
| `/etc/cron.monthly/` | Periodic monthly scripts (distribution/configuration dependent) |
| `/var/spool/cron/` or `/var/spool/cron/crontabs/` | Common user crontab locations; varies by distribution |

A user crontab has five time fields and a command:

```cron
0 2 * * * /opt/scripts/backup.sh
```

A system crontab (such as `/etc/crontab` or a file in `/etc/cron.d/`) has an additional **username** field:

```cron
0 2 * * * root /opt/scripts/backup.sh
```

Do not put the username field in a user crontab created with `crontab -e`.

## Logs and Troubleshooting

Cron log locations depend on the Linux distribution and logging configuration.

```bash
# systemd-based systems
systemctl status cron        # Debian/Ubuntu service name on many releases
systemctl status crond       # RHEL/Fedora service name on many releases
journalctl -u cron           # inspect cron service logs
journalctl -u crond          # inspect crond service logs

# Common file-based logs
grep CRON /var/log/syslog    # Debian/Ubuntu, when syslog is configured
grep CRON /var/log/cron      # RHEL-family, when configured

# Check service state and command paths
systemctl is-active cron
systemctl is-active crond
command -v bash
command -v python3
```

| Symptom | What to check |
| --- | --- |
| Job never runs | Cron daemon status, crontab syntax, user permissions, system logs |
| Works manually but not in cron | Minimal `PATH`, working directory, shell, environment variables |
| No output or error details | Redirect stdout and stderr to a log |
| Jobs overlap | Runtime exceeds interval; use `flock` or another locking mechanism |
| Wrong execution time | Host time zone, cron daemon time zone, daylight-saving changes |
| Permission denied | Script execute bit, ownership, directory permissions, SELinux/AppArmor policy |
| Command not found | Use the command's absolute path or define `PATH` |

## Important Scheduling Notes

- **Day-of-month and day-of-week:** In traditional cron implementations, when both fields are restricted (not `*`), the job runs when either field matches. For example, `0 9 1 * 1` runs at 09:00 on the first day of the month **or** every Monday. Behavior can vary by implementation; verify the cron daemon in use.
- **Time zones and daylight saving:** Jobs scheduled in local time can run at unexpected intervals or be skipped/repeated around daylight-saving transitions. Verify your implementation's time-zone behavior.
- **No guaranteed exact start:** Cron launches jobs on matching minute boundaries; it is not a real-time scheduler.
- **Missed executions:** Traditional cron does not automatically make up jobs missed while the machine is powered off. Consider anacron or systemd timers when catch-up behavior is required.
- **Percent sign:** In many cron implementations, an unescaped `%` in the command is treated as a newline and the remaining text is sent to standard input. Escape it as `\%` when a literal percent sign is required.
- **Cron syntax differs:** Extensions such as `L`, `W`, and `#` are not portable across traditional cron implementations.

## Quick Reference

```cron
# ┌──────── minute (0–59)
# │ ┌────── hour (0–23)
# │ │ ┌──── day of month (1–31)
# │ │ │ ┌── month (1–12)
# │ │ │ │ ┌ day of week (0–7, Sunday = 0 or 7)
# │ │ │ │ │
# * * * * * command

*/5 * * * *     # every 5 minutes
0 * * * *       # every hour
0 0 * * *       # every day at midnight
0 9 * * 1-5     # weekdays at 9 AM
0 0 1 * *       # first day of every month
@reboot         # when the cron daemon starts
```


## **Hidden, Rare & Production-Safe Scheduling Commands**

```bash
# Validate systemd timer calendars before shipping
# preview next trigger timestamp and verify expression syntax
systemd-analyze calendar "Mon..Fri 02:30:00 UTC"
# print the next 5 fire times (prevents midnight/DST surprises)
systemd-analyze calendar --iterations=5 "*:0/15"
# inspect all active/inactive timers, NEXT run, and LAST run
systemctl list-timers --all --no-pager

# Overlap protection, jitter & one-shot jobs
# exit immediately if previous cron instance is still running
flock -xn /var/lock/db-sync.lock -c '/opt/db-sync.sh'
# random jitter (0-300s) to stop fleet-wide thundering herds
sleep $((RANDOM % 300)) && /opt/backup.sh
# schedule a one-time command without editing crontab
echo "/opt/one-off.sh" | at now + 45 minutes
atq; atrm 3  # list pending one-off jobs / cancel job #3
# dry-run which scripts cron will actually execute (dots in names are skipped!)
run-parts --test /etc/cron.daily
# reproduce cron's stripped environment to catch missing PATH/env bugs
sudo -u www-data env -i PATH=/usr/bin:/bin HOME=/tmp /opt/job.sh
```

> [!NOTE]
> `run-parts` silently **ignores** any filename inside `/etc/cron.daily/` that contains a dot (like `backup.sh`). Always verify with `run-parts --test`.

---

## Learning Resources

- [crontab(5) — crontab file format](https://man7.org/linux/man-pages/man5/crontab.5.html)
- [crontab(1) — maintain crontab files](https://man7.org/linux/man-pages/man1/crontab.1.html)
