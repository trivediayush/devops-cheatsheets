# IaC State Recovery Field Guide

**State inspection, drift detection, imports, and safe Ansible diagnostics.**

---

## **1. Terraform / OpenTofu Inspection**

```bash
terraform state list
terraform state show 'module.network.aws_vpc.main'
terraform state pull > state-backup.json
terraform providers
terraform graph -type=plan | dot -Tsvg > plan.svg
terraform plan -refresh-only
```

## **2. Scoped State Operations**

```bash
terraform state mv 'aws_instance.old' 'module.compute.aws_instance.app'
terraform state rm 'aws_instance.imported'
terraform import 'aws_s3_bucket.logs' '<bucket-name>'
```

## **3. Ansible Diagnostics**

```bash
ansible-inventory -i inventory --graph
ansible-inventory -i inventory --list --yaml
ansible-playbook site.yml --syntax-check
ansible-playbook site.yml --list-tasks
ansible-playbook site.yml --check --diff
ansible-doc -t module ansible.builtin.systemd
```

## **4. Provider Debugging**

```bash
TF_LOG=DEBUG TF_LOG_PATH=terraform-debug.log terraform plan
terraform providers schema -json > provider-schema.json
tofu plan -refresh-only
```

**Safety:** state files contain sensitive values. Back up securely, use remote locking, review exact resource addresses, and never run state surgery concurrently with apply.