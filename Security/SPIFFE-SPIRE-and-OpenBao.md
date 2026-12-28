# SPIFFE / SPIRE, OpenBao & Short-Lived Workload Federation Cheatsheet

Static API keys, long-lived database passwords, and `.env` secrets are the #1 root cause of cloud breaches — and HashiCorp's BSL license shift pushed many enterprises to adopt **OpenBao** (Linux Foundation's open-source Vault fork). In 2026–2027, modern Zero-Trust security teams combine **SPIFFE/SPIRE** (CNCF Graduated cryptographic workload identity) with **OpenBao** and **Cloud OIDC Federation** so pods authenticate everywhere using **auto-rotated 1-hour X.509 / JWT SVIDs** with **zero static credentials**.

---

## 1. Zero-Static-Secret Architecture (SPIRE + OpenBao + Cloud Federation)

```text
Kubernetes Pod (`ns: payments`, `sa: checkout-api`)
      │  Reads Unix Domain Socket via SPIRE CSI Driver (zero network creds!)
      ▼
SPIRE Agent (DaemonSet) ◄── Attests Pod UID, Namespace, ServiceAccount, Image Digest
      │
      ▼
SPIRE Server (Issues short-lived SVIDs every 30-60m: `spiffe://prod.acme.io/ns/payments/sa/checkout-api`)
      │
      ├──► Service-to-Service mTLS (Envoy / Istio / Cilium natively validates X.509 SVID!)
      ├──► OpenBao JWT Auth (Exchanges JWT-SVID -> dynamic 1h Postgres credentials!)
      └──► AWS STS / GCP WIF / Azure Federated Identity (Exchanges JWT-SVID -> short-lived IAM token!)
```

---

## 2. SPIFFE / SPIRE on Kubernetes (Declarative `ClusterSPIFFEID`)

Instead of manually running `spire-server entry create`, deploy the **SPIRE Controller Manager** and declare identities as GitOps CRDs:

```yaml
# Automatically attest & issue SVIDs to all pods matching namespace & ServiceAccount
apiVersion: spire.spiffe.io/v1alpha1
kind: ClusterSPIFFEID
metadata:
  name: prod-workloads-spiffe-id
spec:
  spiffeIDTemplate: "spiffe://{{ .TrustDomain }}/ns/{{ .PodMeta.Namespace }}/sa/{{ .PodSpec.ServiceAccountName }}"
  podSelector:
    matchLabels:
      spiffe.io/identity: enabled
  namespaceSelector:
    matchLabels:
      env: production
  ttl: 1h
  jwtTTL: 10m
  dnsNameTemplates:
    - "{{ .PodSpec.ServiceAccountName }}.{{ .PodMeta.Namespace }}.svc.cluster.local"
```

### Mounting the SPIFFE Workload API Socket via CSI Driver (Zero Secrets in Pod Spec!)

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout-api
  namespace: payments
spec:
  template:
    metadata:
      labels:
        spiffe.io/identity: enabled
    spec:
      serviceAccountName: checkout-api
      containers:
        - name: app
          image: ghcr.io/acme/checkout-api:v3.2.0
          env:
            - name: SPIFFE_ENDPOINT_SOCKET
              value: "unix:///spiffe-workload-api/spire-agent.sock"
          volumeMounts:
            - name: spiffe-workload-api
              mountPath: /spiffe-workload-api
              readOnly: true
      volumes:
        - name: spiffe-workload-api
          csi:
            driver: "csi.spiffe.io"
            readOnly: true
```

---

## 3. OpenBao (Linux Foundation Open-Source Vault Fork)

**OpenBao** maintains drop-in CLI/API compatibility with Vault OSS (`bao` CLI, KV v2, PKI, Dynamic DB secrets, Transit encryption, External Secrets Operator support) under the permissive **MPL-2.0** license — with active 2026–2027 additions like **declarative initialization**, **horizontal namespace scaling**, and **post-quantum crypto readiness**.

### Authenticating SPIRE Workloads to OpenBao via JWT-SVID (Zero Static Tokens!)

```bash
# 1. Enable JWT auth in OpenBao pointing to your SPIRE OIDC Discovery endpoint
bao auth enable jwt
bao write auth/jwt/config \
  oidc_discovery_url="https://spire-oidc.prod.acme.io" \
  default_role="payments-db-reader"

# 2. Bind a specific SPIFFE ID directly to an OpenBao least-privilege policy
bao write auth/jwt/role/payments-db-reader \
  role_type="jwt" \
  user_claim="sub" \
  bound_audiences="https://openbao.prod.acme.io" \
  bound_subject="spiffe://prod.acme.io/ns/payments/sa/checkout-api" \
  token_policies="payments-postgres-dynamic" \
  token_ttl="15m" \
  token_max_ttl="1h"

# 3. Configure Dynamic PostgreSQL Credentials (unique short-lived DB user per pod!)
bao secrets enable database
bao write database/roles/payments-rw \
  db_name=payments-pg \
  creation_statements="CREATE ROLE \"{{name}}\" WITH LOGIN PASSWORD '{{password}}' VALID UNTIL '{{expiration}}'; GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO \"{{name}}\";" \
  default_ttl="1h" \
  max_ttl="4h"
```

### Kubernetes `ExternalSecrets` Pulling from OpenBao Using Native K8s / JWT Auth

```yaml
apiVersion: external-secrets.io/v1beta1
kind: ClusterSecretStore
metadata:
  name: openbao-prod
spec:
  provider:
    vault:
      server: "https://openbao.security.svc:8200"
      path: "secret"
      version: "v2"
      auth:
        jwt:
          path: "jwt"
          role: "payments-db-reader"
          kubernetesServiceAccountToken:
            serviceAccountRef:
              name: checkout-api
              namespace: payments
            audiences: ["https://openbao.prod.acme.io"]
            expirationSeconds: 600
```

---

## 4. Essential Day-2 Forensics & Verification Commands

```bash
# Inspect live X.509 & JWT SVIDs issued to a pod directly via spiffe-helper / spire-agent
kubectl exec -n spire spire-server-0 -- \
  /opt/spire/bin/spire-server entry show -spiffeID spiffe://prod.acme.io/ns/payments/sa/checkout-api

# Verify SPIRE Agent node attestation health across cluster
kubectl exec -n spire spire-server-0 -- /opt/spire/bin/spire-server agent list

# Check OpenBao Raft HA cluster peers, leader status & seal state
bao status
bao operator raft list-peers

# Audit active dynamic database leases & immediately revoke compromised role if needed
bao list sys/leases/lookup/database/creds/payments-rw
bao lease revoke -prefix database/creds/payments-rw
```

---

## 5. Production Gotchas

1. **Always use Auto-Unseal (AWS KMS / GCP KMS / Azure Key Vault / Transit) on OpenBao**: Manual Shamir key unsealing turns a 3 AM Kubernetes node eviction into a full production outage. Configure KMS auto-unseal + automated Raft snapshots to S3/GCS.
2. **Short JWT-SVID TTLs (`5m–15m`) + strict `bound_audiences`**: Never accept broad wildcard audiences (`aud`) in OpenBao or AWS STS — bind every trust policy to a specific audience URI to prevent cross-service JWT replay attacks.
3. **Never expose `spire-agent.sock` to hostPath-privileged pods**: Use the official **`spiffe-csi-driver`** (`readOnly: true`) instead of mounting `/run/spire/sockets` via `hostPath`, so Pod Security Standards (`restricted`) remain enforced cluster-wide.
4. **Plan Trust Domain Federation early**: Pick immutable, environment-scoped trust domains (`prod.acme.io`, `staging.acme.io`) before issuing SVIDs — changing a SPIFFE trust domain later requires rotating every downstream RBAC & mTLS trust bundle.


## **6. Hidden, Rare & SPIRE / OpenBao CLI Commands**

```bash
# list every attested node agent & attestation expiration
spire-server agent list
# inspect exact selector rules granting a workload identity
spire-server entry show -spiffeID spiffe://prod.internal/ns/api/sa/web
# fetch live short-lived X.509 SVID & trust bundle from workload API
spire-agent api fetch x509 -socketPath /run/spire/sockets/agent.sock
# fetch short-lived JWT-SVID to verify OIDC federation claims
spire-agent api fetch jwt -audience api.internal
# OpenBao drop-in CLI health & Raft quorum verification
bao status && bao operator raft list-peers
# inspect secret versions, deletion flags & custom metadata
bao kv metadata get secret/app
```
