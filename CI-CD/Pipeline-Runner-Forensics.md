# Pipeline Runner Forensics Cheatsheet

**Rare commands for stuck runners, failed jobs, artifact verification, and cache problems.**

---

## **1. GitHub Actions**

```bash
gh run list --limit 20
gh run view <run-id> --log-failed
gh run view <run-id> --json conclusion,event,headSha,jobs
gh run rerun <run-id> --failed
gh workflow view build.yml
```

## **2. GitLab Runner**

```bash
gitlab-runner verify
gitlab-runner status
gitlab-runner list
glab pipeline list
glab pipeline view <pipeline-id>
glab job trace <job-id>
```

## **3. Jenkins CLI**

```bash
java -jar jenkins-cli.jar -s "$JENKINS_URL" -auth @jenkins-auth.ini queue
java -jar jenkins-cli.jar -s "$JENKINS_URL" -auth @jenkins-auth.ini list-jobs
java -jar jenkins-cli.jar -s "$JENKINS_URL" -auth @jenkins-auth.ini console <job> <build>
```

## **4. Artifact Identity**

```bash
crane digest <image:tag>
skopeo inspect docker://<registry>/<image>:<tag>
cosign verify <image>@sha256:<digest> --certificate-identity <identity> --certificate-oidc-issuer <issuer>
oras manifest fetch <registry>/<artifact>:<tag>
```

**Failure clues:** runner clock skew breaks OIDC; shallow clones break version calculations; incomplete cache keys reuse stale dependencies. Preserve logs and commit SHA before retrying.