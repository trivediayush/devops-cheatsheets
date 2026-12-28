# Kubernetes DRA, Kueue & GPU Gang Scheduling Cheatsheet

Legacy `nvidia.com/gpu: 1` extended resources treat GPUs as opaque integers — Kubernetes cannot see **NVLink topology**, **dynamic MIG partitioning**, **RDMA NIC pairing**, or **all-or-nothing gang scheduling** for multi-node AI jobs. In 2026–2027, production AI platforms combine **Kubernetes DRA (Dynamic Resource Allocation)**, **Kueue** (with Topology-Aware Scheduling), and **JobSet / LeaderWorkerSet** to eliminate GPU deadlocks and maximize H100/B200 utilization.

---

## 1. The 2026–2027 AI Cluster Scheduling Stack

```text
AI Team submits Training / Fine-Tuning / Batch Eval Job (JobSet / PyTorchJob / RayJob)
      │
      ▼
Kueue (Namespace LocalQueue -> ClusterQueue -> Cohort Resource Borrowing)
  ├─ Enforces team GPU quotas + preemption priorities (Prod Inference > Training > Eval)
  ├─ All-or-Nothing Admission: holds pods suspended until ALL N GPUs are free (zero deadlock!)
  └─ Topology-Aware Scheduling (TAS): places 8-node job inside same NVLink / InfiniBand leaf switch
      │
      ▼
Kubernetes DRA (v1.32+ resource.k8s.io/v1beta1 -> v1)
  ├─ ResourceSlice: published by NVIDIA DRA Driver advertising GPU UUID, VRAM, MIG profiles, NVLink domain
  ├─ DeviceClass: platform-defined GPU tiers (e.g., h100-nvlink, h100-mig-1g10gb)
  └─ ResourceClaimTemplate: Pod requests structured attributes + shares GPU cleanly across containers
```

### Legacy Device Plugin vs. Kubernetes DRA

| Feature | Legacy `nvidia.com/gpu` Plugin | Kubernetes DRA (`resource.k8s.io`) |
| --- | --- | --- |
| **Expressiveness** | Integer count only (`"1"`, `"2"`) | CEL expressions on VRAM, compute capability, driver version, NVLink domain |
| **Dynamic MIG Partitioning** | Static node-level reboot/relabel required | On-demand MIG slice creation per `ResourceClaim` |
| **Cross-Container Sharing** | Hard/hacky | Native `ResourceClaim` shared by multiple containers in a Pod |
| **Topology Pairing (GPU + NIC)** | Blind to PCIe/NVSwitch affinity | Co-allocates GPU + matching InfiniBand/RoCE NIC on the same PCIe root complex |

---

## 2. Kubernetes DRA: `DeviceClass` & `ResourceClaimTemplate`

```yaml
# 1. Platform Team defines a DeviceClass targeting H100/B200 GPUs with >= 80Gi VRAM
apiVersion: resource.k8s.io/v1beta1
kind: DeviceClass
metadata:
  name: gpu-h100-80gb
spec:
  selectors:
    - cel:
        expression: >-
          device.driver == "gpu.nvidia.com" &&
          device.attributes["gpu.nvidia.com"].productName.contains("H100") &&
          device.capacity["gpu.nvidia.com"].memory.compareTo(quantity("78Gi")) >= 0
---
# 2. Application / ML Team requests 4 GPUs via ResourceClaimTemplate (no hardcoded node labels!)
apiVersion: resource.k8s.io/v1beta1
kind: ResourceClaimTemplate
metadata:
  name: training-4x-h100
  namespace: ml-training
spec:
  spec:
    devices:
      requests:
        - name: gpus
          deviceClassName: gpu-h100-80gb
          allocationMode: ExactCount
          count: 4
---
# 3. Pod consumes the claim cleanly
apiVersion: v1
kind: Pod
metadata:
  name: fsdp-trainer-0
  namespace: ml-training
spec:
  resourceClaims:
    - name: gpu-claim
      resourceClaimTemplateName: training-4x-h100
  containers:
    - name: trainer
      image: nvcr.io/nvidia/pytorch:25.02-py3
      resources:
        claims:
          - name: gpu-claim
```

---

## 3. Kueue: Multi-Tenant GPU Quotas, Borrowing & Topology-Aware Scheduling (TAS)

Without **Kueue**, two 16-GPU training jobs submitted to a 24-GPU cluster each grab 12 GPUs and **deadlock forever**, wasting `$400+/hour`. Kueue queues workloads until full capacity is available and supports **cohort borrowing** (idle GPUs from Team B can be loaned to Team A, then cleanly preempted when Team B needs them).

```yaml
# 1. Define Cluster Physical Fabric Topology (Rack -> NVLink Domain -> Node)
apiVersion: kueue.x-k8s.io/v1alpha1
kind: Topology
metadata:
  name: rdma-fabric-topology
spec:
  levels:
    - nodeLabel: topology.kubernetes.io/zone
    - nodeLabel: cloud.provider/network-block      # InfiniBand / RoCE spine block
    - nodeLabel: cloud.provider/nvlink-rack        # Rack / NVSwitch leaf
    - nodeLabel: kubernetes.io/hostname
---
# 2. ResourceFlavor bound to Topology
apiVersion: kueue.x-k8s.io/v1beta1
kind: ResourceFlavor
metadata:
  name: h100-rdma-flavor
spec:
  nodeLabels:
    gpu.nvidia.com/class: h100-sxm
  topologyName: rdma-fabric-topology
---
# 3. ClusterQueue with Cohort Borrowing & Preemption
apiVersion: kueue.x-k8s.io/v1beta1
kind: ClusterQueue
metadata:
  name: team-foundation-models-cq
spec:
  cohort: company-gpu-pool
  preemption:
    reclaimWithinCohort: Any
    withinClusterQueue: LowerPriority
  resourceGroups:
    - coveredResources: ["cpu", "memory", "nvidia.com/gpu"]
      flavors:
        - name: h100-rdma-flavor
          resources:
            - name: "nvidia.com/gpu"
              nominalQuota: 64
              borrowingLimit: 32      # Can borrow up to 32 idle GPUs from cohort
              lendingLimit: 48        # Willing to lend up to 48 idle GPUs
            - name: "cpu"
              nominalQuota: 512
            - name: "memory"
              nominalQuota: 4096Gi
---
# 4. Namespace-scoped LocalQueue (exposed to ML engineers)
apiVersion: kueue.x-k8s.io/v1beta1
kind: LocalQueue
metadata:
  name: ml-training-lq
  namespace: ml-training
spec:
  clusterQueue: team-foundation-models-cq
```

### Submitting a Topology-Aware Gang-Scheduled `JobSet`

```yaml
apiVersion: jobset.x-k8s.io/v1alpha2
kind: JobSet
metadata:
  name: llama-posttrain-run-42
  namespace: ml-training
  labels:
    kueue.x-k8s.io/queue-name: ml-training-lq
    kueue.x-k8s.io/priority-class: training-high
spec:
  replicatedJobs:
    - name: workers
      replicas: 1
      template:
        spec:
          parallelism: 4
          completions: 4
          template:
            metadata:
              annotations:
                # Require all 4 nodes (32 GPUs) inside the SAME network-block!
                kueue.x-k8s.io/podset-required-topology: cloud.provider/network-block
            spec:
              containers:
                - name: torchrun
                  image: registry.internal/ml/trainer:2026.04
                  resources:
                    limits:
                      nvidia.com/gpu: "8"
```

---

## 4. Day-2 Operations & Debugging Commands

```bash
# Inspect advertised DRA hardware slices across the cluster
kubectl get resourceslices -o wide
kubectl get resourceclaims -A

# Inspect Kueue queues, admitted vs pending workloads, and why a job is waiting
kubectl get clusterqueues,localqueues -A
kubectl get workloads -n ml-training
kubectl describe workload jobset-llama-posttrain-run-42-abc12 -n ml-training
# Look at status.conditions -> QuotaReserved / Evicted / Inadmissible reason!

# Check Kueue admission latency & GPU quota utilization in Prometheus
# kueue_cluster_queue_resource_usage{resource="nvidia.com/gpu"}
# kueue_pending_workloads{status="active"}
# kueue_evicted_workloads_total
```

---

## 5. Production Gotchas

1. **Always enable `waitForPodsReady` in Kueue**: Without `waitForPodsReady`, a JobSet with 1 broken GPU node can occupy 31 healthy GPUs while the 32nd pod sits in `ImagePullBackOff`. Enable `waitForPodsReady.timeout: 10m` so Kueue automatically evicts and requeues stalled jobs.
2. **Combine Kueue with NVIDIA Node Problem Detector / DCGM XID health checks**: Auto-taint nodes hitting fatal ECC/NVLink errors (`Xid 48`, `Xid 74`, `Xid 79`) so gang-scheduled jobs never land on degraded GPUs.
3. **Checkpoint frequency dictates preemption tolerance**: Only enable `reclaimWithinCohort` preemption on training queues that save async checkpoints (e.g., PyTorch DCP / TorchSnapshot) to NVMe/S3 every 15–30 minutes.


## **6. Hidden, Rare & Kueue / DRA CLI Diagnostics**

```bash
# audit GPU quota borrowing, pending queue depth & admitted workloads
kubectl get clusterqueues,localqueues,workloads -A -o wide
# see EXACT quota/flavor reason a training job stays pending
kubectl describe workload <name> -n <ns>
# inspect Kubernetes Dynamic Resource Allocation (DRA) GPU devices
kubectl get resourceslices,resourceclaims,resourceclaimtemplates -A
# verify driver-advertised GPU UUIDs, VRAM & topology attributes
kubectl describe resourceslice <node-slice>
```
