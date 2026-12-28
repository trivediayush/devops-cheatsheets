# Packer Cheatsheet

**Packer** (HashiCorp) builds identical, immutable machine images — AWS AMIs, GCP images, Azure VM images, Docker images, and QEMU/VMware templates — from a single declarative **HCL2** config. Baking OS patches, agents, and runtimes into golden images cuts auto-scaling boot time from minutes to seconds and eliminates configuration drift.

---

## **1. Install & Core CLI Workflow**

```bash
# Validate, initialize plugins, format & build (always init before validate)
packer init .                                 # download required_plugins
packer fmt -check -recursive .                # CI formatting gate
packer validate -var-file="prod.pkrvars.hcl" .
packer build -var-file="prod.pkrvars.hcl" .

# Debug & targeted builds
packer build -only="amazon-ebs.ubuntu_app" .  # build one source only
packer build -except="docker.local" .         # skip specific source
packer build -on-error=ask .                  # pause on failure (keep VM!)
packer build -debug .                         # step through & save temp key
PACKER_LOG=1 packer build .                   # verbose trace logs
PACKER_LOG=1 PACKER_LOG_PATH=packer.log packer build .

# Read variables from env or inline overrides
packer build -var "app_version=2.4.1" -var "region=us-west-2" .
```

| Command | Purpose |
| --- | --- |
| `packer init .` | Installs HCL2 plugin binaries declared in `required_plugins` |
| `packer fmt` | Auto-formats `.pkr.hcl` / `.pkrvars.hcl` files |
| `packer validate` | Static syntax, variable & plugin check (no cloud bill) |
| `packer inspect .` | Lists declared variables, sources, builds & post-processors |
| `packer console` | Interactive HCL2 expression evaluator for debugging locals |

---

## **2. Production Golden AWS AMI Template (HCL2)**

Uses **encrypted root volume**, **IMDSv2 enforced**, **SSM Session Manager** (no public SSH required!), **Ansible/shell provisioning**, and a **JSON manifest** post-processor so Terraform can consume the new AMI ID automatically.

```hcl
# golden-ami.pkr.hcl
packer {
  required_version = ">= 1.10.0"
  required_plugins {
    amazon = {
      source  = "github.com/hashicorp/amazon"
      version = "~> 1.3"
    }
    ansible = {
      source  = "github.com/hashicorp/ansible"
      version = "~> 1.1"
    }
  }
}

variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "app_version" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "subnet_id" {
  type = string
}

locals {
  timestamp = formatdate("YYYYMMDD-hhmm", timestamp())
  ami_name  = "platform-ubuntu24-${var.app_version}-${local.timestamp}"
}

source "amazon-ebs" "ubuntu_golden" {
  region                      = var.aws_region
  instance_type               = "t3.medium"
  ami_name                    = local.ami_name
  ami_description             = "Hardened Ubuntu 24.04 golden image"
  vpc_id                      = var.vpc_id
  subnet_id                   = var.subnet_id
  associate_public_ip_address = false

  # Connect securely via SSM instead of opening port 22 to 0.0.0.0/0
  communicator         = "ssm"
  iam_instance_profile = "packer-ssm-profile"
  ssh_username         = "ubuntu"

  # Enforce IMDSv2 on baked AMI by default
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  # Always pick the latest official Canonical Ubuntu 24.04 AMI
  source_ami_filter {
    filters = {
      name                = "ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"
      root-device-type    = "ebs"
      virtualization-type = "hvm"
    }
    most_recent = true
    owners      = ["099720109477"]            # Canonical official AWS account
  }

  # Encrypted GP3 root volume
  launch_block_device_mappings {
    device_name           = "/dev/sda1"
    volume_size           = 20
    volume_type           = "gp3"
    encrypted             = true
    delete_on_termination = true
  }

  # Copy baked AMI across DR regions & share with prod account
  ami_regions = ["us-west-2"]
  ami_users   = ["222233334444"]

  tags = {
    Name        = local.ami_name
    BaseOS      = "ubuntu-24.04"
    AppVersion  = var.app_version
    BuiltBy     = "packer"
    Hardened    = "cis-level-1"
  }
}

build {
  name    = "golden-ubuntu"
  sources = ["source.amazon-ebs.ubuntu_golden"]

  # Wait for cloud-init before running apt/ansible (prevents lock races!)
  provisioner "shell" {
    inline = [
      "cloud-init status --wait",
      "sudo apt-get update -y",
      "sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y",
    ]
  }

  # Copy immutable config files / agents
  provisioner "file" {
    source      = "./configs/sshd_hardening.conf"
    destination = "/tmp/sshd_hardening.conf"
  }

  # Run hardening & cleanup so cloned instances stay clean
  provisioner "shell" {
    scripts = ["./scripts/install_agents.sh", "./scripts/cleanup.sh"]
    environment_vars = [
      "APP_VERSION=${var.app_version}",
    ]
  }

  # Optional: reuse existing Ansible playbooks cleanly
  # provisioner "ansible" {
  #   playbook_file = "./ansible/hardening.yml"
  # }

  # Write manifest.json with artifact_id (ami-xxxx) for Terraform / CI
  post-processor "manifest" {
    output     = "manifest.json"
    strip_path = true
  }
}
```

---

## **3. Essential Golden Image Cleanup Script (`cleanup.sh`)**

Never ship an AMI with baked SSH host keys, stale `machine-id`, apt caches, or leftover history — every booted clone would share identical identities!

```bash
#!/usr/bin/env bash
set -euo pipefail

# Clean cloud-init state so user-data runs fresh on every new instance
sudo cloud-init clean --logs --seed

# Remove baked SSH host keys & unique machine-id (regenerated on first boot)
sudo rm -f /etc/ssh/ssh_host_*
sudo truncate -s 0 /etc/machine-id
sudo rm -f /var/lib/dbus/machine-id

# Clear apt caches, temp files & logs to shrink image size
sudo apt-get autoremove -y && sudo apt-get clean
sudo rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/*
sudo journalctl --vacuum-size=10M || true

# Wipe shell history
rm -f ~/.bash_history && sudo rm -f /root/.bash_history
```

---

## **4. Multi-Cloud Builders Quick Reference**

| Cloud / Target | Source Type | Key Attributes |
| --- | --- | --- |
| AWS EC2 AMI | `amazon-ebs` | `source_ami_filter`, `ami_regions`, `ami_users`, `communicator = "ssm"`, `encrypt_boot` |
| GCP Compute | `googlecompute` | `project_id`, `source_image_family`, `zone`, `image_family`, `use_os_login` |
| Azure VM | `azure-arm` | `managed_image_name`, `managed_image_resource_group_name`, `image_publisher/offer/sku` |
| Docker Image | `docker` | `image`, `commit = true`, `changes = ["ENTRYPOINT ..."]` |
| QEMU / KVM | `qemu` | `iso_url`, `iso_checksum`, `disk_size`, `http_directory` (autoinstall/kickstart) |

---

## **5. Immutable CI/CD Pipeline Pattern (GitHub Actions → Terraform)**

```yaml
# .github/workflows/bake-ami.yml (excerpt)
- name: Init, validate & bake golden AMI
  run: |
    packer init ./packer
    packer fmt -check -recursive ./packer
    packer validate -var "app_version=${GITHUB_SHA::7}" ./packer
    packer build -color=false -var "app_version=${GITHUB_SHA::7}" ./packer

- name: Extract new AMI ID from manifest.json
  run: |
    AMI_ID=$(jq -r '.builds[-1].artifact_id | split(":")[1]' manifest.json)
    echo "Baked AMI: $AMI_ID"
    aws ssm put-parameter --name /platform/golden-ami/latest \
      --value "$AMI_ID" --type String --overwrite
```

> [!TIP]
> Publish the latest baked AMI ID to **SSM Parameter Store** (e.g., `/platform/golden-ami/latest`). Terraform reads it cleanly with `data "aws_ssm_parameter"` — zero manual PRs for every security patch!

---

## **6. Common Packer Errors & Fast Fixes**

| Error / Hang | Cause | Fix |
| --- | --- | --- |
| `Could not get lock /var/lib/dpkg/lock` | Provisioner ran before `cloud-init` finished | Add `cloud-init status --wait` as first shell line |
| `Timeout waiting for SSH` | Security group / subnet lacks egress or SSH | Use `communicator = "ssm"` or check SG + NAT/IGW |
| `AMI name already exists` | Static `ami_name` on rebuild | Append `timestamp()` or git SHA, or avoid static names |
| Orphaned EC2 builder VMs | Build aborted or crashed mid-run | Run `aws ec2 describe-instances --filters Name=tag:Name,Values="Packer Builder"` |
| `checksums didn't match` | Stale upstream plugin or ISO hash | Run `packer init -upgrade .` and verify SHA-256 |

---

## **7. Hidden, Rare & Power-User Tricks**

```bash
# 1. Deregister old AMIs + backing EBS snapshots cleanly (FinOps hygiene!)
aws ec2 describe-images --owners self \
  --filters "Name=tag:BuiltBy,Values=packer" \
  --query 'Images[*].[ImageId,CreationDate,BlockDeviceMappings[0].Ebs.SnapshotId]' \
  --output table

# 2. Enforce CI failure if ANY sensitive var leaks into logs
# Mark variable with `sensitive = true` in HCL2 so Packer redacts it!

# 3. Validate JSON output for automated CI dashboards / Slack bots
packer build -machine-readable . | tee build.log
grep 'artifact,0,id' build.log | cut -d, -f6

# 4. Run Trivy / InSpec / Goss security tests INSIDE Packer before snapshotting!
# Add a `shell` or `goss` provisioner that fails the build on critical CVEs
# so vulnerable AMIs are NEVER registered.

# 5. Speed up parallel multi-region / multi-cloud bakes with exact cap
packer build -parallel-builds=2 .

# 6. Cache downloaded plugins across CI runners
export PACKER_PLUGIN_PATH="$HOME/.cache/packer-plugins"
```

> [!NOTE]
> Use `packer build -on-error=abort` in CI (default cleanup destroys the temporary VM) and **`-on-error=ask`** locally so you can SSH/SSM into the failing builder VM and inspect `/var/log/cloud-init-output.log` before it gets terminated.

---

## **Learning Resources**

* 🔗 [HashiCorp Packer Documentation](https://developer.hashicorp.com/packer/docs)
* ☁️ [Amazon EBS Builder Reference](https://developer.hashicorp.com/packer/integrations/hashicorp/amazon/latest/components/builder/ebs)
* 🏗️ [Terraform Cheatsheet](./Terraform.md)
* ⚙️ [Ansible Cheatsheet](./Ansible.md)
* 🛡️ [CIS Hardening & IaC Security](../DevSecOps/IaC-Security.md)
