# Boto3 (AWS SDK for Python) Cheatsheet

**Boto3** — the official AWS SDK for Python built on `botocore`. The backbone of cloud automation, Lambda functions, FinOps audits, drift checks, incident tooling, and self-service platform scripts.

---

## **1. Install, Auth Chain & Production Config**

```bash
uv pip install boto3 boto3-stubs[essential]   # type hints for editors
pip install boto3 botocore                    # minimal runtime install
```

**Default credential resolution order:** explicit kwargs → env vars (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`) → shared `~/.aws/credentials` / SSO (`AWS_PROFILE`) → Web Identity / IRSA / EKS Pod Identity → EC2/ECS instance metadata (`IMDSv2`).

```python
import boto3
from botocore.config import Config

# Always configure retries, timeouts & pool size in production scripts
cfg = Config(
    region_name="us-east-1",
    connect_timeout=5,
    read_timeout=30,
    retries={"max_attempts": 10, "mode": "adaptive"},  # token-bucket backoff
    max_pool_connections=50,         # raise when using ThreadPoolExecutor
)

# Dedicated Session (thread-safe when creating clients per thread)
session = boto3.Session(profile_name="prod-ro", region_name="us-east-1")
s3 = session.client("s3", config=cfg)        # low-level 1:1 AWS API map
s3_res = session.resource("s3", config=cfg)  # high-level OO (S3/DynamoDB/SQS)
```

| Pattern | When to Use |
| --- | --- |
| `boto3.client("svc")` | Full API coverage, latest AWS features, paginators, waiters |
| `boto3.resource("svc")` | Cleaner objects for S3, DynamoDB (`Table`), SQS (`Queue`) |
| `boto3.Session(...)` | Explicit profile, region, or multi-account/multi-thread isolation |

> [!WARNING]
> Never share a mutable `boto3.resource` across threads. Create a fresh `Session` or `client` per worker thread when using `ThreadPoolExecutor`.

---

## **2. Most-Used AWS Service Attributes Reference**

Exact request parameter names and response dictionary keys you actually reach for every day.

### **S3 (Simple Storage Service)**

| Operation | Key Request Params | Most-Used Response Attributes |
| --- | --- | --- |
| `list_objects_v2` | `Bucket`, `Prefix`, `Delimiter`, `MaxKeys`, `ContinuationToken` | `Contents[]` (`Key`, `Size`, `LastModified`, `ETag`, `StorageClass`), `CommonPrefixes`, `IsTruncated`, `NextContinuationToken` |
| `head_object` | `Bucket`, `Key`, `VersionId` | `ContentLength`, `ContentType`, `ETag`, `LastModified`, `ServerSideEncryption`, `SSEKMSKeyId`, `Metadata`, `StorageClass` |
| `put_object` | `Bucket`, `Key`, `Body`, `ContentType`, `ServerSideEncryption`, `Metadata`, `CacheControl`, `Tagging` | `ETag`, `VersionId`, `ServerSideEncryption` |
| `generate_presigned_url` | `ClientMethod`, `Params={'Bucket', 'Key'}`, `ExpiresIn` | Returns HTTPS URL string |
| `copy_object` | `Bucket`, `Key`, `CopySource={'Bucket', 'Key'}`, `MetadataDirective` | `CopyObjectResult` (`ETag`, `LastModified`), `VersionId` |
| `delete_objects` | `Bucket`, `Delete={'Objects': [{'Key': k}]}` (max 1000) | `Deleted[]`, `Errors[]` (`Key`, `Code`, `Message`) |

```python
import boto3
from boto3.s3.transfer import TransferConfig

s3 = boto3.client("s3")

# Upload with KMS encryption + cache/content metadata
s3.upload_file(
    "bundle.tar.gz",
    "my-artifacts",
    "releases/v1.4.0/bundle.tar.gz",
    ExtraArgs={
        "ServerSideEncryption": "aws:kms",
        "ContentType": "application/gzip",
        "Metadata": {"git-sha": "a1b2c3d"},
    },
    Config=TransferConfig(multipart_threshold=16 * 1024 * 1024),
)

# Temporary download URL valid for 10 minutes
url = s3.generate_presigned_url(
    "get_object",
    Params={"Bucket": "my-artifacts", "Key": "releases/v1.4.0/bundle.tar.gz"},
    ExpiresIn=600,
)
```

### **EC2, EBS, VPC & Security Groups**

| Operation | Key Filters / Params | Most-Used Response Attributes |
| --- | --- | --- |
| `describe_instances` | `InstanceIds`, `Filters=[{'Name': 'instance-state-name', 'Values': ['running']}]`, `'tag:Env'`, `'vpc-id'`, `'instance-type'` | `Reservations[].Instances[]`: `InstanceId`, `InstanceType`, `State['Name']`, `PrivateIpAddress`, `PublicIpAddress`, `LaunchTime`, `SubnetId`, `VpcId`, `IamInstanceProfile['Arn']`, `SecurityGroups[]`, `BlockDeviceMappings[]`, `Tags[]`, `MetadataOptions['HttpTokens']` |
| `describe_volumes` | `Filters=[{'Name': 'status', 'Values': ['available']}]` | `Volumes[]`: `VolumeId`, `Size`, `VolumeType`, `Iops`, `Throughput`, `State`, `Encrypted`, `KmsKeyId`, `CreateTime`, `Attachments[]`, `Tags[]` |
| `describe_snapshots` | `OwnerIds=['self']`, `Filters` | `Snapshots[]`: `SnapshotId`, `VolumeId`, `VolumeSize`, `StartTime`, `State`, `Encrypted`, `Description`, `Tags[]` |
| `describe_security_groups` | `GroupIds`, `Filters=[{'Name': 'vpc-id', ...}]` | `SecurityGroups[]`: `GroupId`, `GroupName`, `VpcId`, `IpPermissions[]` (`FromPort`, `ToPort`, `IpProtocol`, `IpRanges[].CidrIp`), `IpPermissionsEgress[]` |
| `describe_vpcs` / `describe_subnets` | `Filters` | `VpcId`, `CidrBlock`, `IsDefault`, `SubnetId`, `AvailabilityZone`, `AvailableIpAddressCount`, `MapPublicIpOnLaunch` |

```python
ec2 = boto3.client("ec2")

def tags_to_dict(tags: list[dict] | None) -> dict[str, str]:
    return {t["Key"]: t["Value"] for t in (tags or [])}

resp = ec2.describe_instances(
    Filters=[
        {"Name": "instance-state-name", "Values": ["running"]},
        {"Name": "tag:Env", "Values": ["prod"]},
    ]
)
for res in resp["Reservations"]:
    for inst in res["Instances"]:
        tags = tags_to_dict(inst.get("Tags"))
        imds = inst.get("MetadataOptions", {}).get("HttpTokens", "optional")
        print(inst["InstanceId"], inst["InstanceType"],
              inst.get("PrivateIpAddress"), tags.get("Name"), f"IMDS={imds}")
```

### **IAM & STS (Identity & Cross-Account Roles)**

| Operation | Key Params | Most-Used Response Attributes |
| --- | --- | --- |
| `sts.get_caller_identity` | *(none)* | `Account`, `Arn`, `UserId` |
| `sts.assume_role` | `RoleArn`, `RoleSessionName`, `DurationSeconds`, `ExternalId` | `Credentials` (`AccessKeyId`, `SecretAccessKey`, `SessionToken`, `Expiration`), `AssumedRoleUser['Arn']` |
| `iam.list_users` | `PathPrefix` | `Users[]`: `UserName`, `UserId`, `Arn`, `CreateDate`, `PasswordLastUsed` |
| `iam.list_access_keys` | `UserName` | `AccessKeyMetadata[]`: `AccessKeyId`, `Status`, `CreateDate` |
| `iam.get_access_key_last_used` | `AccessKeyId` | `AccessKeyLastUsed` (`LastUsedDate`, `ServiceName`, `Region`) |
| `iam.list_roles` | `PathPrefix` | `Roles[]`: `RoleName`, `Arn`, `AssumeRolePolicyDocument`, `MaxSessionDuration`, `RoleLastUsed` |

```python
import boto3

def assume_session(role_arn: str, region: str = "us-east-1"):
    sts = boto3.client("sts")
    creds = sts.assume_role(
        RoleArn=role_arn,
        RoleSessionName="devops-audit",
        DurationSeconds=3600,
    )["Credentials"]
    return boto3.Session(
        aws_access_key_id=creds["AccessKeyId"],
        aws_secret_access_key=creds["SecretAccessKey"],
        aws_session_token=creds["SessionToken"],
        region_name=region,
    )
```

### **ECS, EKS & Lambda**

| Service / Operation | Most-Used Attributes |
| --- | --- |
| `ecs.describe_services` | `services[]`: `serviceName`, `status`, `desiredCount`, `runningCount`, `pendingCount`, `taskDefinition`, `launchType`, `deployments[]` (`rolloutState`, `rolloutStateReason`), `events[]` |
| `ecs.describe_tasks` | `tasks[]`: `taskArn`, `lastStatus`, `desiredStatus`, `stopCode`, `stoppedReason`, `cpu`, `memory`, `containers[]` (`name`, `exitCode`, `reason`, `healthStatus`) |
| `ecs.update_service` | Params: `cluster`, `service`, `forceNewDeployment=True`, `desiredCount`, `taskDefinition` |
| `eks.describe_cluster` | `cluster`: `name`, `status`, `version`, `platformVersion`, `endpoint`, `certificateAuthority['data']`, `roleArn`, `vpcConfig`, `identity['oidc']['issuer']` |
| `lambda.invoke` | Params: `FunctionName`, `InvocationType` (`RequestResponse`/`Event`/`DryRun`), `Payload`; Resp: `StatusCode`, `FunctionError`, `ExecutedVersion`, `LogResult`, `Payload` (streaming body — `.read()`) |
| `lambda.get_function_configuration` | `FunctionName`, `FunctionArn`, `Runtime`, `Handler`, `MemorySize`, `Timeout`, `CodeSize`, `LastModified`, `State`, `Environment['Variables']`, `VpcConfig`, `Layers[]` |

### **DynamoDB, SQS & SNS**

| Service / Operation | Most-Used Params & Response Attributes |
| --- | --- |
| `dynamodb.Table.query` | `KeyConditionExpression`, `FilterExpression`, `ProjectionExpression`, `ExpressionAttributeNames`, `ExpressionAttributeValues`, `IndexName`, `ScanIndexForward`, `Limit`, `ExclusiveStartKey` → `Items[]`, `Count`, `ScannedCount`, `LastEvaluatedKey` |
| `dynamodb.Table.update_item` | `Key`, `UpdateExpression`, `ConditionExpression`, `ExpressionAttributeValues`, `ReturnValues='ALL_NEW'` |
| `sqs.receive_message` | `QueueUrl`, `MaxNumberOfMessages` (1–10), `WaitTimeSeconds` (up to 20s long-poll), `VisibilityTimeout`, `MessageAttributeNames=['All']` → `Messages[]` (`MessageId`, `ReceiptHandle`, `Body`, `MD5OfBody`, `Attributes`, `MessageAttributes`) |
| `sqs.get_queue_attributes` | `AttributeNames=['All']` → `ApproximateNumberOfMessages`, `ApproximateNumberOfMessagesNotVisible`, `ApproximateAgeOfOldestMessage`, `RedrivePolicy` |
| `sns.publish` | `TopicArn`, `Subject`, `Message`, `MessageAttributes`, `MessageGroupId` (FIFO) → `MessageId` |

```python
from boto3.dynamodb.conditions import Key

ddb = boto3.resource("dynamodb")
table = ddb.Table("deployments")
resp = table.query(
    KeyConditionExpression=Key("service").eq("api")
    & Key("deployed_at").gte("2026-01-01"),
    ScanIndexForward=False,          # newest first
    Limit=10,
)
items = resp["Items"]

# Bulk writes with automatic 25-item batching & unprocessed retry
with table.batch_writer() as batch:
    for row in [{"service": "api", "deployed_at": "2026-12-01"}]:
        batch.put_item(Item=row)
```

### **SSM Parameter Store, Secrets Manager, CloudWatch, RDS, Route 53 & CE**

| Service / Operation | Most-Used Params & Response Attributes |
| --- | --- |
| `ssm.get_parameter` | `Name`, `WithDecryption=True` → `Parameter` (`Name`, `Type`, `Value`, `Version`, `LastModifiedDate`, `ARN`) |
| `ssm.get_parameters_by_path` | `Path='/prod/api/'`, `Recursive=True`, `WithDecryption=True` → `Parameters[]` |
| `ssm.send_command` | `InstanceIds`, `DocumentName='AWS-RunShellScript'`, `Parameters={'commands': [...]}` → `Command['CommandId']` |
| `secretsmanager.get_secret_value` | `SecretId`, `VersionStage` → `ARN`, `Name`, `SecretString`, `SecretBinary`, `VersionId`, `CreatedDate` |
| `cloudwatch.describe_alarms` | `StateValue='ALARM'` → `MetricAlarms[]` (`AlarmName`, `MetricName`, `Namespace`, `StateValue`, `StateReason`, `Threshold`, `Dimensions`) |
| `logs.filter_log_events` | `logGroupName`, `startTime`/`endTime` (epoch ms), `filterPattern` → `events[]` (`timestamp`, `message`, `logStreamName`) |
| `rds.describe_db_instances` | `DBInstanceIdentifier` → `DBInstances[]`: `DBInstanceStatus`, `Engine`, `EngineVersion`, `DBInstanceClass`, `AllocatedStorage`, `Endpoint['Address']`, `Endpoint['Port']`, `MultiAZ`, `StorageEncrypted`, `BackupRetentionPeriod` |
| `route53.change_resource_record_sets` | `HostedZoneId`, `ChangeBatch={'Changes': [{'Action': 'UPSERT', 'ResourceRecordSet': ...}]}` → `ChangeInfo` (`Id`, `Status`) |
| `kms.encrypt` / `decrypt` | `KeyId`, `Plaintext` / `CiphertextBlob`, `EncryptionContext` → `CiphertextBlob` / `Plaintext` |
| `ce.get_cost_and_usage` | `TimePeriod={'Start', 'End'}`, `Granularity='DAILY'`, `Metrics=['UnblendedCost']`, `GroupBy=[{'Type': 'DIMENSION', 'Key': 'SERVICE'}]` |

---

## **3. Paginators, JMESPath, Waiters & `ClientError`**

Never write manual `NextToken` loops when a paginator exists, and always inspect `err.response["Error"]["Code"]`.

```python
import boto3
from botocore.exceptions import ClientError

ec2 = boto3.client("ec2")

# Paginator + built-in JMESPath filtering
paginator = ec2.get_paginator("describe_instances")
running_ids = paginator.paginate(
    Filters=[{"Name": "instance-state-name", "Values": ["running"]}]
).search("Reservations[].Instances[].InstanceId")
for iid in running_ids:
    print(iid)

# Waiter — blocks cleanly until resource reaches target state
waiter = ec2.get_waiter("instance_running")
waiter.wait(
    InstanceIds=["i-0123456789abcdef0"],
    WaiterConfig={"Delay": 10, "MaxAttempts": 30},
)

# Structured ClientError handling
s3 = boto3.client("s3")
try:
    s3.head_object(Bucket="my-bucket", Key="missing.json")
except ClientError as exc:
    err = exc.response["Error"]
    meta = exc.response["ResponseMetadata"]
    if err["Code"] in ("404", "NoSuchKey"):
        print("Object not found")
    else:
        print(f"{err['Code']} (HTTP {meta['HTTPStatusCode']}): "
              f"req={meta['RequestId']} retries={meta['RetryAttempts']}")
        raise
```

---

## **4. Daily-Used Production DevOps Scripts**

### **A. Multi-Region Unattached EBS Volume & Cost-Waste Auditor**

```python
#!/usr/bin/env python3
"""List available (unattached) EBS volumes across all enabled regions."""
import boto3

def main() -> None:
    ec2_home = boto3.client("ec2", region_name="us-east-1")
    regions = [
        r["RegionName"]
        for r in ec2_home.describe_regions(AllRegions=False)["Regions"]
    ]
    total_gb = 0
    for region in regions:
        ec2 = boto3.client("ec2", region_name=region)
        paginator = ec2.get_paginator("describe_volumes")
        pages = paginator.paginate(
            Filters=[{"Name": "status", "Values": ["available"]}]
        )
        for vol in pages.search("Volumes[]"):
            total_gb += vol["Size"]
            tags = {t["Key"]: t["Value"] for t in vol.get("Tags", [])}
            print(f"{region} {vol['VolumeId']} {vol['Size']}GiB "
                  f"{vol['VolumeType']} name={tags.get('Name', '-')}")
    print(f"Total unattached storage: {total_gb} GiB")

if __name__ == "__main__":
    main()
```

### **B. Stale IAM Access Key Rotation Auditor (> 90 Days)**

```python
#!/usr/bin/env python3
"""Flag active IAM access keys older than MAX_AGE_DAYS."""
from datetime import datetime, timezone
import boto3

MAX_AGE_DAYS = 90

def audit_keys() -> None:
    iam = boto3.client("iam")
    now = datetime.now(timezone.utc)
    users = iam.get_paginator("list_users").paginate().search("Users[]")
    for user in users:
        uname = user["UserName"]
        keys = iam.list_access_keys(UserName=uname)["AccessKeyMetadata"]
        for k in keys:
            age = (now - k["CreateDate"]).days
            if k["Status"] == "Active" and age > MAX_AGE_DAYS:
                last = iam.get_access_key_last_used(
                    AccessKeyId=k["AccessKeyId"]
                )["AccessKeyLastUsed"]
                print(f"ROTATE {uname} {k['AccessKeyId']} age={age}d "
                      f"last_svc={last.get('ServiceName', 'never')}")

if __name__ == "__main__":
    audit_keys()
```

### **C. S3 Prefix Size & Storage Class Reporter**

```python
#!/usr/bin/env python3
"""Compute object count, total GiB, and storage class breakdown."""
from collections import Counter
import boto3

def prefix_report(bucket: str, prefix: str = "") -> None:
    s3 = boto3.client("s3")
    paginator = s3.get_paginator("list_objects_v2")
    total_bytes = 0
    classes: Counter[str] = Counter()
    for obj in paginator.paginate(Bucket=bucket, Prefix=prefix).search(
        "Contents[]"
    ):
        if obj is None:
            continue
        total_bytes += obj["Size"]
        classes[obj.get("StorageClass", "STANDARD")] += 1
    gib = total_bytes / (1024 ** 3)
    print(f"s3://{bucket}/{prefix} -> {sum(classes.values())} objects, "
          f"{gib:.2f} GiB, classes={dict(classes)}")

if __name__ == "__main__":
    prefix_report("my-logs-bucket", "app/2026/")
```

### **D. CloudWatch Logs Insights Error Query Runner**

```python
#!/usr/bin/env python3
"""Run a Logs Insights query and print the top 20 error messages."""
import time
import boto3

def query_errors(log_group: str, minutes: int = 30) -> None:
    logs = boto3.client("logs")
    end = int(time.time())
    start = end - minutes * 60
    qid = logs.start_query(
        logGroupName=log_group,
        startTime=start,
        endTime=end,
        queryString=(
            "fields @timestamp, @message "
            "| filter @message like /ERROR|Exception/ "
            "| sort @timestamp desc | limit 20"
        ),
    )["queryId"]
    while True:
        res = logs.get_query_results(queryId=qid)
        if res["status"] in ("Complete", "Failed", "Cancelled"):
            break
        time.sleep(1)
    for row in res.get("results", []):
        kv = {c["field"]: c["value"] for c in row}
        print(kv.get("@timestamp"), kv.get("@message"))

if __name__ == "__main__":
    query_errors("/aws/eks/prod/application")
```

### **E. Safe ECS Rolling Restart + Stability Waiter**

```python
#!/usr/bin/env python3
"""Trigger a zero-downtime ECS rolling restart and wait until stable."""
import boto3

def roll_service(cluster: str, service: str) -> None:
    ecs = boto3.client("ecs")
    ecs.update_service(
        cluster=cluster, service=service, forceNewDeployment=True
    )
    print(f"Triggered deployment for {cluster}/{service}; waiting...")
    ecs.get_waiter("services_stable").wait(
        cluster=cluster,
        services=[service],
        WaiterConfig={"Delay": 15, "MaxAttempts": 40},
    )
    print("Service is stable.")

if __name__ == "__main__":
    roll_service("prod-cluster", "checkout-api")
```

### **F. Load JSON Secret + Inject SSM Params Helper**

```python
import json, boto3

def load_app_config(secret_id: str, ssm_prefix: str) -> dict[str, str]:
    sm = boto3.client("secretsmanager")
    ssm = boto3.client("ssm")
    cfg = json.loads(sm.get_secret_value(SecretId=secret_id)["SecretString"])
    paginator = ssm.get_paginator("get_parameters_by_path")
    for p in paginator.paginate(
        Path=ssm_prefix, Recursive=True, WithDecryption=True
    ).search("Parameters[]"):
        key = p["Name"].removeprefix(ssm_prefix).lstrip("/").upper()
        cfg[key] = p["Value"]
    return cfg
```

---

## **5. Hidden, Rare & Power-User Boto3 / Botocore Tricks**

```python
import boto3
from botocore import UNSIGNED
from botocore.config import Config
from botocore.stub import Stubber

# 1. Anonymous access to public S3 buckets (no AWS creds required)
public_s3 = boto3.client("s3", config=Config(signature_version=UNSIGNED))

# 2. Target LocalStack / MinIO / Cloudflare R2 with endpoint_url
local_s3 = boto3.client(
    "s3",
    endpoint_url="http://localhost:4566",
    aws_access_key_id="test",
    aws_secret_access_key="test",
    region_name="us-east-1",
)

# 3. Copy S3 objects > 5 GB safely (copy_object fails above 5 GB!)
s3_res = boto3.resource("s3")
s3_res.Object("dest-bucket", "big.iso").copy(
    {"Bucket": "src-bucket", "Key": "big.iso"}
)

# 4. Zero-network unit testing with botocore Stubber
sts = boto3.client("sts", region_name="us-east-1")
with Stubber(sts) as stub:
    stub.add_response("get_caller_identity", {
        "UserId": "AIDTEST", "Account": "111122223333",
        "Arn": "arn:aws:iam::111122223333:user/ci",
    })
    assert sts.get_caller_identity()["Account"] == "111122223333"

# 5. Wire-level HTTP/retry debugging (disable before committing!)
boto3.set_stream_logger("botocore.retryhandler", level="DEBUG")
```

> [!NOTE]
> Use `s3.Object.copy()` (managed multipart copy) instead of `s3.copy_object()` whenever copying files over `5 GB`, and pass `s3={"addressing_style": "path"}` inside `Config(...)` for older S3-compatible stores like MinIO.

---

## **Learning Resources**

* 🔗 [Boto3 Official Documentation](https://boto3.amazonaws.com/v1/documentation/api/latest/index.html)
* 🧰 [Botocore Config & Retries Guide](https://boto3.amazonaws.com/v1/documentation/api/latest/guide/retries.html)
* ☁️ [AWS Cheatsheet (CLI & Architecture)](../Cloud/AWS.md)
* ⚡ [FastAPI Cheatsheet](./FastAPI.md)
* 🧪 [moto — Mock AWS Services for pytest](https://docs.getmoto.org/)
