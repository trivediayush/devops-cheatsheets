# `kro` (Kube Resource Orchestrator) & Kratix Platform APIs Cheatsheet

Platform teams used to face an ugly dilemma: hand application developers raw 400-line Helm charts (high cognitive load) OR write custom Go Kubernetes Operators / complex Crossplane compositions (high maintenance overhead). In 2026–2027, **`kro` (Kube Resource Orchestrator — AWS/GCP/Azure open-source collaboration)** and **`Kratix` (Syntasso)** let platform engineers compose clean, typed Internal Developer Platform APIs in **pure declarative YAML + CEL expressions** with zero Go boilerplate.

---

## 1. Where `kro` & `Kratix` Fit in the 2026 Platform Stack

```text
App Developer commits 12-line Custom Resource (`WebService` / `PostgresPromise`)
      │
      ├──► kro (In-Cluster Dynamic DAG Orchestrator)
      │      ├─ Reads ResourceGraphDefinition (RGD)
      │      ├─ Auto-generates CRD + OpenAPI schema + dependency DAG from CEL references
      │      └─ Reconciles Deployment + Service + HTTPRoute + Crossplane/ACK/KCC RDS in order!
      │
      └──► Kratix (Multi-Cluster GitOps Platform-as-a-Product)
             ├─ Runs containerized Promise Pipeline (validate -> enrich -> render manifests)
             ├─ Writes outputs to State Store (Git / S3 bucket) per target cluster label
             └─ ArgoCD / Flux on Fleet Clusters pulls & reconciles resources asynchronously
```

| Tool | Best Use Case | Language / Authoring | Multi-Cluster GitOps Native? |
| --- | --- | --- | --- |
| **Helm / Kustomize** | Packaging app manifests for single-shot deploys | Go templates / YAML patches | No (requires ArgoCD wrapper) |
| **Crossplane** | Provisioning & continuously reconciling cloud APIs (AWS/GCP/Azure) | YAML + Composition Functions (Go/Python) | Single control plane cluster |
| **`kro` (RGD)** | Composing **K8s + Cloud CRDs** into a single typed golden-path API with dependency ordering | **Pure YAML + SimpleSchema + CEL** | Pairs cleanly with ACK / KCC / Crossplane |
| **`Kratix` (Promises)** | Building self-service **Platform-as-a-Product** across 10–500+ edge/prod clusters | Any container image (Bash, Go, Python, Cue, Helm) | **Yes** (State Store + Flux/ArgoCD fleet scheduling) |

---

## 2. `kro`: Building a Golden-Path API with `ResourceGraphDefinition`

Notice how `kro` automatically infers the **DAG execution order** from `${...}` CEL references — it waits for `rdsInstance` to expose its endpoint before creating the `Deployment` referencing it!

```yaml
apiVersion: kro.run/v1alpha1
kind: ResourceGraphDefinition
metadata:
  name: production-service.platform.acme.io
spec:
  # 1. SimpleSchema automatically generates a validated Kubernetes CRD!
  schema:
    apiVersion: v1alpha1
    kind: ProductionService
    spec:
      name: string | required=true
      image: string | required=true
      replicas: integer | default=2 minimum=2 maximum=20
      port: integer | default=8080
      exposePublic: boolean | default=false
      databaseSize: string | default="small" enum="small,medium,large"
    status:
      # Project live child status fields cleanly back up to the developer's CR!
      availableReplicas: ${deployment.status.availableReplicas}
      endpoint: ${service.metadata.name}

  # 2. Resources orchestrated as a dependency graph
  resources:
    - id: deployment
      template:
        apiVersion: apps/v1
        kind: Deployment
        metadata:
          name: ${schema.spec.name}
        spec:
          replicas: ${schema.spec.replicas}
          selector:
            matchLabels:
              app: ${schema.spec.name}
          template:
            metadata:
              labels:
                app: ${schema.spec.name}
            spec:
              containers:
                - name: app
                  image: ${schema.spec.image}
                  ports:
                    - containerPort: ${schema.spec.port}
                  securityContext:
                    runAsNonRoot: true
                    allowPrivilegeEscalation: false

    - id: service
      template:
        apiVersion: v1
        kind: Service
        metadata:
          name: ${schema.spec.name}
        spec:
          selector:
            app: ${schema.spec.name}
          ports:
            - port: 80
              targetPort: ${schema.spec.port}

    # Conditional resource: ONLY created when exposePublic == true!
    - id: httproute
      includeWhen:
        - ${schema.spec.exposePublic == true}
      readyWhen:
        - ${httproute.status.parents.exists(p, p.conditions.exists(c, c.type == 'Accepted' && c.status == 'True'))}
      template:
        apiVersion: gateway.networking.k8s.io/v1
        kind: HTTPRoute
        metadata:
          name: ${schema.spec.name}-route
        spec:
          parentRefs: [{ name: public-gateway, namespace: gateway-system }]
          rules:
            - backendRefs:
                - name: ${service.metadata.name}
                  port: 80
```

### What the Application Developer Writes (10 Lines Total!)

```yaml
apiVersion: kro.run/v1alpha1
kind: ProductionService
metadata:
  name: billing-api
  namespace: billing
spec:
  name: billing-api
  image: ghcr.io/acme/billing-api:v2.4.1
  replicas: 3
  exposePublic: true
```

---

## 3. `Kratix`: Multi-Cluster Platform Promises

A **Kratix Promise** defines a contract (`CRD` + `dependencies` + `configure workflow pipeline`) that schedules workloads across fleet clusters via GitOps `StateStores` and `Destinations`.

```yaml
apiVersion: platform.kratix.io/v1alpha1
kind: Promise
metadata:
  name: redis-enterprise
spec:
  destinationSelectors:
    - matchLabels:
        environment: prod
        region: us-east
  api:
    apiVersion: apiextensions.k8s.io/v1
    kind: CustomResourceDefinition
    metadata:
      name: redises.platform.acme.io
    spec:
      group: platform.acme.io
      names:
        plural: redises
        singular: redis
        kind: Redis
      scope: Namespaced
      versions:
        - name: v1alpha1
          served: true
          storage: true
          schema:
            openAPIV3Schema:
              type: object
              properties:
                spec:
                  type: object
                  properties:
                    tier: { type: string, enum: ["ha", "dev"] }
                    memoryGb: { type: integer, minimum: 1, maximum: 64 }
  workflows:
    resource:
      configure:
        - apiVersion: platform.kratix.io/v1alpha1
          kind: Pipeline
          metadata:
            name: render-redis-manifests
          spec:
            containers:
              - name: configure
                image: registry.internal/platform/redis-promise-pipeline:v1.4.0
```

---

## 4. Essential Day-2 Commands

```bash
# Install kro via Helm OCI registry
helm install kro oci://registry.k8s.io/kro/charts/kro \
  --namespace kro --create-namespace

# Inspect RGD topological DAG order & status conditions
kubectl get rgd
kubectl describe rgd production-service.platform.acme.io

# Inspect Kratix Promises, Destinations, and WorkPlacements across fleet
kubectl get promises,destinations,workplacements -A
kubectl logs -n kratix-platform-system -l kratix.io/promise-name=redis-enterprise
```

---

## 5. Production Gotchas

1. **Always write `readyWhen` CEL guards for stateful dependencies in `kro`**: Without `readyWhen`, `kro` assumes a resource is ready as soon as the API server accepts creation, which causes downstream pods to crash-loop before databases or TLS secrets finish provisioning.
2. **Don't build leaky abstractions**: Expose only the 5–8 parameters developers genuinely vary (`replicas`, `image`, `tier`, `exposePublic`), and bake security defaults (`runAsNonRoot`, `NetworkPolicy`, `PodDisruptionBudget`, `OTel` env vars) invisibly inside the RGD/Promise.
3. **Version your Platform APIs cleanly**: When breaking an RGD schema, add `v1alpha2` / `v1beta1` rather than mutating existing required fields in place so ArgoCD syncs don't break 50 service repos simultaneously.
