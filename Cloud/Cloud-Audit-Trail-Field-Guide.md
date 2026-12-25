# Cloud Audit Trail Field Guide

**Read-only identity, audit, and network investigation commands for AWS, Azure, and Google Cloud.**

---

## **1. AWS**

```bash
aws sts get-caller-identity
aws configure list
aws cloudtrail lookup-events --max-results 20
aws iam simulate-principal-policy --policy-source-arn <role-arn> --action-names s3:GetObject --resource-arns arn:aws:s3:::example/*
aws ec2 describe-network-interfaces --filters Name=private-ip-address,Values=<ip>
```

## **2. Azure**

```bash
az account show --output table
az ad signed-in-user show
az role assignment list --assignee <object-id> --all --output table
az monitor activity-log list --max-events 25 --output table
az network watcher test-connectivity --source-resource <vm-id> --dest-address <host> --dest-port 443
```

## **3. Google Cloud**

```bash
gcloud auth list
gcloud config configurations list
gcloud projects get-iam-policy <project-id> --format=json
gcloud logging read 'logName:"cloudaudit.googleapis.com"' --limit=25 --format=json
gcloud compute instances get-serial-port-output <instance> --zone <zone>
```

**Evidence checklist:** capture principal, account/project/subscription, region, UTC time, event IDs, and request IDs. Use read-only roles during triage and redact credentials before sharing logs.