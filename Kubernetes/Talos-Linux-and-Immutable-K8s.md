# Talos Linux & Immutable API-Driven Kubernetes Cheatsheet

In 2026–2027, running bare-metal, edge, air-gapped, or GPU Kubernetes nodes on Ubuntu + SSH + Ansible playbooks is rapidly being replaced by **Talos Linux** (Sidero Labs). Talos is a **minimal, immutable, read-only SquashFS Linux OS** purpose-built solely for Kubernetes: **zero SSH, zero bash shell, zero package manager, zero configuration drift** — every host operation happens over a mutually authenticated **gRPC API (`talosctl`)**.

---

## 1. Architecture: Why Immutable API-Driven OS Beats Mutable Linux

```text
Platform Engineer / GitOps (Terraform / OpenTofu / Sidero Omni)
      │  mTLS gRPC API (port 50000) — NO SSH port 22!
      ▼
Talos Linux Node (Read-Only SquashFS Root · Minimal ~12 binaries · KSPP Hardened Kernel)
  ├─ PID 1: machined (Go init daemon replacing systemd!)
  ├─ System Extensions (baked declaratively via Image Factory: nvidia-open-gpu, iscsi-tools, tailscale)
  └─ Runs ONLY containerd + kubelet (+ static control plane pods on CP nodes)
```

| Dimension | Ubuntu / RHEL + kubeadm + Ansible | Talos Linux |
| --- | --- | --- |
| **Attack Surface** | ~500+ OS packages, SSHd, bash, curl, python | **Zero shell, zero SSH, zero `apt`/`dnf`** (read-only root) |
| **OS Upgrades** | In-place `apt upgrade` + prayer | **Atomic A/B image swap** (`talosctl upgrade`) with instant rollback |
| **Drift Prevention** | Requires periodic Ansible/Puppet runs | Impossible to SSH in and edit `/etc` manually |
| **GPU / Bare-Metal Support** | Manual CUDA/driver/DKMS kernel module fights | Pre-baked immutable **Image Factory Schematics** (NVIDIA + RDMA drivers) |

---

## 2. Image Factory Schematics (Declarative OS Extensions)

Instead of SSHing into nodes to install `nvidia-container-toolkit`, `iscsi-tools` (for Longhorn/Mayastor), or `qemu-guest-agent`, generate an immutable schematic ID at `factory.talos.dev`:

```yaml
# schematic-gpu-node.yaml
customization:
  systemExtensions:
    officialExtensions:
      - siderolabs/nonfree-kmod-nvidia-production
      - siderolabs/nvidia-container-toolkit-production
      - siderolabs/iscsi-tools
      - siderolabs/util-linux-tools
  extraKernelArgs:
    - net.ifnames=0
    - hugepagesz=2M
    - hugepages=1024
```

```bash
# Submit schematic to Talos Image Factory to get deterministic installer image URL
SCHEMATIC_ID=$(curl -sX POST --data-binary @schematic-gpu-node.yaml \
  https://factory.talos.dev/schematics | jq -r '.id')

echo "factory.talos.dev/installer/${SCHEMATIC_ID}:v1.9.5"
```

---

## 3. Day-0 Cluster Bootstrap (`talosctl` + MachineConfig Patches)

```bash
# 1. Generate PKI secrets once (store securely in Vault / OpenBao / SOPS!)
talosctl gen secrets -o secrets.yaml

# 2. Generate declarative controlplane.yaml, worker.yaml & talosconfig with Cilium patch
talosctl gen config prod-gpu-cluster https://10.20.0.10:6443 \
  --with-secrets secrets.yaml \
  --config-patch @patches/cilium-no-kubeproxy.yaml \
  --config-patch-control-plane @patches/cp-vip.yaml \
  --config-patch-worker @patches/nvidia-gpu-runtime.yaml \
  --output-dir _out

# 3. Apply configuration to nodes booted from Talos ISO / PXE (maintenance mode)
talosctl apply-config --insecure --nodes 10.20.0.11 --file _out/controlplane.yaml
talosctl apply-config --insecure --nodes 10.20.0.21 --file _out/worker.yaml

# 4. Bootstrap etcd ONCE on the first control plane node & retrieve kubeconfig
export TALOSCONFIG="_out/talosconfig"
talosctl config endpoint 10.20.0.11
talosctl bootstrap --nodes 10.20.0.11
talosctl kubeconfig --nodes 10.20.0.11 ./kubeconfig
```

### Common Production Patches (Cilium Kube-Proxy Replacement + Control Plane VIP)

```yaml
# patches/cilium-no-kubeproxy.yaml
cluster:
  network:
    cni:
      name: none                 # Let Cilium own CNI cleanly from first boot
  proxy:
    disabled: true               # Cilium eBPF replaces kube-proxy completely
machine:
  install:
    disk: /dev/nvme0n1
    image: factory.talos.dev/installer/YOUR_SCHEMATIC_ID:v1.9.5
  kubelet:
    extraArgs:
      rotate-server-certificates: "true"
  sysctls:
    net.core.somaxconn: "65535"
    vm.max_map_count: "262144"
```

---

## 4. Essential Day-2 Operations (`talosctl` Without SSH!)

```bash
# Real-time node health dashboard (CPU, RAM, etcd, kubelet, kernel logs)
talosctl dashboard --nodes 10.20.0.11

# Check cluster & etcd quorum health
talosctl health --nodes 10.20.0.11
talosctl etcd members --nodes 10.20.0.11
talosctl etcd status --nodes 10.20.0.11

# Take an immediate etcd snapshot for disaster recovery
talosctl etcd snapshot ./etcd-backup-$(date +%Y%m%d).db --nodes 10.20.0.11

# Inspect services, kernel dmesg, and kubelet logs remotely over mTLS gRPC
talosctl services --nodes 10.20.0.21
talosctl logs kubelet --nodes 10.20.0.21 --tail 100
talosctl dmesg --nodes 10.20.0.21 | grep -i -E "oom|nvrm|xid|error"

# Atomic OS upgrade (A/B root partition — preserves etcd & local PVCs!)
talosctl upgrade --nodes 10.20.0.21 \
  --image factory.talos.dev/installer/${SCHEMATIC_ID}:v1.9.6 \
  --preserve

# Upgrade Kubernetes control plane + workers seamlessly
talosctl upgrade-k8s --nodes 10.20.0.11 --to 1.32.2

# Dry-run config patch before applying to live nodes!
talosctl apply-config --nodes 10.20.0.21 --file worker.yaml --dry-run
```

---

## 5. Production Gotchas

1. **Always back up `secrets.yaml` and `talosconfig` in an encrypted vault**: Because Talos has zero SSH and zero console login, losing the Talos client certificate (`talosconfig`) + CA keys (`secrets.yaml`) locks you out of OS management permanently.
2. **Never run `talosctl bootstrap` on more than one control-plane node**: Running bootstrap twice creates split-brain etcd clusters. Bootstrap strictly on `cp-01`; `cp-02` and `cp-03` join automatically via the cluster endpoint.
3. **Preserve schematic ID during `talosctl upgrade`**: Upgrading to the generic `ghcr.io/siderolabs/installer` instead of your `factory.talos.dev/installer/<schematic>` silently drops NVIDIA GPU or iSCSI extensions on reboot! Always manage upgrades declaratively via OpenTofu (`siderolabs/talos` provider) or Sidero Omni.
