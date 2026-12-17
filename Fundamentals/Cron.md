# Cron Cheatsheet

## Basic Format

A cron expression contains five fields followed by the command to execute:

```cron
* * * * * <command-to-be-executed>
| | | | |
| | | | +---- day of week (0 - 6) (Sunday = 0)
| | | +------ month (1 - 12)
| | +-------- day of month (1 - 31)
| +---------- hour (0 - 23)
+------------ minute (0 - 59)
```

| Field | Allowed values |
| --- | --- |
| Minute | 0–59 |
| Hour | 0–23 |
| Day of month | 1–31 |
| Month | 1–12 |
| Day of week | 0–6 (Sunday = 0) |

## Special Strings

| String | Runs | Equivalent cron expression |
| --- | --- | --- |
| `@reboot` | Once, at startup | — |
| `@yearly` | Once a year | `0 0 1 1 *` |
| `@annually` | Once a year (same as `@yearly`) | `0 0 1 1 *` |
| `@monthly` | Once a month | `0 0 1 * *` |
| `@weekly` | Once a week | `0 0 * * 0` |
| `@daily` | Once a day | `0 0 * * *` |
| `@midnight` | Once a day (same as `@daily`) | `0 0 * * *` |
| `@hourly` | Once an hour | `0 * * * *` |
