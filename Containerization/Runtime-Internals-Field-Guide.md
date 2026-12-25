# Runtime Internals Field Guide

**Low-frequency commands for containerd, CRI, BuildKit, Podman, and Linux namespaces.**

---

## **1. containerd & CRI**

```bash
sudo crictl info
sudo crictl pods -a
sudo crictl ps -a
sudo crictl inspect <container-id>
sudo crictl logs <container-id>
sudo ctr namespaces list
sudo ctr -n k8s.io containers list
sudo ctr -n k8s.io images list
sudo ctr plugins list
```

## **2. Docker & BuildKit**

```bash
docker system df -v
docker buildx du
docker buildx inspect --bootstrap
docker image inspect <image> --format '{{json .RootFS.Layers}}' | jq .
docker events --since 30m
```

## **3. OCI & Linux**

```bash
podman unshare cat /proc/self/uid_map
podman image tree <image>
skopeo inspect --raw docker://<registry>/<image>:tag | jq .
lsns -t mnt,pid,net,user
cat /proc/<pid>/mountinfo
findmnt -t overlay
journalctl -u containerd --since '30 min ago'
```

**Caution:** do not prune snapshots or runtime state as a first diagnostic step on a live node. Capture logs and disk usage first.