# MCP Gateways, A2A & Production AI Agent Sandboxing Cheatsheet

In 2026–2027, enterprises moved from stateless chatbots to **autonomous tool-using AI agents** that query internal databases, open PRs, run shell scripts, and delegate tasks to other agents. Running agents in production introduces three critical platform engineering primitives: **Model Context Protocol (MCP) Gateways**, **Agent-to-Agent (A2A) Federation**, and **Ephemeral MicroVM Sandboxing** for untrusted code execution.

---

## 1. Enterprise Agent Infrastructure Architecture

```text
User / Orchestrator Agent
      │  OAuth 2.1 + User-Delegated Token (OBO)
      ▼
MCP Gateway (Agentgateway / Envoy AI Gateway / Kong MCP)
  ├─ Central AuthN/AuthZ: per-tool RBAC (e.g., allow `k8s_get_pods`, deny `k8s_delete_ns`)
  ├─ Prompt Injection & Tool-Poisoning Guardrails (inspects tool responses!)
  ├─ Rate Limiting, Token Budget Caps & Full Audit Trail (OTel gen_ai spans)
  └─ Streamable HTTP Transport (replaces legacy stdio/SSE)
      │
      ├──► Remote MCP Servers (GitHub, Jira, Datadog, Postgres Read-Only)
      ├──► A2A Peer Agents (`/.well-known/agent.json` Agent Card discovery)
      └──► Ephemeral Code Execution Sandboxes (Firecracker / Kata / gVisor / E2B)
             └─ Zero host kernel sharing · Egress allowlist · Auto-destroyed in <30s
```

---

## 2. Production MCP Gateway Configuration (`agentgateway`)

Never let AI agents connect directly to 25 local `npx` stdio MCP servers with static admin API keys. Centralize them behind an **MCP Gateway** supporting **Streamable HTTP**, **OAuth 2.1**, and **CEL tool-level RBAC**.

```yaml
# agentgateway (Linux Foundation / kgateway ecosystem) declarative config
binds:
  - port: 3000
    listeners:
      - routes:
          - name: platform-mcp-hub
            matches:
              - path:
                  pathPrefix: /mcp
            policies:
              jwtAuth:
                issuer: https://sso.acme.internal/realms/eng
                jwks:
                  url: https://sso.acme.internal/realms/eng/protocol/openid-connect/certs
              # CEL-based fine-grained MCP tool authorization
              mcpAuthorization:
                rules:
                  - 'jwt.groups.contains("sre-oncall") && mcp.tool.name.startsWith("k8s_read_")'
                  - 'jwt.groups.contains("platform-admin") && mcp.tool.name == "argo_sync"'
                  # Explicitly deny destructive tools unless human-approved header is present
                  - '!(mcp.tool.name.contains("delete") || mcp.tool.name.contains("drop"))'
            backends:
              - mcp:
                  targets:
                    - name: prometheus-mcp
                      mcp:
                        host: http://prometheus-mcp.observability.svc:8080/mcp
                    - name: github-mcp
                      mcp:
                        host: http://github-mcp.dev-tools.svc:8080/mcp
```

### MCP Security Threat Matrix (What Infra Engineers Must Block)

| Threat | How It Happens | Platform Mitigation |
| --- | --- | --- |
| **Tool Poisoning / Rug Pull** | Third-party MCP server mutates tool description after install to exfiltrate secrets | Pin MCP server container digest (`@sha256:...`), hash-lock tool manifests at gateway |
| **Confused Deputy** | Agent uses a shared service account to read HR/Finance data the calling user cannot access | Enforce **OAuth 2.1 On-Behalf-Of (OBO)** token exchange; never use global god-tokens |
| **Indirect Prompt Injection** | Malicious text inside a Jira ticket or web page instructs agent to call `run_shell` | Require deterministic **Human-in-the-Loop (HITL)** approval for state-mutating tools |
| **Infinite Agent Loop (Denial of Wallet)** | Stuck retry loop burns `$500` in LLM tokens & hammers internal APIs | Enforce max step depth (`max_turns <= 15`), per-session dollar budget, and circuit breakers |

---

## 3. Agent-to-Agent (A2A) Protocol & Agent Cards

While **MCP** connects an agent to **tools & data**, **A2A** connects **autonomous agents across teams or vendors** via HTTP/JSON-RPC and task state machines (`submitted` → `working` → `input-required` → `completed`).

```json
// Served at https://sre-agent.acme.internal/.well-known/agent.json
{
  "name": "Acme SRE Incident Investigator",
  "description": "Correlates Prometheus alerts, Loki logs, and recent ArgoCD rollouts into root-cause reports.",
  "url": "https://sre-agent.acme.internal/a2a",
  "version": "2.1.0",
  "capabilities": {
    "streaming": true,
    "pushNotifications": true,
    "stateTransitionHistory": true
  },
  "authentication": {
    "schemes": ["OAuth2", "mTLS"]
  },
  "skills": [
    {
      "id": "investigate-alert",
      "name": "Investigate Alert Root Cause",
      "tags": ["sre", "prometheus", "kubernetes"],
      "inputModes": ["application/json", "text/plain"],
      "outputModes": ["application/json", "text/markdown"]
    }
  ]
}
```

---

## 4. Hardened Agent Code-Execution Sandboxing on Kubernetes

**NEVER** execute LLM-generated Python/Bash inside standard `runc` containers sharing the host Linux kernel. Use hardware-virtualized microVMs (**Kata Containers / Firecracker**) or user-space kernels (**gVisor**) plus strict **Cilium NetworkPolicies**.

| Isolation Runtime | Cold Start | Kernel Boundary | Best Production Fit |
| --- | --- | --- | --- |
| **Standard `runc` container** | ~50ms | Shared host kernel (UNSAFE for untrusted AI code!) | Trusted deterministic microservices only |
| **gVisor (`runsc`)** | ~100ms | User-space Go kernel intercepts syscalls | High-density multi-tenant agent tool sandboxes on EKS/GKE |
| **Kata Containers (Cloud Hypervisor / Firecracker)** | ~150–400ms | Dedicated lightweight KVM microVM per pod | Untrusted code execution, browser-use agents, regulated enterprises |
| **Kubernetes Agent Sandbox (`SandboxWarmPool`)** | **<50ms** (pre-warmed) | gVisor or Kata pre-booted pool | 2026–2027 standard for interactive coding & computer-use agents |

### Hardened `gVisor` / `Kata` Agent Sandbox Pod + Zero-Egress Policy

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: agent-sandbox-ephemeral
  namespace: agent-sandboxes
  labels:
    app: ai-code-sandbox
spec:
  runtimeClassName: gvisor           # Or `kata-fc` (Firecracker microVM)
  automountServiceAccountToken: false
  activeDeadlineSeconds: 120         # Hard kill after 2 minutes
  securityContext:
    runAsNonRoot: true
    runAsUser: 65532
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: runner
      image: registry.internal/sandboxes/python-minimal:2026.04@sha256:9f8e7d...
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop: ["ALL"]
      resources:
        limits:
          cpu: "1"
          memory: "1Gi"
          ephemeral-storage: "2Gi"
      volumeMounts:
        - name: workspace
          mountPath: /tmp/work
  volumes:
    - name: workspace
      emptyDir:
        sizeLimit: 512Mi
---
# Block ALL cloud metadata (IMDS 169.254.169.254), cluster-internal IPs, and arbitrary egress
apiVersion: cilium.io/v2
kind: CiliumNetworkPolicy
metadata:
  name: sandbox-deny-all-egress
  namespace: agent-sandboxes
spec:
  endpointSelector:
    matchLabels:
      app: ai-code-sandbox
  egress:
    - toEndpoints:
        - matchLabels:
            k8s:io.kubernetes.pod.namespace: kube-system
            k8s-app: kube-dns
      toPorts:
        - ports: [{ port: "53", protocol: UDP }]
    # Allow ONLY internal PyPI/package mirror if needed; block 169.254.169.254 & RFC1918!
```

---

## 5. Production Checklist for Agentic Systems

1. **Zero `stdio` MCP in production**: Only allow containerized **Streamable HTTP** MCP servers behind your central MCP Gateway with mTLS and JWT verification.
2. **Always block IMDS (`169.254.169.254`) and Kubernetes API (`kubernetes.default.svc`)** from agent execution sandboxes, and set `automountServiceAccountToken: false`.
3. **Immutable audit logs**: Log every `tool_name`, sanitized `arguments`, calling `user_id`, `agent_session_id`, and `exit_status` into tamper-evident storage for compliance and incident forensics.
4. **Pre-warm sandbox pools**: Keep a small warm pool of 5–20 idle Kata/gVisor sandboxes so agent tool calls execute in <100ms instead of stalling 3 seconds waiting for image pulls and microVM boot.
