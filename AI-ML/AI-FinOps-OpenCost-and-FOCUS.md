# AI FinOps, OpenCost & FOCUS 1.1 Cloud + GPU Attribution Cheatsheet

In 2026–2027, cloud bills are no longer just EC2 + RDS — they are a chaotic mix of **multi-cloud GPU clusters (`$30k+/mo` per 8×H100 node)**, **per-token LLM API bills**, **vector database storage**, and **multi-tenant Kubernetes workloads**. Industry FinOps teams now unify billing on **FOCUS 1.1** (FinOps Open Cost & Usage Specification), attribute K8s/GPU spend with **OpenCost**, and measure **AI Unit Economics (cost per 1k resolved tickets / cost per 1M tokens)**.

---

## 1. Unified Cloud + Kubernetes + AI Cost Architecture

```text
Billing & Telemetry Sources
  ├─ AWS CUR 2.0 / GCP BigQuery / Azure Exports  ──► Normalized to FOCUS 1.1 Schema
  ├─ Kubernetes + NVIDIA DCGM (MIG / GPU %)      ──► OpenCost Allocation Engine
  └─ AI Gateway (LiteLLM / Envoy AI / OTel)      ──► Per-Tenant / Per-Feature Token Cost
        │
        ▼
ClickHouse / DuckDB / FinOps Warehouse
  ├─ Showback / Chargeback per Team, Service & Customer Tier
  ├─ Idle GPU Detection (GPU SM util < 15% over 4h -> auto-ticket or scale down)
  └─ Unit Economics Dashboard ($ per 1M tokens, $ per agent resolution, gross margin %)
```

---

## 2. FOCUS 1.1: The Vendor-Neutral Multi-Cloud Billing Standard

Before **FOCUS** (Linux Foundation FinOps Foundation), every cloud named columns differently (`line_item_unblended_cost` in AWS vs `cost` in GCP vs `CostInBillingCurrency` in Azure). In 2026–2027, AWS, Azure, GCP, OCI, Snowflake, and Databricks all natively export **FOCUS 1.1**.

### Key FOCUS 1.1 Columns Every FinOps / Platform Engineer Queries

| FOCUS 1.1 Column | Meaning | Why It Matters |
| --- | --- | --- |
| `EffectiveCost` | Amortized cost including Savings Plans, Reserved Instances & CUDs | **Always use this** instead of `BilledCost` for true engineering team attribution |
| `ListCost` vs `ContractedCost` | Public list price vs. negotiated enterprise discount | Quantifies negotiated enterprise discount savings |
| `ChargeCategory` | `Usage`, `Purchase`, `Tax`, `Adjustment`, `Credit` | Filters out upfront RI purchase spikes cleanly |
| `CommitmentDiscountStatus` | `Used`, `Unused` | Immediately exposes wasted Reserved Instances / GPU reservations |
| `Tags` (JSON map) | Standardized `env`, `team`, `service`, `ai_feature` | Powers cross-cloud chargeback in one SQL query |

### Multi-Cloud GPU + AI Waste Query (FOCUS 1.1 SQL / DuckDB)

```sql
-- Find unused GPU reservations & unallocated AI spend across AWS + GCP + Azure in one query
SELECT
  ProviderName,
  RegionName,
  ServiceName,
  COALESCE(Tags['team'], 'UNALLOCATED') AS team,
  ROUND(SUM(EffectiveCost), 2) AS effective_usd,
  ROUND(SUM(CASE WHEN CommitmentDiscountStatus = 'Unused' THEN EffectiveCost ELSE 0 END), 2) AS wasted_reservation_usd
FROM focus_billing_v1_1
WHERE ChargePeriodStart >= CURRENT_DATE - INTERVAL '30 days'
  AND (ServiceCategory IN ('Compute', 'AI and Machine Learning') OR ResourceType LIKE '%GPU%')
GROUP BY 1, 2, 3, 4
ORDER BY effective_usd DESC
LIMIT 25;
```

---

## 3. OpenCost (CNCF Incubating) for Kubernetes & GPU Allocation

```bash
# 1. Install OpenCost with Prometheus + DCGM GPU metrics integration
helm repo add opencost https://opencost.github.io/opencost-helm-chart
helm upgrade --install opencost opencost/opencost \
  --namespace opencost --create-namespace \
  --set opencost.prometheus.internal.serviceName=kube-prometheus-stack-prometheus \
  --set opencost.prometheus.internal.namespaceName=monitoring \
  --set opencost.exporter.defaultClusterId=prod-us-east-eks \
  --set opencost.ui.enabled=true

# 2. Query real-time cost breakdown by namespace & label via OpenCost API
curl -s "http://opencost.opencost.svc:9003/allocation/compute?window=7d&aggregate=namespace&accumulate=true" | jq '.data[0] | to_entries[] | {ns: .key, total: .value.totalCost, gpu: .value.gpuCost, idle: .value.idle}'

# 3. Export OpenCost data directly in FOCUS format for FinOps warehouse ingestion
kubectl port-forward -n opencost svc/opencost 9003:9003
curl -s "http://localhost:9003/allocation?window=24h&format=csv" > k8s-daily-cost.csv
```

---

## 4. High-Leverage AI & GPU Cost Optimization Playbook

| Optimization Lever | Typical Savings | Engineering Implementation |
| --- | --- | --- |
| **Model Routing (Cascading)** | **40%–70%** | Route simple extraction/classification to small fast models (`Flash` / `8B FP8`) via AI Gateway; escalate only hard turns to frontier models |
| **Prefix / Prompt Caching** | **50%–85% on input** | Keep static system instructions + tool schemas at the exact start of prompts; enable `--enable-prefix-caching` (vLLM) / RadixAttention (SGLang) |
| **FP8 / INT4 Quantization** | **~50% GPU count** | Run 70B models on 2× H100 FP8 instead of 4× H100 BF16 with <0.5% eval accuracy delta |
| **NVIDIA MIG + Scale-to-Zero** | **60%+ on dev/staging** | Carve A100/H100 into `1g.10gb` slices for embeddings/dev; use KEDA HTTP/Queue autoscaling to zero off-hours |
| **Spot GPU + Karpenter Consolidation** | **50%–75% on batch** | Run batch evals, embeddings & checkpointed training on Spot GPU `NodePool` with `consolidateAfter: 2m` |
| **Batch API (24h Async)** | **50% flat discount** | Move nightly document indexing, offline evals & summarization to provider Batch APIs |

---

## 5. Essential GPU Waste & AI Unit-Cost PromQL Queries

```promql
# 1. Zombie GPUs: Allocated to a Pod, but GPU Tensor/SM Utilization < 10% for 2 hours
avg_over_time(DCGM_FI_DEV_GPU_UTIL[2h]) < 10
  and on(pod, namespace) (kube_pod_status_phase{phase="Running"} == 1)

# 2. Daily Token Cost Burn Rate by Feature & Model (from AI Gateway / OTel metrics)
sum by (feature, model) (
  increase(ai_gateway_request_cost_usd_total[24h])
)

# 3. Cost Efficiency Ratio: Prompt Cache Hit Savings %
sum(rate(gen_ai_usage_cache_read_input_tokens_total[1h]))
  / sum(rate(gen_ai_usage_input_tokens_total[1h]))
```

---

## 6. Production Gotchas

1. **Idle GPU != Idle CPU**: A pod holding `nvidia.com/gpu: 1` at 2% utilization still blocks 100% of that GPU's `$3–$5/hour` cost. Bill teams on **allocated GPU-hours**, NOT utilized GPU-hours, to incentivize right-sizing and MIG adoption.
2. **Enforce mandatory label policies at admission**: Use **Kyverno** to reject any Deployment/JobSet missing `cost-center`, `team`, and `service` labels — unallocated spend quickly becomes the #1 line item in growing AI orgs.
3. **Watch hidden egress & vector DB bills**: Cross-AZ traffic between Kubernetes pods and GPU nodes or S3 model weight pulls without VPC Gateway Endpoints can silently add 15–25% to AI infra spend. Always cache model weights on local NVMe or same-AZ FSx/OCI ModelCars.


## **7. Hidden, Rare & AI Cost Audit Commands**

```bash
# Query OpenCost HTTP API directly for idle GPU spend & per-namespace attribution
curl -s "http://opencost.monitoring:9003/allocation/compute?window=24h&aggregate=namespace" | jq '.data[0] | to_entries[] | {ns: .key, gpuCost: .value.gpuCost, totalCost: .value.totalCost}'
# quantify wasted idle cluster/GPU dollars over the last 7 days
curl -s "http://opencost.monitoring:9003/allocation/compute?window=7d&aggregate=cluster&idle=true" | jq '.data[0].__idle__'
```
