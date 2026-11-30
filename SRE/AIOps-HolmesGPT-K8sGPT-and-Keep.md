# Autonomous AIOps: HolmesGPT, K8sGPT & Keep Cheatsheet

Alert fatigue kills SRE teams faster than outages. In 2026–2027, production AIOps moved past generic chatbots into **deterministic correlation + read-only agentic root-cause investigation**: **Keep** deduplicates and correlates multi-tool alert storms, **HolmesGPT** (CNCF Sandbox) automatically queries Prometheus, Loki, Kubernetes, and ArgoCD to write an evidence-backed root-cause hypothesis inside Slack/PagerDuty before the on-call engineer even opens their laptop, and **K8sGPT** continuously scans clusters for misconfigurations.

---

## 1. Production AIOps Triage Pipeline

```text
Prometheus / Datadog / CloudWatch / Sentry / Grafana Alerts
      │
      ▼
Keep (Open-Source AIOps Alert Correlation & Workflow Engine)
  ├─ Deduplicates 40 downstream pod alerts into 1 topology-correlated Incident
  ├─ Enriches with recent Git commits / ArgoCD sync events / service owner
  └─ Triggers HolmesGPT investigation webhook (strictly read-only RBAC!)
      │
      ▼
HolmesGPT (CNCF Agentic SRE Investigator)
  ├─ Executes deterministic toolsets: kubectl describe/logs, PromQL, Loki, Git diff, Runbooks
  ├─ Cites exact pod events, OOM timestamps & commit SHAs (zero unverified guesses)
  └─ Posts Root Cause + Suggested Fix to Slack/PagerDuty -> Human approves rollback
```

---

## 2. Keep: Declarative Alert Correlation & Enrichment Workflows

```yaml
# keep/workflows/correlate-and-investigate-oom.yaml
workflow:
  id: k8s-oom-correlate-holmes
  description: "Correlate cascading pod restarts and invoke HolmesGPT root-cause analysis"
  triggers:
    - type: alert
      filters:
        - key: alertname
          value: r"(KubePodCrashLooping|KubeContainerOOMKilled|HighErrorRate)"
        - key: severity
          value: r"(critical|high)"
  steps:
    - name: fetch-recent-argocd-syncs
      provider:
        type: argocd
        config: "{{ providers.prod-argocd }}"
        with:
          app_name: "{{ alert.labels.service }}"
    - name: run-holmes-investigation
      provider:
        type: webhook
        with:
          url: "http://holmesgpt.aiops.svc:5050/api/investigate"
          method: POST
          body:
            source: "prometheus"
            title: "{{ alert.name }}"
            description: "{{ alert.description }}"
            subject:
              namespace: "{{ alert.labels.namespace }}"
              pod: "{{ alert.labels.pod }}"
            context:
              recent_deploys: "{{ steps.fetch-recent-argocd-syncs.results }}"
  actions:
    - name: post-enriched-slack-thread
      provider:
        type: slack
        config: "{{ providers.sre-slack }}"
        with:
          channel: "#incidents-prod"
          message: |
            *Correlated Incident:* {{ alert.name }} (`{{ alert.labels.namespace }}`)
            *HolmesGPT Root Cause:* {{ steps.run-holmes-investigation.results.analysis }}
            *Runbook:* https://wiki.internal/runbooks/{{ alert.name }}
```

---

## 3. HolmesGPT: CLI, Custom Toolsets & Read-Only Kubernetes Deployment

### Fast CLI Investigation (On-Call Terminal Workflow)

```bash
# Install HolmesGPT CLI
brew install robusta-dev/homebrew-holmesgpt/holmesgpt

# Investigate a live Alertmanager / PagerDuty alert with Kubernetes + Prometheus tools
holmes investigate alertmanager \
  --alertmanager-url http://alertmanager.monitoring.svc:9093 \
  --model anthropic/claude-sonnet-4-5

# Ask ad-hoc cluster forensics questions (read-only kubectl + logs + events + metrics)
holmes ask "Why did checkout-api pods in prod restart 6 times in the last 30 minutes? Check OOM events, memory working set, and recent Helm revisions."
```

### Custom HolmesGPT Toolset (`custom_toolsets.yaml`)

Connect HolmesGPT to internal company APIs (feature flags, database slow-query logs, deployment tracker) using **strictly read-only commands**:

```yaml
toolsets:
  acme_feature_flags:
    description: "Inspect recent LaunchDarkly / OpenFeature flag flips in production"
    tools:
      - name: "list_recent_flag_changes"
        description: "Returns feature flags modified in the last N hours for a service"
        command: "curl -sS https://flags.internal/api/audit?service={{ service }}&hours={{ hours }}"
  argocd_readonly:
    description: "Read-only ArgoCD application sync history and diff"
    tools:
      - name: "argocd_app_history"
        description: "Get last 5 ArgoCD deployments and Git SHAs"
        command: "argocd app history {{ app_name }} --output json"
```

---

## 4. K8sGPT Operator: Continuous Cluster Diagnostics & Custom Analyzers

```bash
# Install K8sGPT CLI & run local cluster audit (deterministic analyzers even without an LLM!)
k8sgpt analyze --filter=Pod,Deployment,StatefulSet,Ingress,Node --namespace=prod --output=json

# Enable anonymization so pod names, IPs, and secrets NEVER leave your cluster to external LLM APIs
k8sgpt analyze --explain --anonymize --backend localai

# Deploy K8sGPT Operator inside cluster to export findings as Prometheus metrics
helm install k8sgpt oci://ghcr.io/k8sgpt-ai/charts/k8sgpt-operator \
  --namespace aiops --create-namespace
```

```yaml
# K8sGPT CRD running continuously with Prometheus metrics export
apiVersion: core.k8sgpt.ai/v1alpha1
kind: K8sGPT
metadata:
  name: prod-cluster-analyzer
  namespace: aiops
spec:
  ai:
    enabled: true
    model: qwen3-32b-fp8
    backend: openai
    baseUrl: http://llm-gateway.ai-inference.svc:8000/v1   # Internal self-hosted LLM!
    anonymized: true
  filters: ["Pod", "PersistentVolumeClaim", "HorizontalPodAutoscaler", "Gateway"]
  sink:
    type: slack
    webhook: https://hooks.slack.com/services/...
```

---

## 5. Autonomous Remediation Guardrails (Tiered Blast-Radius Model)

| Automation Tier | Allowed Actions | Required Guardrail |
| --- | --- | --- |
| **Tier 0: Observe & Triage** | Read pods, PromQL, Loki, Git diffs, post hypothesis | Read-only K8s ClusterRole; PII & secret redaction |
| **Tier 1: Reversible Mitigation** | Cordon unhealthy GPU node, clear full `/tmp`, scale HPA minReplicas +20% | Deterministic idempotent playbook; max 1 action per 30m per service |
| **Tier 2: State-Mutating Fix** | `argo rollouts abort`, rollback Helm release, drain node | **Human-in-the-Loop Slack approval button** + change freeze check |
| **Tier 3: Prohibited for AI** | DB schema drops, IAM policy widening, firewall/BGP changes, deleting PVCs | Hard-blocked at MCP Gateway / RBAC layer |

---

## 6. Production Gotchas

1. **Never grant write RBAC to an AIOps agent ServiceAccount**: Bind HolmesGPT / K8sGPT strictly to a read-only `ClusterRole` that explicitly **excludes `secrets` and `configmaps` containing credentials**.
2. **Evidence-or-nothing prompting**: Configure HolmesGPT runbooks so every hypothesis must cite exact pod names, timestamps, metric values, or Git SHAs — train on-call engineers to treat uncited claims as noise.
3. **Measure AIOps ROI with real SRE metrics**: Track **MTTD (Mean Time to Diagnose)**, **alert-to-incident compression ratio** (target >= 5:1 via Keep), and **investigation accuracy rate** (thumbs-up/down feedback in Slack).
