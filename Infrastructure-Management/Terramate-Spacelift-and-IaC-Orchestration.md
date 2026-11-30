# Terramate, Spacelift & Modern IaC Orchestration (OpenTofu 1.9+) Cheatsheet

Running raw `terraform apply` from a laptop or one monolithic state file breaks down once an organization passes 20 cloud accounts and 100+ microservices. In 2026–2027, production Platform & Cloud teams combine **OpenTofu 1.9+ (`ephemeral` blocks, client-side state encryption, `for_each` providers)** with **IaC Orchestrators** (**Terramate**, **Spacelift**, **Atlantis / Digger**) to get **DAG-ordered change detection, continuous drift reconciliation, and OPA policy-as-code gates**.

---

## 1. Modern Multi-Stack IaC Architecture (2026–2027)

```text
Git PR (modifies `stacks/prod/us-east/eks-cluster/main.tf`)
      │
      ▼
IaC Orchestrator (Terramate CLI / Spacelift / Digger in GitHub Actions)
  ├─ Git Change Detection: detects ONLY impacted stacks (skips 140 untouched stacks!)
  ├─ Stack DAG Ordering: runs `vpc` -> `eks` -> `rds` in strict dependency order
  ├─ OPA / Rego Policy Gate: blocks public S3, missing FinOps tags, or >20% cost spike
  └─ Posts Plan Summary + Cost Diff (Infracost) on PR -> Auto-applies on merge
      │
      ▼
Scheduled Drift Detection (Every 4 hours)
  └─ Detects click-ops console edits -> Opens Slack alert / auto-remediation PR
```

| Tool | Model | Best Strength in 2026–2027 |
| --- | --- | --- |
| **Terramate (OSS + Cloud)** | CLI + Code Gen + Git-native Stacks | Zero vendor lock-in; generates native `.tf` files, lightning-fast `--changed` orchestration in existing CI |
| **Spacelift / env0** | Managed TACOS Platform | Enterprise RBAC, OPA policies, private workers, stack dependencies, built-in drift reconciliation |
| **Digger** | Open-Source CI-Native Orchestrator | Runs OpenTofu/Terraform inside your existing GitHub Actions/GitLab runners (no third-party AWS keys!) |
| **Terragrunt** | HCL DRY Wrapper | Battle-tested `run-all` & remote state DRY generation for legacy & modern repos |

---

## 2. OpenTofu 1.9+ / Terraform 1.10+ Game-Changing Primitives

### A. Client-Side State Encryption (OpenTofu Native — Zero Plaintext Secrets in S3!)

```hcl
# state_encryption.tf — encrypts state & plan files client-side with AWS KMS + PBKDF2 fallback
terraform {
  encryption {
    key_provider "aws_kms" "state_key" {
      kms_key_id = "alias/opentofu-prod-state"
      region     = "us-east-1"
    }
    method "aes_gcm" "prod_cipher" {
      keys = key_provider.aws_kms.state_key
    }
    state {
      method   = method.aes_gcm.prod_cipher
      enforced = true
    }
    plan {
      method   = method.aes_gcm.prod_cipher
      enforced = true
    }
  }
}
```

### B. Ephemeral Resources & Write-Only Attributes (Never Written to State File!)

```hcl
# Secrets fetched at apply-time are NEVER persisted into terraform.tfstate!
ephemeral "aws_secretsmanager_secret_version" "db_admin" {
  secret_id = "prod/payments/rds-master-password"
}

resource "aws_db_instance" "payments" {
  identifier                  = "payments-prod"
  engine                      = "postgres"
  instance_class              = "db.r7g.xlarge"
  username                    = "pgadmin"
  password_wo                 = ephemeral.aws_secretsmanager_secret_version.db_admin.secret_string
  password_wo_version         = 3        # Bump version integer to trigger rotation!
}
```

---

## 3. Terramate: Git-Aware Stack Orchestration & Code Generation

```hcl
# stacks/prod/us-east-1/eks/stack.tm.hcl
stack {
  name        = "prod-us-east-1-eks"
  description = "Production EKS Auto Mode cluster"
  id          = "7a8b9c10-prod-eks"
  tags        = ["prod", "eks", "us-east-1"]
  after       = ["/stacks/prod/us-east-1/vpc"]    # Explicit DAG ordering!
}
```

### Essential Terramate CLI Commands (Local & CI)

```bash
# 1. List ONLY stacks impacted by files changed in the current PR branch (including modules!)
terramate list --changed

# 2. Generate DRY backend.tf / provider.tf across all 150 stacks cleanly
terramate generate

# 3. Run OpenTofu plan ONLY on changed stacks in strict DAG order (`after`/`before`)
terramate run --changed -- tofu init -input=false
terramate run --changed -- tofu plan -out=tfplan -lock-timeout=5m

# 4. Run fleet-wide drift detection in parallel across all `prod` tagged stacks
terramate run --tags prod --parallel 6 --continue-on-error -- \
  tofu plan -detailed-exitcode -no-color
# Exit code 0 = clean, 1 = error, 2 = DRIFT DETECTED!
```

---

## 4. OPA / Rego Plan Policy Gate (Block Dangerous Changes Automatically)

```rego
# policies/plan_guardrails.rego (Spacelift / Conftest / CI OPA check on `tofu show -json tfplan`)
package terraform.plan

# 1. Hard deny deleting any stateful RDS database or S3 bucket without explicit break-glass tag
deny[msg] {
  r := input.resource_changes[_]
  r.type in {"aws_db_instance", "aws_rds_cluster", "aws_s3_bucket"}
  "delete" in r.change.actions
  msg := sprintf("BLOCKED: Stateful resource %s scheduled for destruction!", [r.address])
}

# 2. Enforce mandatory FinOps attribution tags on all taggable AWS resources
required_tags := {"team", "service", "env", "cost-center"}

deny[msg] {
  r := input.resource_changes[_]
  "create" in r.change.actions
  tags := object.get(r.change.after, "tags_all", {})
  missing := required_tags - {k | tags[k]}
  count(missing) > 0
  msg := sprintf("Resource %s missing required FinOps tags: %v", [r.address, missing])
}
```

```bash
# Run OPA plan guardrails in any CI pipeline using Conftest
tofu show -json tfplan > tfplan.json
conftest test tfplan.json --policy policies/
```

---

## 5. Production Gotchas

1. **Blast-radius stack sizing rule**: Never put VPC networking, EKS cluster control planes, and application IAM roles in the same state file. Split into **Foundations (VPC/DNS)** → **Platform (EKS/DB)** → **Workload (IAM/Queues)** stacks connected via `terramate` DAG or remote state data sources.
2. **Use S3 Native Locking (`use_lockfile = true`) in OpenTofu 1.10+ / Terraform 1.10+**: S3 conditional writes (`If-None-Match`) eliminate the legacy DynamoDB state lock table completely.
3. **Never auto-remediate drift blindly on stateful resources**: Alert and open a reviewable PR when drift is detected on databases, IAM, or security groups — blind auto-apply can overwrite an emergency SRE hotfix made during an active outage.
