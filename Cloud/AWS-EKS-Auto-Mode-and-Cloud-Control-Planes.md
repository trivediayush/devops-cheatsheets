# AWS EKS Auto Mode, GKE Autopilot & Managed Cloud Control Planes Cheatsheet

In 2026–2027, platform teams stopped spending 30% of their sprint upgrading AMI security patches, tuning `aws-load-balancer-controller`, juggling CoreDNS/VPC-CNI add-on matrices, and maintaining self-managed Karpenter deployments. Modern cloud Kubernetes runs on **Managed Autonomous Modes** — **AWS EKS Auto Mode**, **GKE Autopilot**, and **Azure AKS Automatic** — paired with **EKS Pod Identity** and **AWS VPC Lattice** for zero-node-ops production clusters.

---

## 1. Architecture: Legacy Managed Node Groups vs. Autonomous Cloud K8s

```text
Standard EKS / GKE Cluster (2022–2024)       EKS Auto Mode / GKE Autopilot (2026–2027)
├─ Maintain Managed Node Groups / AMIs       ├─ Zero AMI patching (immutable Bottlerocket / COS)
├─ Manually install Karpenter, EBS CSI,      ├─ Built-in Compute, Storage, Load Balancing &
│  ALB Controller, VPC CNI, CoreDNS          │  Pod Networking managed by cloud control plane
├─ Manage IRSA OIDC thumbprints per cluster  ├─ EKS Pod Identity / GKE Workload Identity Fleet
└─ Static node idle overhead (25–40% waste)  └─ Just-in-time node bin-packing + 21-day auto-rotation
```

| Capability | AWS EKS Auto Mode | GKE Autopilot | Azure AKS Automatic |
| --- | --- | --- | --- |
| **Underlying Node OS** | Immutable Bottlerocket (read-only, auto-rotated ≤21d) | Container-Optimized OS (COS) | Azure Linux |
| **Built-in Autoscaling** | Managed Karpenter (`NodeClass` + `NodePool`) | Google-managed NAP + Pod-based billing | Managed Karpenter (NAP) |
| **Built-in Networking / LB** | Managed VPC CNI + NetworkPolicy + ALB/NLB (`IngressClassParams`) | Dataplane V2 (Cilium eBPF) + Gateway API | Cilium eBPF + App Routing |
| **Workload IAM Standard** | **EKS Pod Identity** (replaces IRSA) | **Workload Identity Federation** | **Workload Identity (OIDC)** |
| **GPU / AI Support** | Custom GPU `NodePool` (H100/L40S/G6e) | Autopilot GPU & TPU Pod classes | GPU NAP NodePools |

---

## 2. AWS EKS Auto Mode: Custom `NodeClass` & `NodePool` (2026–2027)

With EKS Auto Mode enabled, AWS manages the `general-purpose` and `system` NodePools out of the box. For specialized workloads (Spot batch, Graviton ARM64, or NVIDIA GPU inference), define declarative `NodeClass` + `NodePool` resources directly using the `eks.amazonaws.com/v1` API — **no Karpenter Helm chart to upgrade!**

```yaml
# 1. NodeClass targeting private subnets, KMS-encrypted gp3 NVMe, and custom SG
apiVersion: eks.amazonaws.com/v1
kind: NodeClass
metadata:
  name: gpu-inference-nc
spec:
  role: arn:aws:iam::123456789012:role/eks-auto-node-role
  subnetSelectorTerms:
    - tags:
        karpenter.sh/discovery: prod-eks-auto
  securityGroupSelectorTerms:
    - tags:
        karpenter.sh/discovery: prod-eks-auto
  ephemeralStorage:
    size: 200Gi               # Large NVMe scratch for OCI model weights cache!
    iops: 6000
    throughput: 500
---
# 2. Managed NodePool for GPU & Spot AI workloads with automatic consolidation
apiVersion: karpenter.sh/v1
kind: NodePool
metadata:
  name: gpu-inference-pool
spec:
  template:
    spec:
      nodeClassRef:
        group: eks.amazonaws.com
        kind: NodeClass
        name: gpu-inference-nc
      taints:
        - key: nvidia.com/gpu
          effect: NoSchedule
      requirements:
        - key: eks.amazonaws.com/instance-category
          operator: In
          values: ["g", "p"]
        - key: eks.amazonaws.com/instance-gpu-name
          operator: In
          values: ["l40s", "h100"]
        - key: karpenter.sh/capacity-type
          operator: In
          values: ["on-demand", "spot"]
  disruption:
    consolidationPolicy: WhenEmptyOrUnderutilized
    consolidateAfter: 2m
  limits:
    nvidia.com/gpu: "32"
```

---

## 3. EKS Pod Identity (Replacing Legacy IRSA)

Legacy IRSA forced you to maintain per-cluster OIDC provider ARNs inside IAM trust policies (breaking when recreating clusters or scaling past 20 clusters). **EKS Pod Identity** uses a single reusable trust policy (`pods.eks.amazonaws.com`) and supports **IAM Session Tags** (`aws:PrincipalTag/eks-cluster-name`, `kubernetes-namespace`) for ABAC!

```json
// Single reusable IAM Role Trust Policy across ALL clusters!
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "pods.eks.amazonaws.com" },
      "Action": ["sts:AssumeRole", "sts:TagSession"]
    }
  ]
}
```

```bash
# Bind a Kubernetes ServiceAccount to an IAM Role in 1 command (zero SA annotations needed!)
aws eks create-pod-identity-association \
  --cluster-name prod-eks-auto \
  --namespace payments \
  --service-account checkout-api \
  --role-arn arn:aws:iam::123456789012:role/checkout-api-role

# Audit all Pod Identity associations on a cluster
aws eks list-pod-identity-associations --cluster-name prod-eks-auto
```

---

## 4. AWS VPC Lattice + Gateway API (Multi-Cluster / Multi-Account Mesh Without Sidecars)

Instead of running heavyweight Istio east-west gateways across 15 AWS accounts, **AWS VPC Lattice** routes L7 HTTP/gRPC traffic natively across VPCs, EKS clusters, Lambda, and ECS using standard Kubernetes **Gateway API `HTTPRoute`** resources and IAM SigV4 auth.

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: payments-lattice-route
  namespace: payments
spec:
  parentRefs:
    - name: acme-service-network     # VPC Lattice Service Network Gateway
      sectionName: https
  rules:
    - matches:
        - path: { type: PathPrefix, value: /v2/charge }
      backendRefs:
        - name: checkout-api-v2
          port: 8080
          weight: 90
        - name: checkout-api-canary
          port: 8080
          weight: 10
```

---

## 5. Essential Day-2 Commands & Gotchas

```bash
# Inspect EKS Auto Mode managed NodeClaims, NodePools & StorageClasses
kubectl get nodepools,nodeclasses,nodeclaims -o wide
kubectl get storageclass,ingressclass

# Check Bottlerocket node rotation deadline (Auto Mode enforces <= 21-day max node lifetime)
kubectl get nodeclaims -o custom-columns=NAME:.metadata.name,INSTANCE:.metadata.labels.node\\.kubernetes\\.io/instance-type,CAPACITY:.metadata.labels.karpenter\\.sh/capacity-type,AGE:.metadata.creationTimestamp
```

### Production Gotchas

1. **Always set `PodDisruptionBudget` (`minAvailable` / `maxUnavailable`)**: EKS Auto Mode automatically rotates nodes for security patches and consolidation every ≤21 days. Single-replica or PDB-less deployments will suffer brief interruptions during automated drains.
2. **Don't mix self-managed EBS CSI or AWS LB Controller with EKS Auto Mode defaults**: EKS Auto Mode uses distinct provisioners (`ebs.csi.eks.amazonaws.com` and `eks.amazonaws.com/alb`). Migrate `StorageClass` and `IngressClass` names cleanly during cutover.
3. **Budget for the EKS Auto Mode management surcharge**: Auto Mode adds a per-instance-hour management fee on top of EC2 (still cheaper than idle overprovisioned nodes for most teams, but verify unit economics on massive 100+ static H100 training reservations where self-managed Karpenter can be cheaper).
