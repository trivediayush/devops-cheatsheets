# Software Supply Chain 2026: OpenVEX, GUAC, Zero-CVE Images & AI-BOMs Cheatsheet

Traditional vulnerability scanners dump **800 CVEs per container image** onto developers — 90% of which are unreachable dead code or already mitigated — causing complete alert fatigue. In 2026–2027, mature DevSecOps & Platform teams eliminate CVE noise and secure AI artifacts using **Chainguard / Wolfi zero-CVE base images**, **OpenVEX** (machine-readable exploitability filtering), **GUAC** (Graph for Understanding Artifact Composition), and **CycloneDX 1.6 ML-BOM / AI-BOMs** for model provenance.

---

## 1. End-to-End 2026–2027 Supply Chain Security Pipeline

```text
Build & AI Training CI (GitHub Actions / Dagger / Nix)
  ├─ Base Image: Wolfi / Chainguard / Distroless (near-zero OS CVEs!)
  ├─ Generate SBOM (Syft CycloneDX 1.6) + AI/ML-BOM (model weights SHA-256 + dataset lineage)
  ├─ Sign & Attest Keylessly via Sigstore Cosign v2 (OIDC -> Rekor Transparency Log)
  └─ Attach OpenVEX Statement (marks unreachable CVEs as `not_affected`)
        │
        ▼
GUAC (OpenSSF Supply Chain Graph) + OCI Registry (Harbor / GHCR / ECR)
  └─ Answers in <1s: "Which prod pods depend on vulnerable library X OR tainted HuggingFace model Y?"
        │
        ▼
Kubernetes Admission (Kyverno `verifyImages` + Policy Controller)
  └─ Blocks unsigned images, missing SLSA provenance, or Critical AFFECTED CVEs (ignoring VEX-exempt!)
```

---

## 2. OpenVEX: Eliminating 90% of False-Positive CVE Noise

**VEX (Vulnerability Exploitability eXchange)** lets security & platform teams publish signed, machine-readable statements proving a CVE is **not exploitable** in your image — consumed natively by **Trivy (`--vex`)** and **Grype (`--vex`)**.

### Creating & Attaching an OpenVEX Document (`vexctl`)

```bash
# 1. Create a signed OpenVEX statement marking an unreachable stdlib CVE as `not_affected`
vexctl create \
  --product="pkg:oci/payments-api@sha256:8f9c2a..." \
  --vuln="CVE-2025-22869" \
  --status="not_affected" \
  --justification="vulnerable_code_not_in_execute_path" \
  --impact-statement="SSH server package is not imported or invoked by payments-api." \
  > payments-api.openvex.json

# 2. Attest & push the OpenVEX document straight into the OCI registry alongside the image!
cosign attest \
  --predicate payments-api.openvex.json \
  --type https://openvex.dev/ns/v0.2.0 \
  ghcr.io/acme/payments-api@sha256:8f9c2a...

# 3. Scan with Trivy using VEX filtering (suppressed CVEs disappear from blocking gates!)
trivy image --vex oci --severity HIGH,CRITICAL --exit-code 1 \
  ghcr.io/acme/payments-api@sha256:8f9c2a...
```

### Valid OpenVEX Statuses & Justifications

| OpenVEX Status | Meaning | Common Justifications |
| --- | --- | --- |
| `not_affected` | Vulnerable code absent, unreachable, or mitigated | `component_not_present`, `vulnerable_code_not_present`, `vulnerable_code_not_in_execute_path`, `inline_mitigations_already_exist` |
| `affected` | Confirmed exploitable — **must block / patch** | Include concrete `action_statement` |
| `fixed` | Patched in this artifact digest | Automated by Wolfi / Chainguard advisory feeds |
| `under_investigation` | Triage in progress (time-boxed SLA) | Must expire after 7–14 days |

---

## 3. GUAC (Graph for Understanding Artifact Composition)

Instead of re-scanning 500 repos when a zero-day like `xz-utils` or `Log4Shell` hits, **GUAC** (OpenSSF) continuously ingests all your SBOMs, SLSA attestations, OpenVEX files, and OSV advisories into a queryable dependency graph.

```bash
# Ingest SBOMs & attestations from OCI registry into GUAC
guaccollect image --gql-addr http://guac.security.svc:8080/query \
  ghcr.io/acme/payments-api@sha256:8f9c2a...

# Instant zero-day blast-radius query across ALL production artifacts!
guacone query vuln --purl pkg:golang/golang.org/x/crypto@v0.31.0

# Query which artifacts lack SLSA provenance or have unverified base layers
guacone query path --subject-purl pkg:oci/payments-api
```

---

## 4. CycloneDX 1.6 AI / ML-BOMs & Model Weights Security

In 2026–2027, **AI supply-chain attacks** (malicious `.pickle` / `.pt` PyTorch deserialization payloads, poisoned LoRA adapters, unverified HuggingFace repos) are a top enterprise risk. Enforce **Safetensors-only** + **OCI ModelCar digests** + **CycloneDX 1.6 `machine-learning-model` BOMs**!

```json
// ai-bom.cdx.json (CycloneDX 1.6 ML-BOM excerpt)
{
  "bomFormat": "CycloneDX",
  "specVersion": "1.6",
  "components": [
    {
      "type": "machine-learning-model",
      "name": "llama-3.3-70b-instruct-fp8-acme-support",
      "version": "2026.04.1",
      "hashes": [
        { "alg": "SHA-256", "content": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" }
      ],
      "modelCard": {
        "modelParameters": {
          "architectureFamily": "Transformer",
          "task": "text-generation",
          "datasets": [
            { "type": "dataset", "ref": "s3://acme-curated-datasets/support-sft-v4@sha256:41bc..." }
          ]
        },
        "quantitativeAnalysis": {
          "performanceMetrics": [
            { "type": "promptfoo-groundedness", "value": "0.94" },
            { "type": "redteam-injection-pass-rate", "value": "0.992" }
          ]
        }
      }
    }
  ]
}
```

### Scanning Model Files & Blocking Unsafe Pickle Serialization

```bash
# Scan HuggingFace / local model weights for pickle code-execution backdoors (ModelScan)
modelscan -p /models/candidate-lora/

# Enforce Safetensors format + Cosign signature on OCI ModelCar artifacts before cluster deploy
cosign verify \
  --certificate-identity-regexp="https://github.com/acme/ml-pipelines/.*" \
  --certificate-oidc-issuer="https://token.actions.githubusercontent.com" \
  ghcr.io/acme/models/llama-support-lora@sha256:7d1e...
```

---

## 5. Kyverno Admission Gate: Require Signed Images + SLSA Provenance

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: enforce-signed-slsa-images
spec:
  validationFailureAction: Enforce
  rules:
    - name: verify-sigstore-and-slsa
      match:
        any:
          - resources:
              kinds: ["Pod"]
              namespaces: ["prod-*", "ai-inference"]
      verifyImages:
        - imageReferences: ["ghcr.io/acme/*"]
          mutateDigest: true          # Pins mutable :tag to immutable @sha256 automatically!
          attestors:
            - entries:
                - keyless:
                    subject: "https://github.com/acme/*"
                    issuer: "https://token.actions.githubusercontent.com"
          attestations:
            - type: https://slsa.dev/provenance/v1
              conditions:
                - all:
                    - key: "{{ builder.id }}"
                      operator: Equals
                      value: "https://github.com/actions/runner/github-hosted"
```

---

## 6. Production Gotchas

1. **Migrate base images to Wolfi / Chainguard / Distroless before investing heavily in VEX**: Replacing `node:22-bullseye` (250 CVEs) with `cgr.dev/chainguard/node:latest` (0 CVEs) eliminates 95% of your CVE triage work overnight.
2. **Never trust mutable model tags (`:latest`, HuggingFace `main` branch)**: Always pin models by **Git commit SHA** or **OCI `@sha256:` digest** inside your vLLM/SGLang manifests and verify via Cosign.
3. **Expire OpenVEX exemptions**: Never treat a `not_affected` statement as permanent across major version bumps — tie VEX documents strictly to immutable `@sha256` image digests.
