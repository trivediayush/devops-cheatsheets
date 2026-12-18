# Git Cheatsheet

## Git Bundle — Share a Repository Without a Remote Server

A Git bundle packages Git objects and references into a single file. It can be copied or transferred like any other file, allowing another person to clone the repository without accessing the original remote.

### 1. Create the Bundle

Navigate to your Git repository:

```bash
cd my-project
```

Create a bundle containing all refs (including local branches and tags):

```bash
git bundle create ../my-project.bundle --all
```

This creates the bundle one directory above the repository:

```text
my-project.bundle
```

To create the bundle in the current directory instead:

```bash
git bundle create my-project.bundle --all
```

### 2. Verify the Bundle

Verify that the bundle is valid and can be read:

```bash
git bundle verify ../my-project.bundle
```

List the references included in the bundle:

```bash
git bundle list-heads ../my-project.bundle
```

### 3. Share the `.bundle` File

Transfer `my-project.bundle` using your preferred file-sharing method.

Anyone who receives the file can clone it into a new directory:

```bash
git clone my-project.bundle my-project
```

Or use an absolute path:

```bash
git clone /path/to/my-project.bundle my-project
```

Run the clone command from a directory where the destination folder does not already exist.

### 4. Start Working Normally

After cloning, enter the new repository:

```bash
cd my-project
git status
git log --oneline
```

You can create commits and branches, inspect history, and work with the repository as usual. To collaborate after cloning, configure a remote separately if a shared remote is available.

### Recommended Command

To create a bundle containing all refs for distribution:

```bash
git bundle create my-project.bundle --all
```

### Important Notes

| Feature | Supported / included |
| --- | --- |
| Full reachable Git history | Yes, for the refs included in the bundle |
| All refs selected by `--all` (including local branches and tags) | Yes |
| Commit metadata | Yes |
| Working directory changes (uncommitted changes) | No |
| Git LFS objects | Not automatically; transfer the required LFS objects separately |
| Original remote configuration | No; configure remotes again after cloning |
| Git hooks and local repository configuration | No; these are not part of the bundle |

**Important:** Commit or stash changes before creating the bundle. A bundle contains committed Git objects and references, not uncommitted working-tree or index changes. The receiving user can only access history reachable from the references included in the bundle.

### Useful Git Bundle Commands

| Command | Purpose |
| --- | --- |
| `git bundle create file.bundle --all` | Create a bundle from all refs |
| `git bundle verify file.bundle` | Verify the bundle |
| `git bundle list-heads file.bundle` | List refs advertised by the bundle |
| `git clone file.bundle repo-name` | Clone from a bundle |
| `git fetch file.bundle branch-name` | Fetch a branch from a bundle into an existing repository |

### Official Documentation

- [git-bundle — Move objects and refs by archive](https://git-scm.com/docs/git-bundle)
- [git-clone — Clone a repository](https://git-scm.com/docs/git-clone)
