# Kubernetes Control Plane & Cluster Forensics

**Advanced API health, admission, scheduling, networking, and certificate commands.**

---

## **1. API Server Health**

```bash
kubectl get --raw='/livez?verbose'
kubectl get --raw='/readyz?verbose'
kubectl get --raw='/metrics' | grep apiserver_request
kubectl get leases -n kube-node-lease
kubectl get endpointslices -A
```

## **2. Scheduling & Admission**

```bash
kubectl get events -n <ns> --field-selector reason=FailedScheduling
kubectl get priorityclasses
kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
kubectl auth can-i patch deployments -n <ns> --as=<service-account>
kubectl get pod <pod> -o json | jq '.spec.nodeName,.status.conditions'
```

## **3. Network & Certificates**

```bash
kubectl get networkpolicies -A
kubectl get svc,endpoints,endpointslices -n <ns>
kubeadm certs check-expiration
kubectl get csr
kubectl describe csr <csr>
```

## **4. etcd Health (with trusted client credentials)**

```bash
ETCDCTL_API=3 etcdctl endpoint health --cluster
ETCDCTL_API=3 etcdctl endpoint status --cluster -w table
ETCDCTL_API=3 etcdctl snapshot status snapshot.db -w table
```

**Caution:** take and verify etcd snapshots using the cluster's documented procedure. Never experiment with restore against a live data directory.