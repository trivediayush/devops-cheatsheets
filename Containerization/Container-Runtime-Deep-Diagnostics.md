# Container Runtime Deep Diagnostics Cheatsheet

**Low-frequency commands for runtime state, namespaces, image metadata, and storage troubleshooting.**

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

---

## **2. Docker / BuildKit Internals**

```bash
docker system df -v
docker buildx du
docker buildx inspect --bootstrap
docker image inspect <image> --format '{{json .RootFS.Layers}}' | jq .
docker events --since 30m
docker info --format '{{json .DriverStatus}}' | jq .
```

---

## **3. Podman & OCI Image Inspection**

```bash
podman system df -v
podman unshare cat /proc/self/uid_map
podman image tree <image>
skopeo inspect --raw docker://<registry>/<image>:tag | jq .
umoci unpack --image image-layout:tag bundle/
```

---

## **4. Linux Runtime Clues**

```bash
lsns -t mnt,pid,net,user
cat /proc/<pid>/cgroup
cat /proc/<pid>/mountinfo
findmnt -t overlay
journalctl -u containerd --since '30 min ago'
```

**Caution:** do not prune images, snapshots, or runtime state as a first diagnostic step on a live node. Capture runtime logs and disk usage first; kubelet/containerd own parts of the state directory.