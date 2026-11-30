# KubeRay & SkyPilot Multi-Cloud AI Compute Cheatsheet

Modern AI teams rarely run exclusively on one cloud region — H100/B200 capacity fluctuates daily across AWS, GCP, Azure, CoreWeave, Nebius, and on-prem Kubernetes. In 2026–2027, **KubeRay** (distributed Python/RLHF/data pipelines on K8s) and **SkyPilot** (multi-cloud GPU broker with automatic spot recovery and failover) form the standard portable compute layer for MLOps & Platform teams.

---

## 1. Architecture: SkyPilot + KubeRay Together

```text
ML Engineer / CI Pipeline (`sky launch` / `sky jobs launch` / `sky serve`)
      │
      ▼
SkyPilot Optimizer & Catalog
  ├─ Compares real-time GPU pricing & availability across AWS, GCP, Azure, OCI, K8s
  ├─ Auto-provisions cheapest available H100/L40S/A100 (or targets internal K8s cluster first)
  └─ Managed Spot Recovery: detects cloud preemption -> checkpoints -> relaunches in another zone/cloud
      │
      ▼
Kubernetes Target Cluster (KubeRay Operator)
  ├─ RayCluster : interactive Jupyter / distributed data prep (Ray Data)
  ├─ RayJob     : ephemeral RLHF / batch embedding / Spark replacement (auto-deletes cluster after finish)
  └─ RayService : HA multi-model serving with zero-downtime blue/green cluster upgrades
```

---

## 2. KubeRay Production Manifests

### Zero-Downtime `RayService` (Multi-Model / RAG Pipeline Serving)

```yaml
apiVersion: ray.io/v1
kind: RayService
metadata:
  name: rag-rerank-service
  namespace: ai-serving
spec:
  serviceUnhealthySecondThreshold: 900
  deploymentUnhealthySecondThreshold: 300
  serveConfigV2: |
    applications:
      - name: embed_and_rerank
        route_prefix: /v1/rerank
        import_path: serving.rerank_app:deployment
        runtime_env:
          pip: ["vllm==0.7.3", "sentence-transformers==3.4.1"]
        deployments:
          - name: RerankerDeployment
            autoscaling_config:
              min_replicas: 2
              max_replicas: 16
              target_ongoing_requests: 8
              upscale_delay_s: 5
              downscale_delay_s: 120
            ray_actor_options:
              num_gpus: 0.5         # Fractional GPU packing inside Ray!
  rayClusterConfig:
    rayVersion: "2.44.0"
    enableInTreeAutoscaling: true
    headGroupSpec:
      rayStartParams:
        num-cpus: "0"               # Never schedule heavy actors onto the Head pod!
        dashboard-host: "0.0.0.0"
      template:
        spec:
          containers:
            - name: ray-head
              image: rayproject/ray-ml:2.44.0-py311-gpu
              resources:
                requests: { cpu: "4", memory: "16Gi" }
                limits:   { cpu: "4", memory: "16Gi" }
    workerGroupSpecs:
      - groupName: l40s-workers
        replicas: 2
        minReplicas: 2
        maxReplicas: 12
        rayStartParams: {}
        template:
          spec:
            containers:
              - name: ray-worker
                image: rayproject/ray-ml:2.44.0-py311-gpu
                resources:
                  limits:
                    nvidia.com/gpu: "1"
                    cpu: "8"
                    memory: "32Gi"
```

### Ephemeral `RayJob` (Auto-Teardown Distributed Batch / RLHF)

```yaml
apiVersion: ray.io/v1
kind: RayJob
metadata:
  name: multimodal-dedup-2026-04
  namespace: ml-batch
spec:
  shutdownAfterJobFinishes: true
  ttlSecondsAfterFinished: 600
  entrypoint: python jobs/ray_data_embed.py --input s3://lake/raw --output s3://lake/vectors
  submitterPodTemplate:
    spec:
      restartPolicy: Never
      containers:
        - name: submitter
          image: rayproject/ray:2.44.0-py311
  rayClusterSpec:
    rayVersion: "2.44.0"
    headGroupSpec:
      rayStartParams: { num-cpus: "0" }
      template:
        spec:
          containers:
            - name: ray-head
              image: rayproject/ray:2.44.0-py311
    workerGroupSpecs:
      - groupName: gpu-batch
        replicas: 4
        template:
          spec:
            containers:
              - name: ray-worker
                image: rayproject/ray-ml:2.44.0-py311-gpu
                resources:
                  limits: { nvidia.com/gpu: "1" }
```

---

## 3. SkyPilot: Multi-Cloud GPU Orchestration & Spot Recovery

### Task Spec (`train-managed-spot.yaml`)

```yaml
name: qwen-lora-finetune

resources:
  accelerators: { H100: 8, A100-80GB: 8 }   # Ordered fallback preference
  any_of:
    - infra: k8s/internal-gpu-cluster       # Try on-prem / EKS first
    - infra: aws                            # Spill over to AWS Spot
    - infra: gcp                            # Spill over to GCP Spot
  use_spot: true
  disk_size: 500

file_mounts:
  /checkpoints:
    name: acme-ml-checkpoints-bucket        # Persists across spot preemptions!
    store: s3
    mode: MOUNT

workdir: ./training-repo

setup: |
  uv pip install --system -r requirements.txt

run: |
  torchrun --nproc_per_node=$SKYPILOT_NUM_GPUS_PER_NODE \
    train.py --resume-from /checkpoints/latest --save-dir /checkpoints
```

### Essential SkyPilot CLI Commands

```bash
# Check configured clouds & Kubernetes contexts + real-time GPU availability
sky check
sky show-gpus H100 --all

# Launch an interactive dev cluster (auto-stops after 30m idle!)
sky launch -c dev-gpu train-managed-spot.yaml --idle-minutes-to-autostop 30 --down

# Submit a Managed Job with automatic cross-region/cross-cloud spot recovery
sky jobs launch -n lora-run-42 train-managed-spot.yaml
sky jobs queue
sky jobs logs 42

# Deploy a multi-cloud auto-scaling inference endpoint (SkyServe)
sky serve up serve-vllm.yaml -n prod-llm
sky serve status prod-llm

# Cost hygiene: list & tear down forgotten clusters
sky status --refresh
sky down dev-gpu -y
```

---

## 4. KubeRay & SkyPilot Day-2 Operations

```bash
# Inspect KubeRay clusters, jobs, and GCS fault tolerance status
kubectl get rayclusters,rayjobs,rayservices -A
kubectl logs -n ai-serving -l ray.io/node-type=head -c ray-head --tail=100

# Trigger zero-downtime upgrade: change serveConfigV2 or rayClusterConfig in RayService
# KubeRay spins up a new RayCluster, waits until Serve deployments pass health checks,
# atomically flips the K8s Service selector, and drains the old cluster!

# Enable GCS Fault Tolerance on Ray Head (critical for production!)
# Set RAY_GCS_STORAGE=redis and external HA Redis in headGroupSpec env vars
# so a Head pod OOM/eviction does NOT kill running worker actors!
```

---

## 5. Production Gotchas

1. **Always set `num-cpus: "0"` on `headGroupSpec`**: If Ray schedules compute tasks on the Head pod, memory spikes crash the Global Control Store (GCS) and take down the entire cluster.
2. **Never skip GCS external Redis for `RayService`**: Without external Redis (`RAY_REDIS_ADDRESS`), a node drain on the Head pod causes full service outage during restart.
3. **Always set `--idle-minutes-to-autostop` + `--down` in SkyPilot**: Stopped GPU VMs still bill for EBS/PD disks unless `--down` tears down the instance after idle timeout; store outputs in mounted S3/GCS buckets instead.
4. **Watch Ray Object Store (`/dev/shm`) sizing**: Ray defaults to 30% of container memory for Plasma object store. For Ray Data multimodal pipelines, explicitly set `RAY_object_store_memory` and mount memory-backed `/dev/shm` so large tensors don't spill to slow root disk.
