# WebAssembly Cloud-Native (`SpinKube`, `wasmCloud` & WASI 0.2) Cheatsheet

Container images still carry 50MB–1GB of OS userland and take 500ms–5s to cold-start on scale-to-zero bursts. In 2026–2027, **WebAssembly (Wasm) + WASI 0.2 Component Model** crossed into production Kubernetes via **SpinKube** (CNCF Sandbox) and **wasmCloud** (CNCF Incubating) — delivering **<2ms cold starts**, **1–5MB portable OCI artifacts**, **10× higher pod density**, and **capability-based sandboxing** for edge APIs, webhook handlers, AI tool plugins, and multi-tenant extensions.

---

## 1. Architecture: Containers vs. Cloud-Native Wasm on Kubernetes

```text
Standard OCI Container Pod (Linux)          SpinKube / Wasm Pod (WASI 0.2)
┌─────────────────────────────────┐         ┌──────────────────────────────────────┐
│ App Binary + glibc + OS libs    │         │ Pure .wasm Component (1–4 MB, OCI)   │
│ (80MB–800MB · 500ms–3s boot)    │         │ (<2ms cold start · Zero OS shell!)   │
├─────────────────────────────────┤         ├──────────────────────────────────────┤
│ containerd-shim-runc            │         │ containerd-shim-spin (Wasmtime)      │
└─────────────────────────────────┘         └──────────────────────────────────────┘
                                                      │
                                            Deny-by-default WASI capabilities:
                                            ONLY explicitly allowed outbound hosts,
                                            KV stores, or SQL databases are reachable!
```

| Dimension | Linux Container (`runc`) | Wasm Component (`SpinKube` / `wasmCloud`) |
| --- | --- | --- |
| **Cold Start Latency** | 400ms – 4,000ms | **0.5ms – 5ms** (instant KEDA scale-to-zero!) |
| **Artifact Size** | 40MB – 1GB+ | **500KB – 8MB** (multi-arch: 1 binary runs on x86_64 & ARM64!) |
| **Memory per Instance** | 30MB – 256MB | **2MB – 10MB** (pack 500+ workloads per node) |
| **Security Boundary** | Syscall filtering (seccomp/AppArmor) | **Capability-based linear memory sandbox** (zero shell, zero host FS) |
| **Best Production Fit** | Stateful DBs, GPU ML inference, legacy monoliths | Event-driven APIs, webhook processors, tenant plugins, AI gateway filters, edge compute |

---

## 2. Building & Shipping a WASI 0.2 Component with `Spin`

Write in **Rust, TypeScript/JS, Python, or Go (TinyGo)** and package straight into a standard OCI container registry (GHCR / ECR / Harbor):

```toml
# spin.toml — declarative app manifest with explicit capability allowlists
spin_manifest_version = 2

[application]
name = "invoice-webhook-router"
version = "1.2.0"

[[trigger.http]]
route = "/webhooks/..."
component = "router"

[component.router]
source = "target/wasm32-wasip2/release/router.wasm"
# Capability-based security: component CANNOT talk to ANY other domain!
allowed_outbound_hosts = ["https://api.stripe.com", "http://events.internal:8080"]
key_value_stores = ["default"]
[component.router.build]
command = "cargo build --target wasm32-wasip2 --release"
```

```bash
# Build & test locally with sub-millisecond reload
spin build && spin up

# Push .wasm component directly as an OCI artifact to GHCR / ECR
spin registry push ghcr.io/acme/invoice-webhook-router:1.2.0

# Generate Kubernetes SpinApp CRD manifest automatically
spin kube scaffold --from ghcr.io/acme/invoice-webhook-router:1.2.0 > k8s/spinapp.yaml
```

---

## 3. Deploying `SpinKube` Workloads on Kubernetes (With Scale-to-Zero)

`SpinKube` combines **`containerd-shim-spin`** (`RuntimeClass: wasmtime-spin-v2`), **`SpinAppExecutor`**, and **KEDA** so hundreds of Wasm microservices sit at `0` replicas until an HTTP request arrives — waking in milliseconds without user-visible cold starts.

```yaml
apiVersion: core.spinoperator.dev/v1alpha1
kind: SpinApp
metadata:
  name: invoice-webhook-router
  namespace: billing
spec:
  image: "ghcr.io/acme/invoice-webhook-router:1.2.0"
  executor: containerd-shim-spin
  enableAutoscaling: true          # Hands off to KEDA ScaledObject automatically
  replicas: 2
  variables:
    - name: stripe_webhook_secret
      valueFrom:
        secretKeyRef:
          name: stripe-secrets
          key: webhook-secret
  resources:
    requests:
      cpu: "25m"
      memory: "16Mi"
    limits:
      cpu: "200m"
      memory: "64Mi"
```

---

## 4. `wasmCloud`: Distributed Actor Mesh & Pluggable Capability Providers

While **SpinKube** shines for HTTP/event workloads inside Kubernetes, **wasmCloud** uses **NATS** as a flat lattice mesh so Wasm components run seamlessly across **cloud K8s + edge devices + bare metal** while hot-swapping infrastructure providers (Redis ↔ DynamoDB, Kafka ↔ NATS) with zero app code changes.

```yaml
# wadm.yaml (wasmCloud Application Deployment Manager declarative spec)
apiVersion: core.oam.dev/v1beta1
kind: Application
metadata:
  name: edge-telemetry-ingestor
  annotations:
    version: v0.3.0
spec:
  components:
    - name: ingestor
      type: component
      properties:
        image: ghcr.io/acme/telemetry-ingestor:0.3.0
      traits:
        - type: spreadscaler
          properties:
            instances: 20
        - type: link
          properties:
            target: kv-store
            namespace: wasi
            package: keyvalue
            interfaces: [atomics, store]
    - name: kv-store
      type: capability
      properties:
        image: ghcr.io/wasmcloud/keyvalue-redis:0.28.0
```

```bash
# Inspect live wasmCloud lattice, hosts, and component links via wash CLI
wash app deploy wadm.yaml
wash app status edge-telemetry-ingestor
wash get inventory
```

---

## 5. Production Gotchas

1. **Don't force Wasm onto GPU or heavy C-extension workloads**: Python libraries relying on native CUDA/C++ extensions (`torch`, `numpy`, `scipy`) belong in Linux containers. Use Wasm where startup speed, density, multi-arch portability, and strict untrusted-plugin sandboxing matter.
2. **Verify node runtime shim installation (`kwasm` / `runtime-class-manager`)**: Standard EKS/GKE worker nodes don't ship `containerd-shim-spin` out of the box — install the SpinKube `runtime-class-manager` DaemonSet (or bake the Talos `wasm` extension) and verify `kubectl get runtimeclasses`.
3. **Embrace WIT (WebAssembly Interface Types) contracts**: Define shared cross-language interfaces in `.wit` files (`wkg` registry) so a Rust gateway can invoke a TypeScript or Go policy plugin directly in-process with zero JSON serialization overhead.
