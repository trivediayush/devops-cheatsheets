# IaC State & Drift Operations — Advanced Cheatsheet

**State surgery, drift detection, provider diagnostics, and safe recovery patterns.**

---

## **1. Terraform / OpenTofu State Inspection**

```bash
terraform state list
terraform state show 'module.network.aws_vpc.main'
terraform state pull > state-backup.json
terraform providers
terraform graph -type=plan | dot -Tsvg > plan.svg
terraform plan -refresh-only
```

---

## **2. Carefully Scoped State Operations**

```bash
# Move an address without destroying the remote object
terraform state mv 'aws_instance.old' 'module.compute.aws_instance.app'
# Remove only the state binding; this does not delete the real resource
terraform state rm 'aws_instance.imported'
# Import an existing resource after reviewing its exact address and ID
terraform import 'aws_s3_bucket.logs' '<bucket-name>'
```

---

## **3. Ansible Diagnostics**

```bash
ansible-inventory -i inventory --graph
ansible-inventory -i inventory --list --yaml
ansible-playbook site.yml --syntax-check
ansible-playbook site.yml --list-tasks
ansible-playbook site.yml --check --diff
ansible-doc -t module ansible.builtin.systemd
```

---

## **4. Drift & Provider Debugging**

```bash
TF_LOG=DEBUG TF_LOG_PATH=terraform-debug.log terraform plan
terraform providers schema -json > provider-schema.json
tofu plan -refresh-only
ansible-playbook site.yml --check --diff
```

**Safety rules:** back up state securely before mutation; state files contain sensitive values. Use remote state locking, review the exact resource address, and never run state surgery concurrently with an apply.