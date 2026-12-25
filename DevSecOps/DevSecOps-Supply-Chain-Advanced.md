# DevSecOps Supply Chain — Advanced Cheatsheet

**Artifact attestations, SBOM inspection, policy evaluation, and provenance checks beyond routine scanning.**

---

## **1. SBOM & Vulnerability Evidence**

```bash
syft <image> -o cyclonedx-json=sbom.cdx.json
grype sbom:sbom.cdx.json --only-fixed
osv-scanner scan image <image>
trivy image --scanners vuln,misconfig,secret --format json <image>
```

---

## **2. Signature & Attestation Verification**

```bash
cosign verify <image>@sha256:<digest> --certificate-identity <identity> \
  --certificate-oidc-issuer <issuer>
cosign verify-attestation <image>@sha256:<digest> --type slsaprovenance
cosign tree <image>
rekor-cli search --sha <sha256-digest>
```

---

## **3. Policy & IaC Checks**

```bash
conftest test --policy policy/ terraform-plan.json
opa eval --data policy/ --input input.json 'data.main.allow'
checkov -f plan.json --framework terraform_plan
terrascan scan -i terraform -d .
kics scan -p . -o results.json
```

---

## **4. Secret & Container Forensics**

```bash
gitleaks detect --source . --redact --report-format json
trufflehog git file://. --only-verified
dive <image>                         # inspect image layers for leaked files
crane manifest <image> | jq .
```

**Release gate:** bind scan results to the immutable digest, retain the SBOM and provenance with the release, and fail closed when required attestations are missing. Do not paste discovered secrets into tickets or logs.