# Envoy AI Gateway & `kgateway` (Next-Gen Cloud-Native AI Routing) Cheatsheet

When an organization calls **OpenAI, Google Vertex/Gemini, AWS Bedrock, Anthropic, and self-hosted vLLM/SGLang clusters**, scattering API keys and retry logic across 40 microservices creates an operational and security nightmare. In 2026–2027, CNCF's **Envoy AI Gateway** and **`kgateway`** (formerly Gloo Gateway, CNCF) bring **Kubernetes Gateway API-native AI traffic control**: **token-based rate limiting**, **multi-provider automatic failover**, **semantic caching**, **prompt guardrails**, and **centralized credential injection** right at the Envoy data plane.

---

## 1. Architecture: Centralized AI Data Plane on Kubernetes

```text
Internal Microservices & AI Agents (Call ONE unified OpenAI-compatible URL: `http://ai-gw.internal/v1`)
      │  Zero vendor API keys inside application pods!
      ▼
Envoy AI Gateway / kgateway (Kubernetes Gateway API + Envoy Proxy + ext_proc)
  ├─ Credential Injection: injects AWS IAM / GCP OIDC / OpenAI keys per Backend
  ├─ Token Rate Limiter: limits Team A to 200k tokens/min (counts REAL input+output tokens!)
  ├─ Semantic Cache (Redis/Valkey Vector): serves identical/similar queries in <15ms ($0 cost)
  ├─ Prompt Guardrails: blocks PII / jailbreaks / off-policy content before leaving VPC
  └─ Smart Fallback: Self-hosted vLLM (primary) -> AWS Bedrock (failover) -> Vertex AI (overflow)
```

| Feature | Legacy API Gateway (`NGINX` / `ALB`) | Python AI Proxy (`LiteLLM`) | Envoy AI Gateway / `kgateway` |
| --- | --- | --- | --- |
| **Rate Limiting Unit** | Requests/sec (blind to 10-token vs 100k-token prompt!) | Tokens/min + USD budget | **Exact LLM Input/Output Tokens/min** via Envoy `BackendTrafficPolicy` |
| **Data-Plane Performance** | High (C/C++) | Medium (Python GIL / async overhead at high RPS) | **Ultra-High (C++ Envoy + Go/Rust ext_proc)** |
| **Kubernetes Native CRDs** | Basic Ingress | Helm ConfigMap | **Native Gateway API (`AIGatewayRoute`, `AIServiceBackend`, `InferencePool`)** |
| **Unified Ingress + AI + MCP** | No | AI only | **Yes** — handles HTTP/gRPC, LLM APIs, and MCP tool gateways in one control plane |

---

## 2. Envoy AI Gateway: Multi-Provider Failover & Credential Injection

```yaml
# 1. AIServiceBackend: Self-hosted vLLM cluster (Primary) + AWS Bedrock (Overflow/Failover)
apiVersion: aigateway.envoyproxy.io/v1alpha1
kind: AIServiceBackend
metadata:
  name: vllm-primary
  namespace: ai-gateway
spec:
  schema:
    name: OpenAI
  backendRef:
    name: vllm-llama3-70b-svc
    namespace: ai-inference
    port: 8000
---
apiVersion: aigateway.envoyproxy.io/v1alpha1
kind: AIServiceBackend
metadata:
  name: aws-bedrock-failover
  namespace: ai-gateway
spec:
  schema:
    name: AWSBedrock
  backendRef:
    name: bedrock-runtime-backend
    port: 443
---
# 2. BackendSecurityPolicy: Injects cloud credentials securely at the gateway (zero keys in apps!)
apiVersion: aigateway.envoyproxy.io/v1alpha1
kind: BackendSecurityPolicy
metadata:
  name: bedrock-oidc-auth
  namespace: ai-gateway
spec:
  targetRef:
    group: aigateway.envoyproxy.io
    kind: AIServiceBackend
    name: aws-bedrock-failover
  type: AWSCredentials
  awsCredentials:
    region: us-east-1
    oidcExchangeToken:
      awsRoleArn: arn:aws:iam::123456789012:role/envoy-ai-gateway-bedrock
---
# 3. AIGatewayRoute: Route by `x-ai-eg-model` header with weighted split & automatic fallback
apiVersion: aigateway.envoyproxy.io/v1alpha1
kind: AIGatewayRoute
metadata:
  name: unified-llm-route
  namespace: ai-gateway
spec:
  parentRefs:
    - name: internal-ai-gateway
      kind: Gateway
      group: gateway.networking.k8s.io
  rules:
    - matches:
        - headers:
            - type: Exact
              name: x-ai-eg-model
              value: acme-default-chat
      backendRefs:
        - name: vllm-primary
          priority: 0              # Serve from internal H100 GPUs first
        - name: aws-bedrock-failover
          priority: 1              # Seamlessly spill over on 429 / 503 / GPU saturation!
  llmRequestCosts:
    - metadataKey: llm_total_token
      type: TotalToken             # Feeds real streaming token counts back to Envoy Rate Limit!
```

---

## 3. Token-Based Rate Limiting per Tenant / Team

Prevent one runaway agent loop from starving every other team's LLM quota:

```yaml
apiVersion: gateway.envoyproxy.io/v1alpha1
kind: BackendTrafficPolicy
metadata:
  name: tenant-token-rate-limit
  namespace: ai-gateway
spec:
  targetRefs:
    - group: gateway.networking.k8s.io
      kind: HTTPRoute
      name: unified-llm-route
  rateLimit:
    type: Global
    global:
      rules:
        - clientSelectors:
            - headers:
                - name: x-tenant-id
                  type: Distinct
          limit:
            requests: 250000          # 250k total tokens per minute per tenant
            unit: Minute
          cost:
            request:
              from: Number
              number: 0               # Don't charge upfront on request arrival
            response:
              from: Metadata
              metadata:
                namespace: io.envoyproxy.ai_gateway
                key: llm_total_token  # Charge actual prompt + completion tokens from response!
```

---

## 4. Essential Operations & Debugging Commands

```bash
# Install Envoy Gateway + Envoy AI Gateway CRDs & controller
helm install eg oci://docker.io/envoyproxy/gateway-helm --version v1.3.0 \
  -n envoy-gateway-system --create-namespace
helm install aieg oci://docker.io/envoyproxy/ai-gateway-helm --version v0.2.0 \
  -n envoy-ai-gateway-system --create-namespace

# Inspect AI routes, backend translation status & live Envoy config
kubectl get aigatewayroutes,aiservicebackends,backendsecuritypolicies -A
kubectl describe aigatewayroute unified-llm-route -n ai-gateway

# Test unified OpenAI endpoint with tenant header & observe token accounting
curl -s http://ai-gw.internal/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "x-tenant-id: team-checkout" \
  -d '{"model":"acme-default-chat","messages":[{"role":"user","content":"Summarize K8s PDBs in 1 line."}]}'
```

---

## 5. Production Gotchas

1. **Always inspect streaming `usage` chunks (`stream_options: {"include_usage": true}`)**: When clients stream responses via SSE, older OpenAI-compatible servers omit token counts unless `include_usage: true` is enforced/injected by the AI Gateway — without it, response-cost token rate limiting reports `0` tokens!
2. **Tune semantic cache similarity thresholds conservatively (`>= 0.96`)**: Aggressive semantic caching (`0.85`) causes catastrophic cross-tenant or subtle-nuance collisions (e.g., *"refund order #102"* returning cached output for *"refund order #103"*). Always scope semantic cache keys by `tenant_id` + `model` + `system_prompt_hash`.
3. **Keep egress guardrails fast (<30ms)**: Running a slow 7B guardrail model synchronously on every prompt destroys TTFT. Use lightweight regex/DeBERTa PII classifiers on CPU/ONNX at the gateway and run deeper LLM safety checks asynchronously or only on external-facing tiers.
