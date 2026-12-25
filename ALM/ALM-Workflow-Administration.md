# ALM Workflow Administration — Advanced Cheatsheet

**Less-common lifecycle, audit, and automation operations for issue trackers and delivery governance.**

---

## **1. Jira CLI & REST Diagnostics**

```bash
# Jira Cloud REST: inspect current identity and project metadata
curl -fsS -u "$JIRA_EMAIL:$JIRA_API_TOKEN" \
  -H 'Accept: application/json' "$JIRA_BASE/rest/api/3/myself" | jq '{accountId,displayName}'
curl -fsS -u "$JIRA_EMAIL:$JIRA_API_TOKEN" \
  "$JIRA_BASE/rest/api/3/project/PLAT" | jq '{key,name,projectTypeKey}'
# Search with the current enhanced search endpoint
curl -fsS -G -u "$JIRA_EMAIL:$JIRA_API_TOKEN" \
  --data-urlencode 'jql=project = PLAT AND statusCategory != Done ORDER BY updated DESC' \
  "$JIRA_BASE/rest/api/3/search" | jq '.issues[].key'
```

---

## **2. Workflow & Audit Checks**

```text
Jira UI / project administration:
  Project settings → Workflows       Inspect active workflow scheme
  Project settings → Permissions     Review role and permission grants
  Project settings → Issue types     Check required fields and screens
  Admin → Audit log                  Trace configuration changes
```

---

## **3. Tuleap CLI / API Patterns**

```bash
# Discover API entry point and available tracker metadata
curl -fsS "$TULEAP_URL/api" -H "X-Auth-AccessKey: $TULEAP_TOKEN" | jq .
# Keep API tokens out of shell history and process arguments in shared hosts.
# Use a protected netrc/curl config file for repeatable automation.
curl --config "$HOME/.config/tuleap/curl.conf" "$TULEAP_URL/api/projects"
```

---

## **4. Governance Queries to Keep Handy**

- Find issues with no owner, no target release, or stale status before a release.
- Audit workflow transitions that bypass required approvals.
- Export change history before bulk migrations; test migrations against a non-production project first.
- Prefer narrowly scoped API tokens and rotate them after automation ownership changes.