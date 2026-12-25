# CI/CD Advanced Diagnostics — Pipeline Operator Cheatsheet

**Commands for runner failures, artifact provenance, cache corruption, and release recovery.**

---

## **1. GitHub Actions Runner Inspection**

```bash
gh run list --limit 20
gh run view <run-id> --log-failed
gh run view <run-id> --json conclusion,event,headSha,jobs
gh run rerun <run-id> --failed
gh workflow view build.yml
gh api repos/{owner}/{repo}/actions/runs/<run-id>/attempts/1
```

---

## **2. GitLab Runner & Pipeline Checks**

```bash
gitlab-runner verify
gitlab-runner status
gitlab-runner list
# Inspect a pipeline and its jobs with glab
glab pipeline list
glab pipeline view <pipeline-id>
glab job trace <job-id>
```

---

## **3. Jenkins Queue & Build Diagnostics**

```bash
# Jenkins CLI examples; provide authentication via a protected config
java -jar jenkins-cli.jar -s "$JENKINS_URL" -auth @jenkins-auth.ini queue
java -jar jenkins-cli.jar -s "$JENKINS_URL" -auth @jenkins-auth.ini list-jobs
java -jar jenkins-cli.jar -s "$JENKINS_URL" -auth @jenkins-auth.ini console <job> <build>
```

---

## **4. Release & Artifact Verification**

```bash
cosign verify <image>@sha256:<digest> --certificate-identity-regexp='.*' --certificate-oidc-issuer-regexp='.*'
crane digest <image:tag>
skopeo inspect docker://<registry>/<image>:<tag>
oras manifest fetch <registry>/<artifact>:<tag>
# Compare immutable digest, not a mutable tag, between test and production.
```

**Rare failure clues:** runner clock skew breaks OIDC; shallow clones can break versioning; cache keys that omit lockfiles cause stale dependencies; artifact retention can expire before an approval gate. Re-run only after preserving the failed logs and exact commit SHA.