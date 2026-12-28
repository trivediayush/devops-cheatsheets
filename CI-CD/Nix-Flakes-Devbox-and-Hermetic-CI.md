# Nix Flakes, Devbox & Hermetic Reproducible CI Cheatsheet

Every senior DevOps engineer has lost days to *"CI broke because `ubuntu-latest` silently bumped OpenSSL/Go/Terraform"* or *"it works on my M4 MacBook, fails in GitHub Actions."* In 2026–2027, high-velocity platform teams solve environment drift permanently with **Nix Flakes**, **Devbox** (zero-Nix-syntax wrapper for dev & CI parity), **Attic / Cachix** binary caches, and **`nix2container`** for layer-cached, minimal, bit-for-bit reproducible OCI images.

---

## 1. Architecture: Identical Toolchains Across Laptop, CI & Production Containers

```text
Git Repo (`devbox.json` / `flake.nix` + `flake.lock` pinned to exact SHA-256 hashes)
      │
      ├──► Developer Laptop (`devbox shell` / `nix develop` + `direnv`)
      │      └─ Exact terraform 1.11.2, kubectl 1.32.2, helm 3.17.1, go 1.24.1 in <2s!
      │
      ├──► CI Runner (GitHub Actions / GitLab CI + Self-Hosted Attic Binary Cache)
      │      └─ Pulls prebuilt derivations from cache -> zero `apt-get` / `curl | sh` flakiness!
      │
      └──► Production OCI Image (`nix2container`)
             └─ Minimal distroless-grade image (no bash/apt) + SBOM + reproducible digest!
```

---

## 2. Devbox: 90% of Nix's Power with 5% of the Learning Curve

**Devbox** (Jetify) uses Nix under the hood with a clean JSON manifest so entire engineering orgs adopt hermetic toolchains without learning the Nix expression language.

```json
// devbox.json — commit this + devbox.lock to Git!
{
  "$schema": "https://raw.githubusercontent.com/jetify-com/devbox/0.14.0/.schema/devbox.schema.json",
  "packages": [
    "go@1.24.1",
    "opentofu@1.9.0",
    "kubectl@1.32.2",
    "kubernetes-helm@3.17.1",
    "k9s@0.40.5",
    "trivy@0.59.1",
    "yq-go@4.45.1"
  ],
  "env": {
    "KUBECONFIG": "$PWD/.kube/dev-config",
    "CGO_ENABLED": "0"
  },
  "shell": {
    "init_hook": [
      "echo 'Platform toolchain ready: $(tofu version | head -n1)'"
    ],
    "scripts": {
      "lint": ["tofu fmt -check -recursive", "trivy config ./infra"],
      "test": ["go test -race ./..."]
    }
  }
}
```

### Essential Devbox CLI Commands

```bash
# Initialize & add exact pinned versions (locks cryptographic hashes in devbox.lock)
devbox init
devbox add opentofu@1.9.0 kubectl@1.32.2 python@3.12

# Enter isolated shell OR run scripts identically in local dev and CI
devbox shell
devbox run lint
devbox run test

# Auto-activate environment when `cd`-ing into repo (pairs with direnv)
devbox generate direnv

# Generate a minimal Dockerfile directly from your pinned devbox environment
devbox generate dockerfile
```

---

## 3. Native `flake.nix` + `nix2container` Minimal OCI Image Build

For platform teams building polyglot services or ultra-lean container images with **smart layer splitting** (dependencies cached separately from your 5MB app binary!):

```nix
{
  description = "Hermetic Go service + minimal OCI image";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-24.11";
    nix2container.url = "github:nlewo/nix2container";
  };

  outputs = { self, nixpkgs, nix2container }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      n2c = nix2container.packages.${system}.nix2container;

      appBinary = pkgs.buildGoModule {
        pname = "edge-gateway";
        version = "2.1.0";
        src = ./.;
        vendorHash = "sha256-AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=";
        CGO_ENABLED = 0;
      };
    in {
      # 1. Reproducible developer + CI shell (`nix develop`)
      devShells.${system}.default = pkgs.mkShell {
        packages = with pkgs; [ go_1_24 golangci-lint kubectl opentofu trivy ];
      };

      # 2. Layer-optimized, distroless-grade OCI image pushed directly WITHOUT Docker daemon!
      packages.${system}.container = n2c.buildImage {
        name = "ghcr.io/acme/edge-gateway";
        tag = "2.1.0";
        copyToRoot = pkgs.buildEnv {
          name = "image-root";
          paths = [ pkgs.cacert pkgs.tzdata ];
        };
        config = {
          Entrypoint = [ "${appBinary}/bin/edge-gateway" ];
          User = "65532:65532";
          ExposedPorts = { "8080/tcp" = {}; };
        };
      };
    };
}
```

```bash
# Build and push OCI image directly to registry (no Docker daemon / no DinD privileges in CI!)
nix run .#container.copyTo -- docker://ghcr.io/acme/edge-gateway:2.1.0

# Update pinned flake.lock dependencies deliberately via PR
nix flake update
```

---

## 4. Fast CI with Determinate Nix Installer + Self-Hosted `Attic` Cache

```yaml
# .github/workflows/hermetic-ci.yml
jobs:
  build-and-verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: DeterminateSystems/nix-installer-action@main
      - uses: DeterminateSystems/magic-nix-cache-action@main   # Zero-config GitHub Actions cache!
      - name: Run hermetic checks inside pinned Nix/Devbox shell
        run: |
          nix develop --command bash -c "
            golangci-lint run ./...
            go test -race ./...
            trivy fs --exit-code 1 --severity HIGH,CRITICAL .
          "
```

```bash
# Self-hosted S3-backed Nix binary cache with Attic (keeps proprietary code inside your VPC!)
attic login corp https://nix-cache.internal $ATTIC_TOKEN
attic use corp:platform-ci
attic push corp:platform-ci ./result
```

---

## 5. Production Gotchas

1. **Always commit `flake.lock` / `devbox.lock`**: Without the lockfile in Git, Nix resolves floating branch heads and defeats reproducibility. Update lockfiles via weekly automated Renovate/Dependabot PRs.
2. **Never use `nix-build` in CI without a binary cache**: Building compilers or custom packages from source on ephemeral runners burns 20+ minutes per PR. Always enable **Magic Nix Cache** (GitHub Actions) or **Attic** (self-hosted S3 cache).
3. **Avoid building macOS-only binaries inside Linux containers**: On Apple Silicon Macs (`aarch64-darwin`), configure a lightweight Linux remote builder (OrbStack / Lima / remote x86_64 EC2 builder) when running `nix2container` for `x86_64-linux` EKS/GKE clusters.


## **6. Hidden, Rare & Closure Forensics Commands**

```bash
# Closure bloat & dependency blame
# explain EXACTLY why a package or CVE is in your closure
nix why-depends .#default /nix/store/...-openssl
# list the 20 largest transitive runtime dependencies
nix path-info -Sh .#default | sort -h | tail -20
nix store diff-closures ./result-old ./result-new # compare exact package & size deltas between two builds
nix log .#default  # read full build log of a cached or failed derivation
# evaluate ALL flake checks instead of stopping at the first failure
nix flake check --keep-going
# reclaim exactly 10 GiB instead of wiping the whole store
nix store gc --max-freed $((10*1024*1024*1024))
# enter a strictly isolated dev shell (zero host PATH leakage)
devbox shell --pure
```
