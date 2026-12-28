# SGLang, RadixAttention & Disaggregated Prefill/Decode Cheatsheet

Alongside vLLM, **SGLang** has become a premier high-throughput LLM & VLM serving runtime in 2026–2027 — especially for **multi-turn AI agents**, **structured JSON/tool-call outputs**, **DeepSeek/Qwen Mixture-of-Experts (MoE)** models, and **Prefill/Decode (PD) disaggregation** over Mooncake and NIXL.

---

## 1. Core Innovations: Why Infra Teams Deploy SGLang

```text
Multi-Turn Agent Requests (Shared System Prompt + Tool Schemas + Few-Shot Context)
      │
      ▼
SGLang Router (Cache-Aware Load Balancer)
      │  Longest-prefix radix match
      ▼
SGLang Runtime (SRT)
  ├─ RadixAttention: LRU radix tree reuses KV-cache across ALL requests & tool turns
  ├─ Zero-Overhead CPU Scheduler: overlaps batch scheduling with GPU forward pass
  ├─ XGrammar / Compressed FSM: jump-forward constrained JSON/regex decoding (3-5x faster)
  └─ DeepEP + FP8 / NVFP4: high-efficiency multi-node Expert Parallelism for MoE models
```

| Capability | vLLM (V1 Engine) | SGLang (SRT) | When to Pick Which |
| --- | --- | --- | --- |
| **Prefix Cache Structure** | Hash-based Automatic Prefix Caching (APC) | **RadixAttention** (dynamic radix tree with LRU eviction) | SGLang excels on branching agent trees & shared multi-turn histories |
| **Structured JSON / Tool Calling** | Guided decoding (xgrammar / outlines) | Native **XGrammar** + jump-forward token skipping | SGLang achieves near-zero latency overhead on strict JSON schemas |
| **MoE Multi-Node (DeepSeek / Qwen3)** | Data Parallel Attention + EP | **DP Attention + DeepEP + Two-Batch Overlap (TBO)** | Industry benchmark leader for 600B+ sparse MoE models |
| **Enterprise Ecosystem** | Broadest K8s/NIM/llm-d adoption | Rapidly growing; native `sglang-router` (Rust) | Run SGLang for agentic & MoE workloads; vLLM for broadest model support |

---

## 2. Production SGLang Launch Flags (2026–2027)

### High-Throughput Single-Node Serving (H100 / H200 / B200)

```bash
# Serve an FP8 70B+ model with RadixAttention, chunked prefill, and Prometheus metrics
python3 -m sglang.launch_server \
  --model-path /models/Qwen/Qwen3-72B-Instruct-FP8 \
  --host 0.0.0.0 \
  --port 30000 \
  --tp 4 \
  --quantization fp8 \
  --kv-cache-dtype fp8_e4m3 \
  --mem-fraction-static 0.88 \
  --chunked-prefill-size 8192 \
  --context-length 65536 \
  --schedule-policy lpm \                 # Longest Prefix Match maximizes RadixAttention hits
  --grammar-backend xgrammar \            # Ultra-fast constrained JSON decoding
  --enable-metrics \                      # Exposes Prometheus /metrics
  --enable-torch-compile \                # Optional kernel fusion for smaller batch latency
  --tool-call-parser qwen25               # Native OpenAI tool_calls parser
```

### Multi-Node MoE Serving (Data-Parallel Attention + Expert Parallelism)

```bash
# Node 0 (Head) — 2x 8-GPU H200 nodes (16 GPUs total, DP Attention + EP)
python3 -m sglang.launch_server \
  --model-path /models/deepseek-ai/DeepSeek-R1 \
  --tp 16 \
  --dp-size 16 \
  --enable-dp-attention \
  --ep-size 16 \
  --enable-deepep-moe \
  --deepep-mode normal \
  --dist-init-addr 10.0.1.10:20000 \
  --nnodes 2 \
  --node-rank 0 \
  --trust-remote-code \
  --enable-metrics
```

---

## 3. Prefill / Decode (PD) Disaggregation with Mooncake / NIXL

Separating **Prefill** (compute-bound prompt processing) from **Decode** (memory-bandwidth-bound token generation) prevents long prompts from causing jittery streaming stalls for other users.

```bash
# 1. Start Prefill Worker (optimized for large batches & high TTFT throughput)
python3 -m sglang.launch_server \
  --model-path /models/meta-llama/Llama-3.3-70B-Instruct \
  --tp 4 \
  --disaggregation-mode prefill \
  --disaggregation-transfer-backend nixl \
  --disaggregation-ib-device mlx5_0 \
  --port 30001

# 2. Start Decode Worker (optimized for low ITL & large concurrent decode batch)
python3 -m sglang.launch_server \
  --model-path /models/meta-llama/Llama-3.3-70B-Instruct \
  --tp 4 \
  --disaggregation-mode decode \
  --disaggregation-transfer-backend nixl \
  --disaggregation-ib-device mlx5_0 \
  --port 30002

# 3. Start Rust-based SGLang Router connecting Prefill & Decode pools
python3 -m sglang_router.launch_router \
  --pd-disaggregation \
  --prefill http://prefill-0:30001 \
  --decode http://decode-0:30002 \
  --policy cache_aware \
  --host 0.0.0.0 \
  --port 8000
```

---

## 4. Kubernetes `LeaderWorkerSet` Manifest for SGLang

```yaml
apiVersion: leaderworkerset.x-k8s.io/v1
kind: LeaderWorkerSet
metadata:
  name: sglang-moe-cluster
  namespace: ai-inference
spec:
  replicas: 1
  leaderWorkerTemplate:
    size: 2                    # 1 leader + 1 worker (16 GPUs total)
    restartPolicy: RecreateGroupOnPodRestart
    leaderTemplate:
      spec:
        containers:
          - name: sglang
            image: lmsysorg/sglang:v0.4.6-cu124
            command: ["python3", "-m", "sglang.launch_server"]
            args:
              - "--model-path=/models/deepseek-v3"
              - "--tp=16"
              - "--nnodes=$(LWS_GROUP_SIZE)"
              - "--node-rank=$(LWS_WORKER_INDEX)"
              - "--dist-init-addr=$(LWS_LEADER_ADDRESS):20000"
              - "--host=0.0.0.0"
              - "--port=30000"
              - "--enable-metrics"
            resources:
              limits:
                nvidia.com/gpu: "8"
                rdma/rdma_shared_device_a: "1"
            readinessProbe:
              httpGet:
                path: /health
                port: 30000
              initialDelaySeconds: 120
              periodSeconds: 15
```

---

## 5. Key SGLang Prometheus Metrics & SRE Tuning

```promql
# 1. RadixAttention Prefix Cache Hit Rate (target > 60% for agentic traffic)
sglang:cache_hit_rate

# 2. Token Usage / KV-Cache Pressure (autoscale above 0.80 to prevent evictions)
sglang:token_usage

# 3. Waiting Queue Length (primary KEDA autoscaling trigger)
sglang:num_queue_reqs

# 4. Time To First Token (TTFT) p95
histogram_quantile(0.95, sum(rate(sglang:time_to_first_token_seconds_bucket[5m])) by (le))

# 5. Inter-Token Latency (ITL / TPOT) p95 (target < 40ms for interactive UX)
histogram_quantile(0.95, sum(rate(sglang:inter_token_latency_seconds_bucket[5m])) by (le))
```

### Production Tuning Rules

1. **Always check `--mem-fraction-static` on CUDA Graph capture**: If pods OOM during startup warmup, lower `--mem-fraction-static` from `0.90` to `0.84` or cap `--cuda-graph-max-bs 128`.
2. **Use `--schedule-policy lpm` for multi-turn agents**: Switching from `fcfs` to `lpm` (Longest Prefix Match) dramatically increases RadixAttention hits, but pair with `--schedule-conservativeness 0.3` to avoid starving long-running requests.
3. **Never mount `/dev/shm` at default 64MB**: NCCL all-reduce deadlocks or crashes silently with small `/dev/shm`. Always mount an `emptyDir: { medium: Memory, sizeLimit: 32Gi }` at `/dev/shm`.
4. **Benchmark with realistic distributions**: Run `python3 -m sglang.bench_serving --backend sglang --dataset-name random --random-input 4096 --random-output 512 --request-rate 8` before promoting any image tag.


## **6. Hidden, Rare & Inference Benchmarking Commands**

```bash
# measure live TTFT, TPOT, inter-token latency & throughput
python3 -m sglang.bench_serving --backend sglang --num-prompts 200 --request-rate 8
# inspect active model path, context length & quantization
curl -s http://127.0.0.1:30000/get_model_info | jq .
# clear RadixAttention KV cache cleanly between benchmark runs
curl -s -X POST http://127.0.0.1:30000/flush_cache
# read live KV-cache saturation & batch occupancy metrics
curl -s http://127.0.0.1:30000/metrics | grep -E 'sglang:(num_running_reqs|num_queue_reqs|gen_throughput|token_usage)'
```
