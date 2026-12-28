# Git Cheatsheet

**Git** is the distributed version control system behind modern DevOps, CI/CD pipelines, and GitOps. Unlike centralized VCS tools, every clone carries the full commit graph, cryptographic SHA-1/SHA-256 history, and local branching — enabling instant offline diffs, atomic rollbacks, and parallel delivery.

---

## **1. Git Object Model & Data Flow**

```text
Working Tree ──git add──► Staging (Index) ──git commit──► Local Repo (.git)
     ▲                                                       │         │
     └────────────── git restore / git switch ───────────────┘         ▼
                                                                Remote (origin)
```

| Object / Ref | Stored In | Purpose |
| --- | --- | --- |
| **Blob** | `.git/objects` | Compressed file contents (no filename, content-addressed). |
| **Tree** | `.git/objects` | Directory snapshot mapping filenames and permissions to blobs/subtrees. |
| **Commit** | `.git/objects` | Pointer to a root tree, parent commit(s), author, committer, and message. |
| **Annotated Tag** | `.git/objects` | Signed/immutable release pointer with tagger metadata and message. |
| **Branch (`HEAD`)** | `.git/refs/heads/` | Lightweight movable pointer to a commit; `HEAD` tracks the active branch. |

```bash
# Inspect underlying Git object type & contents
git cat-file -t HEAD
git cat-file -p HEAD
```

---

## **2. Initial Setup, Identity & Commit Signing**

### Core Identity & Sane Defaults

```bash
# Global identity
git config --global user.name "Your Name"
git config --global user.email "you@company.com"

# Modern production defaults
git config --global init.defaultBranch main
git config --global pull.rebase true
git config --global fetch.prune true
git config --global rerere.enabled true          # Reuse recorded conflict resolutions
git config --global diff.algorithm histogram     # Cleaner diffs on refactored code
git config --global branch.sort -committerdate   # Most recently active branches first
git config --global push.autoSetupRemote true    # Auto-create upstream on first push

# Inspect effective config with file origin
git config --list --show-origin
```

### SSH Commit Signing (Recommended Over GPG)

```bash
# Configure Ed25519 SSH key for cryptographic commit & tag signing
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true
git config --global tag.gpgsign true

# Verify signatures locally using an allowed-signers file
echo "you@company.com $(cat ~/.ssh/id_ed25519.pub)" >> ~/.ssh/allowed_signers
git config --global gpg.ssh.allowedSignersFile ~/.ssh/allowed_signers
git log --show-signature -n 5
```

### `.gitignore` & `.gitattributes`

```bash
# Stop tracking an already-committed file without deleting it locally
git rm --cached .env

# Force LF line endings for shell scripts across Windows/macOS/Linux
echo "*.sh text eol=lf" >> .gitattributes
```

---

## **3. Daily Workflow — Modern Porcelain (`Git 2.23+`)**

Modern Git splits overloaded `git checkout` into two unambiguous commands: **`git switch`** (branches) and **`git restore`** (files).

```bash
# Initialize or clone (shallow / partial for huge monorepos)
git init
git clone git@github.com:org/repo.git
git clone --filter=blob:none git@github.com:org/monorepo.git   # Treeless/blobless fast clone

# Status & diff
git status -sb                                # Compact branch + file status
git diff                                      # Unstaged changes
git diff --staged                             # Staged changes ready for commit
git diff main...HEAD                          # Changes introduced on current branch since branching

# Interactive hunk-by-hunk staging (keep commits atomic)
git add -p

# Commit & amend
git commit -m "feat(ci): add OIDC role assumption"
git commit --amend --no-edit                  # Fold staged changes into last unpushed commit
```

---

## **4. Branching, Merging, Rebasing & Worktrees**

### Switching & Creating Branches

```bash
git switch main                               # Switch to main
git switch -c feat/otel-collector             # Create and switch to new branch
git switch -                                  # Toggle back to previous branch
git branch -vv                                # Branches with upstream tracking & ahead/behind
git branch -d feat/done                       # Safe delete (merged only)
git branch -D feat/abandoned                  # Force delete unmerged local branch
```

### Merge vs Rebase

| Strategy | Command | When to Use |
| --- | --- | --- |
| **Fast-forward** | `git merge feat/x` | Linear history when target has not diverged. |
| **Merge commit** | `git merge --no-ff feat/x` | Preserve feature branch boundary in release history. |
| **Squash merge** | `git merge --squash feat/x` | Collapse noisy WIP commits into one clean commit. |
| **Interactive rebase** | `git rebase -i HEAD~4` | Clean up, squash, reword, or reorder unpushed commits. |
| **Rebase onto** | `git rebase --onto main old-base feat/x` | Transplant a branch off an abandoned parent branch. |

```bash
# Update feature branch onto latest main cleanly
git fetch origin
git rebase origin/main

# Continue or bail out during a rebase conflict
git rebase --continue
git rebase --abort
```

### Cherry-Pick & Git Worktrees

```bash
# Copy a specific fix commit onto release/v2.4 with origin reference
git cherry-pick -x 9f3c1a2

# Work on an urgent hotfix without stashing or switching your main working tree
git worktree add ../repo-hotfix -b hotfix/tls-cert origin/main
git worktree list
git worktree remove ../repo-hotfix
```

---

## **5. Stashing, Cleaning & History Inspection**

### Stashing Work in Progress

```bash
git stash push -u -m "wip: helm values refactor"  # Include untracked files
git stash list                                     # List all saved stashes
git stash show -p stash@{0}                        # Preview diff before applying
git stash pop                                      # Apply latest stash and drop it
git stash apply stash@{1}                          # Apply specific stash and keep it
```

### Forensics & Logs

```bash
# Visual commit graph
git log --oneline --graph --decorate --all -n 20

# Search commit messages or code additions/removals (pickaxe)
git log --grep="oom" --oneline
git log -S "MAX_CONNECTIONS" -p                   # Find commits that added/removed exact string

# Track evolution of specific lines in a file
git log -L 45,70:deploy/k8s/deployment.yaml

# Blame ignoring whitespace and moved code
git blame -w -C -C src/server.ts

# Preview and delete untracked files/directories
git clean -fdn                                     # Dry-run first!
git clean -fd                                      # Permanently delete untracked files & dirs
```

---

## **6. Undoing Mistakes & Emergency Recovery**

> **Rule of thumb:** Never rewrite history on shared/protected branches (`main`, `release/*`). Use `git revert` for pushed commits; reserve `reset` for local work.

```bash
# Discard unstaged edits in working directory
git restore path/to/file.yaml

# Unstage a file without losing local edits
git restore --staged path/to/file.yaml

# Undo last commit, keep changes staged
git reset --soft HEAD~1

# Undo last commit, keep changes in working directory (unstaged)
git reset --mixed HEAD~1

# Discard last commit AND all working directory changes (destructive)
git reset --hard HEAD~1

# Safely undo an already-pushed commit by creating an inverse commit
git revert <commit-sha>
git revert -m 1 <merge-commit-sha>                # Revert a merge commit (keep mainline parent 1)
```

### Recovering "Lost" Commits with Reflog

`git reflog` tracks every `HEAD` and branch movement locally for ~90 days — even after `reset --hard` or a botched rebase.

```bash
git reflog -n 15
git switch -c recovery-branch HEAD@{3}
```

---

## **7. Bug Hunting with `git bisect`**

Binary-search commit history ($O(\log_2 N)$) to pinpoint the exact commit that broke tests or production behavior:

```bash
# Interactive bisect
git bisect start
git bisect bad HEAD                               # Current commit is broken
git bisect good v2.14.0                           # Known healthy tag/commit
# Test each checkout, then mark:
git bisect good   # or: git bisect bad
git bisect reset                                  # Return to original branch when done

# Fully automated bisect using a test script (exit 0 = good, non-zero = bad)
git bisect start HEAD v2.14.0
git bisect run npm test
```

---

## **8. Remotes, Syncing & Safe Force-Pushing**

```bash
git remote -v                                     # List remotes
git remote set-url origin git@github.com:org/repo.git

# Fetch all branches & prune deleted remote-tracking refs
git fetch --all --prune

# Pull with rebase to avoid noisy merge bubbles
git pull --rebase origin main

# Safe force-push after interactive rebase (refuses if remote moved unexpectedly)
git push --force-with-lease --force-if-includes origin feat/otel-collector

# Delete a remote branch
git push origin --delete feat/old-branch
```

---

## **9. Tags, Releases & Sparse Checkout**

```bash
# Create a signed annotated release tag and push it
git tag -s v1.8.0 -m "Release v1.8.0"
git push origin v1.8.0

# Export clean tarball without .git metadata
git archive --format=tar.gz --prefix=app-1.8.0/ -o app-1.8.0.tar.gz v1.8.0

# Sparse checkout (check out only specific folders in large monorepos)
git clone --filter=blob:none --no-checkout git@github.com:org/monorepo.git
cd monorepo
git sparse-checkout init --cone
git sparse-checkout set infra/terraform services/gateway
git checkout main
```

---

## **10. Production Safety & DevOps Golden Rules**

| Situation | Safe Command | Avoid |
| --- | --- | --- |
| Updating a PR branch after rebase | `git push --force-with-lease --force-if-includes` | `git push --force` (blindly overwrites teammates' commits) |
| Fixing a broken commit on `main` | `git revert <sha>` | `git reset --hard` + force push |
| Cleaning untracked artifacts | `git clean -fdn` (dry-run) then `git clean -fd` | Running `git clean -fdx` blindly (wipes `.env` & caches) |
| Switching context for a hotfix | `git worktree add ../hotfix -b hotfix/x main` | Stashing across 10 dirty files and losing context |
| Auditing secrets before push | Pre-commit hook (`gitleaks` / `detect-secrets`) | Committing credentials then trying to amend later |
| Working with CI/CD & GitOps | Atomic commits, signed tags, Conventional Commits | Long-lived feature branches diverging for weeks |


## **11. Hidden, Rare & Power-User Git Commands**

Rare Git commands that rescue deleted commits, automate regression hunting, and keep monorepo history clean.

```bash
# Forensic search & automated regression hunting
# pickaxe — find commits that ADDED or REMOVED an exact string
git log -S "MAX_RETRIES" -p
# regex pickaxe — find commits where matching lines changed
git log -G "timeout\s*=\s*[0-9]+" --oneline
# trace the exact history of lines 42-68 across renames
git log -L 42,68:server.go
# automatically binary-search the exact commit that broke tests
git bisect start HEAD v2.4.0 && git bisect run pytest tests/test_auth.py

# Worktrees, rerere & cleaner rebases
# check out a second branch in a sibling folder (no stash!)
git worktree add ../hotfix-prod origin/main
# prevent accidental prune of an active worktree
git worktree lock ../hotfix-prod --reason "prod"
# "reuse recorded resolution" — remember conflict fixes automatically
git config --global rerere.enabled true
# fold fixups right into the target commit
git commit --fixup=<sha> && git rebase -i --autosquash <sha>~1
# diff TWO versions of a rebased branch cleanly
git range-diff origin/main...old-pr origin/main...new-pr

# Recovery, bloat hunting & air-gap bundles
# locate unreachable dangling commits/blobs after a bad reset
git fsck --lost-found
# pack entire repo + refs into a single portable file (air-gap/email)
git bundle create repo.bundle --all
# verify bundle integrity before cloning from it
git bundle verify repo.bundle
git rev-list --objects --all | git cat-file --batch-check='%(objecttype) %(objectname) %(objectsize) %(rest)' \
# reveal the 20 largest blobs bloating .git history
  | awk '$1=="blob"' | sort -k3 -nr | head -20
# ignore local edits to a tracked template file cleanly
git update-index --skip-worktree .env.local
# see WHICH config file set every Git option
git config --show-origin --list
# schedule background prefetch, repack & commit-graph optimization
git maintenance start
```

> [!WARNING]
> Prefer `git filter-repo` over legacy `git filter-branch` when purging secrets from history — it is 100x faster and avoids corrupting tags or reflogs.
