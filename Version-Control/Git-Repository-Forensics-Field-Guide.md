# Git Repository Forensics Field Guide

**Low-frequency commands for regression hunting, object recovery, worktrees, and safe cleanup.**

---

## **1. History & Regression Hunting**

```bash
git log --graph --decorate --oneline --all
git log --first-parent --since='30 days ago' -- path/
git blame -w -C -C path/to/file
git bisect start
git bisect bad
git bisect good <known-good-commit>
# Run the test, mark each revision good/bad, then:
git bisect reset
```

## **2. Object Database & Recovery**

```bash
git fsck --full --no-reflogs --unreachable
git reflog --all --date=iso
git show <dangling-commit>
git cat-file -p <object-sha>
git count-objects -vH
```

## **3. Worktree & Sparse Checkout**

```bash
git worktree list --porcelain
git worktree add ../hotfix <branch>
git sparse-checkout init --cone
git sparse-checkout set services/api docs
git maintenance run
```

## **4. Ref Audits & Cleanup Preview**

```bash
git remote -v
git branch -vv
git for-each-ref --format='%(refname:short) %(upstream:track)' refs/heads
git diff --check
git clean -ndx
```

**Recovery note:** reflogs and unreachable objects are time-limited. Create a rescue branch or bundle before aggressive garbage collection; inspect dry-run cleanup output before deleting anything.