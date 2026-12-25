# Cloud Forensics & Identity — Advanced CLI Cheatsheet

**Read-only investigation commands for identity, audit trails, network paths, and resource ownership.**

---

## **1. AWS Identity & Audit**

```bash
aws sts get-caller-identity
aws configure list
aws cloudtrail lookup-events --max-results 20
aws iam simulate-principal-policy --policy-source-arn <role-arn> \
  --action-names s3:GetObject --resource-arns arn:aws:s3:::example/*
aws ec2 describe-network-interfaces --filters Name=private-ip-address,Values=<ip>
```

---

## **2. Azure Identity & Activity**

```bash
az account show --output table
az ad signed-in-user show
az role assignment list --assignee <object-id> --all --output table
az monitor activity-log list --max-events 25 --output table
az network watcher test-connectivity --source-resource <vm-id> --dest-address <host> --dest-port 443
```

---

## **3. Google Cloud Identity & Audit**

```bash
gcloud auth list
gcloud config configurations list
gcloud projects get-iam-policy <project-id> --format=json
gcloud logging read 'logName:"cloudaudit.googleapis.com"' --limit=25 --format=json
gcloud compute instances get-serial-port-output <instance> --zone <zone>
```

---

## **4. Incident Evidence Checklist**

- Capture principal identity, active account/project/subscription, region, and UTC time.
- Preserve audit event IDs and request IDs before retrying a failed operation.
- Use read-only roles for triage; avoid broad policy changes during evidence collection.
- Redact tokens, credentials, customer payloads, and private IP details before sharing logs.