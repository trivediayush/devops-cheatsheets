# Supply Chain Verification Field Guide

**Commands for SBOMs, signatures, provenance, policy evaluation, and secret discovery.**

---

## **1. SBOM & Vulnerability Evidence**

```bash
syft <image> -o cyclonedx-json=sbom.cdx.json
grype sbom:sbom.cdx.json --only-fixed
osv-scanner scan image <image>
trivy image --scanners vuln,misconfig,secret --format json <image>
```

## **2. Signatures & Attestations**

```bash
cosign verify <image>@sha256:<digest> --certificate-identity <identity> --certificate-oidc-issuer <issuer>
cosign verify-attestation <image>@sha256:<digest> --type slsaprovenance
cosign tree <image>
rekor-cli search --sha <sha256-digest>
```

## **3. Policy & Secret Scanning**

```bash
conftest test --policy policy/ terraform-plan.json
opa eval --data policy/ --input input.json 'data.main.allow'
checkov -f plan.json --framework terraform_plan
terrascan scan -i terraform -d .
kics scan -p . -o results.json
gitleaks detect --source . --redact --report-format json
trufflehog git file://. --only-verified
```

**Release gate:** bind scan evidence to immutable digests, retain SBOM and provenance, and fail closed when required attestations are absent. Never copy discovered secrets into logs or tickets.