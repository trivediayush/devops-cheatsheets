# Kubernetes Gateway API Inference Extension & `llm-d` Cheatsheet

Standard Layer-7 load balancers (`NGINX`, `Envoy` round-robin) fail catastrophically on LLM inference traffic because requests vary by **100× in token count**, **KV-cache residency** determines latency, and **LoRA adapters** live on specific GPU replicas. In 2026–2027, the Kubernetes SIG-Network **Gateway API Inference Extension** (`InferencePool`, `InferenceModel`) and the CNCF/industry **`llm-d`** distributed inference stack solve this with **KV-cache-aware routing, priority shedding, and disaggregated Prefill/Decode scheduling**.

---

## 1. Architecture: Traditional L7 Proxy vs. Inference-Aware Gateway

```text
Clients (Realtime Chat / Batch Eval / Agent Tool Loops)
      │
      ▼
Gateway (Envoy Gateway / GKE Gateway / Istio / kgateway)
      │  ext_proc gRPC call (sub-millisecond routing decision)
      ▼
Endpoint Picker (EPP) — Gateway API Inference Extension
  ├─ Reads live vLLM / SGLang pod metrics (KV-cache %, waiting queue, loaded LoRAs)
  ├─ Scores pods: prefix-cache locality + queue depth + criticality tier
  └─ Sheds Sheddable batch traffic when GPU queue > threshold
      │
      ▼
InferencePool (vLLM / SGLang / llm-d Prefill & Decode Workers)
  ├─ Prefill Pool (compute-bound, high TFLOPS, transfers KV via NIXL / RDMA)
  └─ Decode Pool  (memory-bandwidth-bound, low ITL, streams tokens)
```

### Why Standard Round-Robin Breaks on GPUs

| Failure Mode | Standard L7 Load Balancer | Gateway API Inference Extension + `llm-d` |
| --- | --- | --- |
| **Prefix Cache Misses** | Sends follow-up turns of the same agent session to random pods (re-computes 32k prompt every turn) | **Prefix-cache-aware scorer** routes shared system/session prefixes to the pod already holding the KV blocks |
| **Head-of-Line Blocking** | One 64k-context summarization request stalls 20 interactive chat users behind it | **Criticality-based fairness** (`Critical` vs `Standard` vs `Sheddable`) + priority queuing |
| **LoRA Adapter Thrashing** | Routes `adapter-a` to pods that must evict `adapter-b` from VRAM | **LoRA-aware affinity** pins adapter traffic to warm replicas |
| **Prefill / Decode Interference** | Long prompt prefill spikes inter-token latency (ITL) for streaming users on the same GPU | **`llm-d` PD Disaggregation** separates prefill pods from decode pods over RDMA/NIXL |

---

## 2. Installing Gateway API Inference Extension CRDs & EPP

```bash
# 1. Install Kubernetes Gateway API (v1.2+) and Inference Extension CRDs
export IGW_VERSION=v0.3.0
kubectl apply -f https://github.com/kubernetes-sigs/gateway-api/releases/download/v1.2.1/standard-install.yaml
kubectl apply -f https://github.com/kubernetes-sigs/gateway-api-inference-extension/releases/download/${IGW_VERSION}/manifests.yaml

# 2. Verify Inference CRDs are registered
kubectl get crds | grep inference.networking.x-k8s.io
# inferenceobjectives.inference.networking.x-k8s.io
# inferencepools.inference.networking.x-k8s.io

# 3. Deploy Endpoint Picker (EPP) for an InferencePool via Helm
helm install llama-70b-epp \
  oci://registry.k8s.io/gateway-api-inference-extension/charts/inferencepool \
  --version ${IGW_VERSION} \
  --namespace ai-inference \
  --set inferencePool.modelServers.matchLabels.app=vllm-llama3-70b \
  --set provider.name=envoy-gateway
```

---

## 3. Production `InferencePool`, `InferenceObjective` & `HTTPRoute`

```yaml
# 1. InferencePool: groups GPU model-server pods + binds the Endpoint Picker (EPP)
apiVersion: inference.networking.x-k8s.io/v1alpha2
kind: InferencePool
metadata:
  name: llama3-70b-pool
  namespace: ai-inference
spec:
  targetPortNumber: 8000
  selector:
    app: vllm-llama3-70b
  extensionRef:
    name: llama-70b-epp
    failureMode: FailClose
---
# 2. InferenceObjective (formerly InferenceModel): maps OpenAI model names, LoRA adapters & criticality
apiVersion: inference.networking.x-k8s.io/v1alpha2
kind: InferenceObjective
metadata:
  name: prod-agent-critical
  namespace: ai-inference
spec:
  modelName: "acme-support-agent-lora"
  criticality: Critical          # Critical | Standard | Sheddable
  poolRef:
    name: llama3-70b-pool
  targetModels:
    - name: "support-v2-lora"
      weight: 90
    - name: "support-v3-canary-lora"
      weight: 10
---
# 3. HTTPRoute: attaches the InferencePool directly as a Gateway backendRef
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: llm-inference-route
  namespace: ai-inference
spec:
  parentRefs:
    - name: ai-inference-gateway
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /v1/chat/completions
      backendRefs:
        - group: inference.networking.x-k8s.io
          kind: InferencePool
          name: llama3-70b-pool
      timeouts:
        request: 300s
        backendRequest: 300s
```

---

## 4. `llm-d` Distributed Inference & KV-Cache Routing

**`llm-d`** combines vLLM, Kubernetes Gateway API Inference Extension, **NIXL** (NVIDIA Inference Xfer Library), and distributed KV-cache indexing to turn a cluster of GPUs into one elastic inference fabric.

### Core `llm-d` Components

| Component | Role in Production |
| --- | --- |
| **`llm-d-inference-scheduler`** | Extensible EPP with pluggable filters & scorers (`prefix-cache-scorer`, `kv-cache-utilization-scorer`, `queue-depth-scorer`) |
| **`llm-d-kv-cache-manager`** | Tracks KV-cache block hashes across vLLM pods and offloaded CPU RAM / NVMe / Lustre tiers |
| **`llm-d-routing-sidecar`** | Coordinates Prefill-to-Decode handoff using NIXL over RoCEv2 / InfiniBand / NVLink |
| **ModelService Helm Chart** | Deploys synchronized Prefill + Decode `LeaderWorkerSet` pools with matching tokenizer & model weights |

### Configuring Weighted EPP Scoring (`EndpointPickerConfig`)

```yaml
apiVersion: inference.networking.x-k8s.io/v1alpha1
kind: EndpointPickerConfig
plugins:
  - type: low-queue-filter
    parameters:
      maxQueueSize: 16
  - type: prefix-cache-scorer
    parameters:
      blockSizeTokens: 16
      maxPrefixBlocksToMatch: 256
  - type: kv-cache-utilization-scorer
  - type: queue-scorer
schedulingProfiles:
  - name: default
    plugins:
      - pluginRef: prefix-cache-scorer
        weight: 3        # Prioritize KV-cache hit to slash TTFT by 50-85%
      - pluginRef: kv-cache-utilization-scorer
        weight: 2        # Avoid pods nearing KV preemption (>85%)
      - pluginRef: queue-scorer
        weight: 2
```

---

## 5. Essential Day-2 Operations & Debugging

```bash
# Inspect InferencePool readiness and active endpoints discovered by EPP
kubectl get inferencepool,inferenceobjective -n ai-inference -o wide
kubectl describe inferencepool llama3-70b-pool -n ai-inference

# Check EPP routing decisions & shedding metrics directly
kubectl port-forward -n ai-inference svc/llama-70b-epp 9090:9090
curl -s http://localhost:9090/metrics | grep -E "inference_pool|inference_model|epp_"

# Key Prometheus alerts for Inference Gateway SREs:
# 1. Sheddable traffic rejection spike (capacity exhaustion warning)
rate(inference_model_request_error_total{error_code="ResourceExhausted"}[5m]) > 0.5

# 2. Prefix cache hit ratio drop (indicates broken session routing or oversized prefix churn)
sum(rate(vllm:gpu_prefix_cache_hit_rate[5m])) / count(vllm:gpu_prefix_cache_hit_rate) < 0.4

# 3. EPP ext_proc latency SLO (must stay < 5ms p99)
histogram_quantile(0.99, sum(rate(inference_extension_epp_request_duration_seconds_bucket[5m])) by (le))
```

---

## 6. Production Gotchas & Anti-Patterns

1. **Never set short Envoy idle/request timeouts**: Streaming reasoning models (`o-series`, DeepSeek-R1, Qwen3-Thinking) can think for 60–180s before emitting final tokens. Set `HTTPRoute.spec.rules[].timeouts.request: 300s` and enable SSE keepalive pings.
2. **Scraped metric staleness**: EPP polls vLLM `/metrics` every `50ms–200ms`. If scrape latency exceeds 500ms, EPP routes bursts to an already-saturated pod (herd effect). Keep EPP co-located in the same zone and tune `refreshMetricsInterval`.
3. **Disaggregation break-even point**: Prefill/Decode disaggregation only beats co-located chunked prefill when **average prompt length > 2,000 tokens** and you have **>= 100 Gbps RDMA / RoCE / InfiniBand** interconnect between nodes. On slow VPC Ethernet, stick to chunked prefill + prefix-cache routing.
4. **Always classify agent background jobs as `Sheddable`**: Eval pipelines, nightly RAG re-indexing, and offline summarization must carry `criticality: Sheddable` so traffic spikes never degrade live user TTFT.
