# AI Infrastructure — Advanced Operations Cheatsheet

**Rare but operationally important commands for model serving, GPU scheduling, artifact inspection, and inference debugging.**

---

## **1. Model & Runtime Inspection**

```bash
# Inspect a Hugging Face model without downloading all weights
huggingface-cli env
hf cache scan
hf cache delete

# vLLM runtime: inspect server health and metrics
curl -fsS http://localhost:8000/health
curl -fsS http://localhost:8000/metrics | grep -E 'vllm:|gpu_cache'
# OpenAI-compatible model discovery
curl -fsS http://localhost:8000/v1/models | jq .

# Ollama inventory and model metadata
ollama list
ollama show llama3 --modelfile
ollama ps
```

---

## **2. GPU & CUDA Diagnostics**

```bash
nvidia-smi -q -d ECC,POWER,TEMPERATURE,CLOCK,UTILIZATION
nvidia-smi --query-gpu=uuid,name,memory.total,memory.used,compute_mode --format=csv
nvidia-smi pmon -c 1                 # per-process GPU activity
nvidia-smi topo -m                   # PCIe/NVLink topology
nvidia-smi nvlink --status
dcgmi discovery -l                   # DCGM device inventory
dcgmi diag -r 2                      # medium DCGM diagnostics
```

---

## **3. Dataset & Model Artifact Integrity**

```bash
sha256sum model.safetensors
safetensors-cli inspect model.safetensors
du -sh ~/.cache/huggingface/hub
find /models -type f -name '*.safetensors' -print0 | xargs -0 sha256sum
# Validate a dataset manifest before a training run
python -m json.tool dataset-manifest.json >/dev/null
```

---

## **4. Scheduling & Capacity Clues**

```bash
kubectl get nodes -L nvidia.com/gpu.product,nvidia.com/gpu.count
kubectl describe node <gpu-node> | grep -A8 -E 'Capacity:|Allocatable:'
kubectl get pods -A -o wide | grep -E 'Pending|ContainerCreating'
kubectl get events -A --sort-by=.lastTimestamp | grep -iE 'gpu|nvidia|insufficient'
```

**Operational notes:** record model revision, tokenizer revision, CUDA/runtime versions, GPU SKU, quantization, and serving flags with every benchmark. Never compare throughput numbers across different batch sizes or prompt/output token distributions.