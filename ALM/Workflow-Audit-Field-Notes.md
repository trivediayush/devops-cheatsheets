# Workflow Audit Field Notes

**Advanced lifecycle administration commands and checks for Jira and Tuleap.**

---

## **1. Jira Cloud REST**

```bash
curl -fsS -u "$JIRA_EMAIL:$JIRA_API_TOKEN" "$JIRA_BASE/rest/api/3/myself" | jq '{accountId,displayName}'
curl -fsS -u "$JIRA_EMAIL:$JIRA_API_TOKEN" "$JIRA_BASE/rest/api/3/project/PLAT" | jq '{key,name,projectTypeKey}'
curl -fsS -G -u "$JIRA_EMAIL:$JIRA_API_TOKEN" --data-urlencode 'jql=project = PLAT AND statusCategory != Done ORDER BY updated DESC' "$JIRA_BASE/rest/api/3/search" | jq '.issues[].key'
```

## **2. Audit & Governance**

- Project settings → Workflows: identify the active workflow scheme.
- Project settings → Permissions: review role grants and inherited access.
- Admin → Audit log: correlate configuration changes with incident timestamps.
- Find issues without an owner, target release, or recent update before a release cut.

## **3. Tuleap API**

```bash
curl -fsS "$TULEAP_URL/api" -H "X-Auth-AccessKey: $TULEAP_TOKEN" | jq .
curl --config "$HOME/.config/tuleap/curl.conf" "$TULEAP_URL/api/projects"
```

**Safety:** use scoped API tokens, export change history before bulk migrations, and test workflow changes in a non-production project.