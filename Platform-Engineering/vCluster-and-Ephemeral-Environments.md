# `vCluster` & Ephemeral Multi-Tenant Kubernetes Environments Cheatsheet

Spinning up a dedicated EKS/GKE/AKS cluster per developer, PR preview, or tenant costs `$150–$500+/month` in control plane fees and takes 15 minutes to boot. Namespaces alone fail when teams need **cluster-admin RBAC, custom CRDs (Crossplane, Istio, Operators), or different Kubernetes versions**. In 2026–2027, **`vCluster` (Virtual Kubernetes Clusters)** solves this by running full isolated Kubernetes control planes inside pods on a shared host cluster — booting in **<15 seconds** and cutting dev/staging cloud bills by **60–75%**.

---

## 1. Architecture: How `vCluster` Isolates Control Planes & Shares Nodes

```text
Host Kubernetes Cluster (1 shared EKS/GKE cluster + Karpenter autoscaled nodes)
  ├── Namespace: vcluster-pr-4821
  │     ├─ vCluster Pod (API Server + etcd/SQLite + Controller Manager + Syncer)
  │     │    └─ Tenant has FULL cluster-admin + own CRDs + own K8s 1.32 version!
  │     └─ Synced Workload Pods (scheduled onto shared host nodes with NetworkPolicy isolation)
  │
  └── Namespace: vcluster-team-payments
        ├─ Sleep Mode Controller: scales workloads to 0 replicas after 2h idle
        └─ Wakes automatically on first kubectl or Ingress HTTP request!
```

| Isolation Model | Boot Time | Supports Custom CRDs & Cluster-Admin? | Cost Overhead | Best Use Case |
| --- | --- | --- | --- | --- |
| **Plain K8s Namespace** | <1s | No (shared CRDs, noisy neighbor RBAC) | Minimal | Trusted microservices in same org |
| **Dedicated Cloud Cluster (EKS/GKE)** | 10–18m | Yes | High (control plane + idle system pods) | Hard compliance / PCI / regulated prod |
| **`vCluster` (Shared Host Nodes)** | **10–20s** | **Yes** (own API server, etcd & CRDs!) | **70% lower** | PR preview envs, CI integration tests, platform operator testing, dev clusters |
| **`vCluster` + Isolated NodePools** | 30–60s | Yes + dedicated compute/kernel isolation | Medium | SaaS B2B multi-tenant customer clusters |

---

## 2. Production `vcluster.yaml` Configuration (v0.22+ Schema)

```yaml
# vcluster.yaml — hardened multi-tenant virtual cluster with sleep mode & CRD isolation
controlPlane:
  distro:
    k8s:
      enabled: true
      version: "v1.32.2"
  backingStore:
    etcd:
      embedded:
        enabled: true              # Embedded HA etcd (no external DB needed for dev/staging!)
  statefulSet:
    highAvailability:
      replicas: 1                  # Set to 3 for shared multi-tenant production control planes
    resources:
      requests: { cpu: 200m, memory: 512Mi }
      limits:   { cpu: "2", memory: 2Gi }

# Sync ONLY what needs to run on host nodes; keep CRDs, RBAC, Secrets virtual!
sync:
  toHost:
    pods:
      enabled: true
    services:
      enabled: true
    ingresses:
      enabled: true
    persistentVolumeClaims:
      enabled: true
  fromHost:
    nodes:
      enabled: true
      selector:
        labels:
          workload-pool: shared-dev

# Hard tenant guardrails inside the host namespace
policies:
  networkPolicy:
    enabled: true                  # Blocks east-west traffic between different vClusters!
  resourceQuota:
    enabled: true
    quota:
      requests.cpu: "16"
      requests.memory: "32Gi"
      count/pods: "80"
  limitRange:
    enabled: true
  podSecurityStandard: restricted

# FinOps killer feature: auto-sleep idle PR/dev clusters!
sleepMode:
  enabled: true
  autoSleep:
    afterInactivity: 3600          # Sleep after 1h of zero kubectl/HTTP activity
    exclude:
      selector:
        labels:
          keep-awake: "true"
```

---

## 3. Essential `vcluster` CLI Commands

```bash
# Create a virtual cluster in seconds
vcluster create pr-4821 -n vcluster-pr-4821 -f vcluster.yaml --connect=false

# Connect local kubeconfig directly into the virtual cluster (creates isolated context)
vcluster connect pr-4821 -n vcluster-pr-4821

# Verify you are inside the virtual cluster with isolated namespaces & CRDs
kubectl get namespaces,nodes
kubectl apply -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml

# Manually pause / resume to save compute immediately
vcluster pause pr-4821 -n vcluster-pr-4821
vcluster resume pr-4821 -n vcluster-pr-4821

# Create a point-in-time etcd snapshot for CI test seeding or instant rollback
vcluster snapshot create pr-4821 oci://registry.internal/vcluster-snaps/seed:v1

# Tear down cleanly (auto-deletes all synced pods, PVCs, and ingresses)
vcluster delete pr-4821 -n vcluster-pr-4821 --delete-namespace
```

---

## 4. Ephemeral PR Preview Clusters with ArgoCD `ApplicationSet`

Combine **ArgoCD Pull Request Generator** + **vCluster Helm Chart** so every GitHub PR gets a full isolated Kubernetes cluster (including CRDs, Kafka/Postgres operators, and Ingress URL `https://pr-4821.preview.acme.dev`) that self-destructs when the PR merges!

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: pr-ephemeral-vclusters
  namespace: argocd
spec:
  goTemplate: true
  generators:
    - pullRequest:
        github:
          owner: acme-corp
          repo: core-platform
          labels: ["preview-cluster"]
        requeueAfterSeconds: 60
  template:
    metadata:
      name: "vcluster-pr-{{.number}}"
    spec:
      project: previews
      source:
        repoURL: https://charts.loft.sh
        chart: vcluster
        targetRevision: "0.24.0"
        helm:
          valuesObject:
            sync:
              toHost:
                ingresses: { enabled: true }
            policies:
              networkPolicy: { enabled: true }
      destination:
        server: https://kubernetes.default.svc
        namespace: "vcluster-pr-{{.number}}"
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
        syncOptions:
          - CreateNamespace=true
```

---

## 5. Production Gotchas

1. **Always enable `policies.networkPolicy.enabled: true` + Cilium/Calico**: By default, K8s namespaces allow cross-namespace pod traffic. Without a host-enforced NetworkPolicy, Tenant A's vCluster pod could reach Tenant B's vCluster Service IP.
2. **Never let untrusted tenants sync arbitrary host `StorageClasses` or hostPath volumes**: Enforce `podSecurityStandard: restricted` inside `vcluster.yaml` so a tenant with `cluster-admin` inside their virtual cluster still cannot mount host `/var/run/docker.sock` or escalate onto the host node.
3. **DNS & Cert-Manager integration**: Use a single wildcard TLS certificate (`*.preview.acme.dev`) + ExternalDNS on the host cluster so synced vCluster `Ingresses` get instant HTTPS without hitting Let's Encrypt rate limits on ephemeral PRs.
