# YAML (YML) Cheatsheet

**YAML (YAML Ain't Markup Language, `.yml` / `.yaml`)** — the human-readable data serialization format behind Kubernetes manifests, Docker Compose, GitHub Actions, GitLab CI, Ansible playbooks, Helm values, and Argo CD. You read and write it every day in DevOps; mastering its indentation, block scalars, anchors, and quoting rules prevents 90% of config-driven outages.

---

## **1. Syntax Fundamentals & Indentation Rules**

```yaml
# Comments start with # (no built-in multi-line comments)
---                               # Optional document start marker
apiVersion: v1                    # Key: value (space after colon is REQUIRED)
kind: ConfigMap
metadata:
  name: app-config                # 2 spaces per indent level (standard)
  namespace: production
  labels:
    app: billing
    tier: backend
...                               # Optional document end marker
```

```text
Rules that never bend:
- Spaces ONLY for indentation — TAB characters are a syntax error.
- Be consistent within a block (2 spaces is the DevOps universal standard).
- Always put a space after ":" in key: value pairs and after "-" in list items.
- Case-sensitive: `Name` and `name` are two different keys.
- File extensions: `.yaml` and `.yml` are identical (`.yaml` is officially recommended).
```

---

## **2. Scalar Data Types & Quoting**

```yaml
# Strings — unquoted by default; quote when ambiguous or containing special chars
plain_string: hello world
single_quoted: 'literal \n — no escape sequences; double '' for a single quote'
double_quoted: "supports escapes: line1\nline2\t\"quoted\""

# Numbers
integer: 42
negative: -17
float_val: 3.14159
scientific: 1.2e+5
hex_val: 0x2A                     # 42
octal_val: 0o755                  # 493 (YAML 1.2 explicit octal)

# Booleans (YAML 1.2 — stick to lowercase true / false)
enabled: true
debug: false

# Null (all three mean null)
empty_value: null
tilde_null: ~
implicit_null:

# Dates & timestamps (ISO 8601)
release_date: 2026-05-14
deployed_at: 2026-05-14T18:30:00Z

# Explicit type casting (tags)
port_as_string: !!str 8080        # "8080" instead of integer 8080
flag_as_string: !!str true        # "true" instead of boolean true
count_as_float: !!float 3         # 3.0
```

**When to ALWAYS quote strings:**
* Versions & numeric IDs (`"1.10"`, `"00123"`, `"0755"`) — otherwise parsed as float/octal/int.
* Boolean-like words (`"yes"`, `"no"`, `"on"`, `"off"`, `"y"`, `"n"`, `"true"`, `"false"`).
* Strings containing `: `, `#`, `@`, `*`, `&`, `{`, `}`, `[`, `]`, `|`, `>`, `%`, `!`, or leading/trailing spaces.
* Cron expressions (`"*/5 * * * *"`), URLs with colons, and Kubernetes `env` values (`"8080"`, `"true"`).

---

## **3. Multi-Line Strings — Block Scalars (`|` vs `>`)**

The two styles (`|` literal vs `>` folded) combine with three **chomping indicators** (blank, `-`, `+`) to control trailing newlines.

```yaml
# | (Literal) — preserves every newline exactly (scripts, certs, configs)
script: |
  set -euo pipefail
  echo "line 1"
  echo "line 2"
# Result: "set -euo pipefail\necho \"line 1\"\necho \"line 2\"\n"

# > (Folded) — joins single newlines into spaces; blank lines stay newlines
description: >
  This long paragraph wraps nicely
  across multiple lines in YAML,
  but becomes a single line of text.

  A blank line starts a new paragraph.
# Result: "This long paragraph wraps nicely across multiple lines in YAML, but becomes a single line of text.\nA blank line starts a new paragraph.\n"
```

| Header | Style | Trailing Newlines | Common DevOps Use |
| --- | --- | --- | --- |
| `\|` | Literal (clip) | Keep **one** final `\n` | Shell scripts in CI steps, ConfigMap files |
| `\|-` | Literal (strip) | Strip **all** trailing `\n` | PEM certificates, SSH keys, inline SQL/JSON |
| `\|+` | Literal (keep) | Keep **all** trailing `\n` | Files requiring trailing blank lines |
| `>` | Folded (clip) | Keep **one** final `\n` | Long CLI commands, descriptions |
| `>-` | Folded (strip) | Strip **all** trailing `\n` | Single-line flags, annotations, log messages |
| `>+` | Folded (keep) | Keep **all** trailing `\n` | Rarely needed |

```yaml
# Explicit indentation indicator (when line 1 has leading spaces)
indented_snippet: |2
    two spaces preserved on line 1
  zero extra spaces on line 2
```

---

## **4. Collections — Mappings & Sequences**

```yaml
# Sequence (list) — block style
environments:
  - dev
  - staging
  - prod

# Sequence — flow style (inline, JSON-compatible)
ports: [80, 443, 8080]

# Mapping (dictionary / object) — block style
database:
  host: db.internal
  port: 5432
  ssl: true

# Mapping — flow style
resources: { cpu: "500m", memory: "256Mi" }

# List of mappings (most common pattern in K8s / Ansible / CI)
containers:
  - name: api
    image: ghcr.io/org/api:1.4.2
    ports:
      - containerPort: 8080
  - name: sidecar
    image: envoyproxy/envoy:v1.31.0

# Empty collections
empty_list: []
empty_map: {}
```

**JSON is valid YAML 1.2:** Every valid JSON document is also a valid YAML 1.2 document.

---

## **5. Anchors, Aliases & Merge Keys (`&`, `*`, `<<`)**

Reuse repeated configuration blocks without copy-pasting (widely supported in Docker Compose, GitLab CI, and PyYAML).

```yaml
# Define a reusable block with &anchor_name
defaults: &app_defaults
  restart: unless-stopped
  logging:
    driver: json-file
    options:
      max-size: "10m"
      max-file: "3"

services:
  api:
    <<: *app_defaults             # Merge all keys from &app_defaults
    image: myorg/api:2.1.0
    ports:
      - "8080:8080"

  worker:
    <<: *app_defaults
    image: myorg/worker:2.1.0
    restart: on-failure           # Overrides inherited `restart` key

# Merge multiple anchors (earlier anchor wins on conflict)
base_env: &base_env
  LOG_LEVEL: info
  TZ: UTC

prod_env: &prod_env
  LOG_LEVEL: warn
  METRICS_ENABLED: "true"

service_env:
  <<: [*prod_env, *base_env]      # Result: LOG_LEVEL=warn, METRICS_ENABLED="true", TZ=UTC

# Scalar / list alias reuse
default_image: &node_img node:22-alpine
build_image: *node_img
```

**Important caveats:**
* Merge keys (`<<:`) are a **shallow merge** — nested maps are replaced, not deep-merged.
* Anchors only work **within the same document** (not across `---` boundaries or external files).
* Merge keys (`<<`) are a YAML 1.1 extension; strict YAML 1.2 parsers (like `kubectl` / Go `yaml.v3` in some tools or GitHub Actions) may reject or ignore them — check tool support first.

---

## **6. Multi-Document Streams**

Combine multiple independent YAML documents in a single file with `---` (standard for Kubernetes manifests and Helm rendered output).

```yaml
---
apiVersion: v1
kind: Namespace
metadata:
  name: payments
---
apiVersion: v1
kind: Service
metadata:
  name: payments-api
  namespace: payments
spec:
  selector:
    app: payments-api
  ports:
    - port: 80
      targetPort: 8080
...
```

---

## **7. YAML in DevOps — Real-World Patterns**

```yaml
# 1. Docker Compose — x- extension fields + anchors (Compose Spec)
x-common: &common
  restart: unless-stopped
  networks: [backend]
  healthcheck:
    interval: 10s
    timeout: 3s
    retries: 3

services:
  api:
    <<: *common
    image: ghcr.io/acme/api:1.8.0
    environment:
      PORT: "8080"
      FEATURE_CACHE: "true"
```

```yaml
# 2. GitHub Actions — quoted cron, folded run block, matrix
name: CI
on:
  push:
    branches: [main]
  schedule:
    - cron: "0 3 * * 1"           # Quote cron — * starts an alias in YAML!
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Lint and test
        run: |
          npm ci
          npm test
```

```yaml
# 3. Kubernetes Deployment — env values MUST be strings
apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout
spec:
  replicas: 3
  selector:
    matchLabels:
      app: checkout
  template:
    metadata:
      labels:
        app: checkout
    spec:
      containers:
        - name: checkout
          image: ghcr.io/acme/checkout:3.2.1
          env:
            - name: MAX_CONNS
              value: "250"        # Unquoted 250 fails K8s schema validation
            - name: ENABLE_TRACING
              value: "true"
```

---

## **8. Querying, Editing & Validating YAML (`yq`, `yamllint`, Python)**

```bash
# yq (mikefarah/yq v4) — the jq of YAML
yq '.spec.replicas' deploy.yaml                              # read value
yq '.spec.template.spec.containers[0].image' deploy.yaml     # nested index
yq -i '.spec.replicas = 5' deploy.yaml                       # edit in place
yq -i '(.spec.template.spec.containers[] | select(.name == "api")).image = "app:v2"' deploy.yaml
yq 'select(.kind == "Deployment") | .metadata.name' all.yaml # filter multi-doc stream
yq -o=json '.' config.yaml                                   # YAML → JSON
yq -P '.' config.json                                        # JSON → pretty YAML
yq eval-all 'select(fileIndex == 0) * select(fileIndex == 1)' base.yaml prod.yaml  # deep merge

# Validation & linting
yamllint .                                                   # style + syntax lint
yamllint -d "{extends: relaxed, rules: {line-length: {max: 140}}}" deploy.yaml
kubeconform -strict -summary manifests/                      # validate against K8s schemas

# Quick syntax check without extra tools
python3 -c 'import sys, yaml; list(yaml.safe_load_all(open(sys.argv[1])))' deploy.yaml
```

```yaml
# .yamllint — practical team config
extends: default
rules:
  line-length:
    max: 120
    level: warning
  truthy:
    allowed-values: ["true", "false"]
    check-keys: false             # prevents false positives on GitHub Actions `on:`
  document-start: disable
  comments:
    min-spaces-from-content: 1
```

---

## **9. YAML 1.1 vs YAML 1.2 — The Norway Problem & Type Traps**

YAML 1.1 (still used by PyYAML, older Ruby/Ansible parsers, and some CI tools) silently coerces unquoted tokens into surprising types. YAML 1.2 fixed most of these, but always quote ambiguous scalars for portability.

| Unquoted YAML | YAML 1.1 Parsed As | YAML 1.2 Parsed As | Safe Fix |
| --- | --- | --- | --- |
| `NO` / `no` / `off` / `n` | `false` (boolean — **The Norway Problem!**) | `"NO"` (string) | `"NO"` |
| `on:` (GitHub Actions key) | `true:` (boolean key) | `"on":` (string key) | `"on":` (or YAML 1.2 parser) |
| `1.10` / `2.0` | `1.1` / `2.0` (float — drops trailing zero!) | `1.1` / `2.0` (float) | `"1.10"` |
| `0755` / `0123` | `493` / `83` (octal!) | `755` / `123` (int) | `"0755"` or `0o755` |
| `10:30` / `22:22` | `630` / `1342` (base-60 sexagesimal!) | `"10:30"` (string) | `"10:30"` |
| `null` / `~` | `null` | `null` | `"null"` (if literal string) |
| `* * * * *` | Syntax error (alias `*`) | Syntax error | `"* * * * *"` |

---

## **10. Gotchas — Read Before You Ship**

| Gotcha | What happens | The fix |
| --- | --- | --- |
| **Tabs in indentation** | Parser crashes with cryptic `found character '\t'` error | Configure editor to insert 2 spaces; run `yamllint` in CI |
| **Duplicate keys in same map** | Last key silently overwrites earlier key in many parsers | Enable `yamllint` `key-duplicates` rule |
| **Unquoted `: ` inside a value** | `msg: error: timeout` breaks mapping syntax | Quote the string: `msg: "error: timeout"` |
| **Unquoted `#` after a space** | `color: #ff0000` is parsed as `null` + comment! | Quote it: `color: "#ff0000"` |
| **K8s `env` / `ConfigMap` non-strings** | `value: 8080` or `value: true` fails `kubectl apply` | Always quote: `value: "8080"`, `value: "true"` |
| **`yaml.load()` in Python** | Arbitrary code execution via `!!python/object` tags | Always use `yaml.safe_load()` / `yaml.safe_load_all()` |
| **Helm indentation drift** | `toYaml .Values.x` alone breaks nested alignment | Pipe through `nindent`: `toYaml .Values.x \| nindent 8` |
| **Shallow merge on `<<:`** | Overriding one sub-key wipes sibling sub-keys in a nested map | Repeat nested map or merge with `yq` / Kustomize / Helm |
| **Trailing whitespace in `\|` blocks** | Hidden spaces break checksums, scripts, or heredocs | Enable `trailing-spaces` in `yamllint` and editor trim-on-save |


## **11. Hidden, Rare & Advanced `yq` & YAML Forensics**

Commands for wrangling multi-document Kubernetes manifests, expanding anchors, and catching silent YAML type bugs before they hit production.

```bash
# Multi-doc filtering, anchor expansion & schema conversion
# filter a single kind from a 20-doc bundle
yq 'select(.kind == "Deployment") | .metadata.name' all.yaml
# deep-merge two YAML files cleanly
yq eval-all 'select(fileIndex == 0) * select(fileIndex == 1)' base.yaml overlay.yaml
# expand all &anchors / *aliases to verify final output
yq 'explode(.)' anchored.yaml
# convert YAML → JSON for strict jq queries
yq -o=json '.' config.yaml | jq .
yq -P '.' config.json  # convert JSON → cleanly formatted YAML
# surgical in-place manifest edit
yq -i '.spec.template.spec.containers[0].image = "app:v2.1"' deploy.yaml

# Catch silent YAML footguns (Norway problem, octal modes, duplicate keys)
# spot unquoted octal trap
yq '.. | select(tag == "!!int" and (. | tostring | test("^0[0-7]+$")))' config.yaml
python3 -c 'import sys, yaml
class Strict(yaml.SafeLoader): pass
def no_dup(l, n, deep=False):
    m = {}
    for k, v in n.value:
        key = l.construct_object(k, deep=deep)
        if key in m: raise SystemExit(f"Duplicate key: {key}")
        m[key] = l.construct_object(v, deep=deep)
    return m
Strict.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, no_dup)
# fail fast on silent duplicate keys!
list(yaml.load_all(open(sys.argv[1]), Loader=Strict))' values.yaml
# lint entire repo with custom rule override
yamllint -d '{extends: default, rules: {line-length: {max: 140}}}' .
```

---

## **Learning Resources**

* 🔗 [Official YAML 1.2.2 Specification](https://yaml.org/spec/1.2.2/)
* 📦 [yq Documentation](https://mikefarah.gitbook.io/yq/) — CLI processor for YAML, JSON, and XML
* 🛡️ [yamllint Documentation](https://yamllint.readthedocs.io/) — linting rules and CI integration
* 🧪 [YAML Multiline Interactive Guide](https://yaml-multiline.info/) — visual breakdown of `|`, `>`, and chomping indicators
