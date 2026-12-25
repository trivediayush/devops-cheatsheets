# Kubernetes Advanced Troubleshooting — Rare Commands

**API server health, admission, scheduling, networking, certificates, and control-plane diagnosis.**

---

## **1. API Server & Control Plane**

```bash
kubectl get --raw='/livez?verbose'
kubectl get --raw='/readyz?verbose'
kubectl get --raw='/metrics' | grep apiserver_request
kubectl get componentstatuses             # deprecated on modern clusters; use control-plane metrics
kubectl get leases -n kube-node-lease
kubectl get endpointslices -A
```

---

## **2. Scheduling & Admission**

```bash
kubectl describe pod <pod> -n <ns>
kubectl get events -n <ns> --field-selector reason=FailedScheduling
kubectl get priorityclasses
kubectl get mutatingwebhookconfigurations,validatingwebhookconfigurations
kubectl auth can-i patch deployments -n <ns> --as=<service-account>
kubectl get pod <pod> -o json | jq '.spec.nodeName,.status.conditions'
```

---

## **3. Network Policy & DNS**

```bash
kubectl get networkpolicies -A
kubectl get ciliumnetworkpolicies -A 2>/dev/null
kubectl exec -n <ns> <pod> -- cat /etc/resolv.conf
kubectl run netshoot --rm -it --image=nicolaka/netshoot --restart=Never -- bash
kubectl get svc,endpoints,endpointslices -n <ns>
```

---

## **4. Certificates & etcd Snapshot Checks**

```bash
kubeadm certs check-expiration
kubectl get csr
kubectl describe csr <csr>
ETCDCTL_API=3 etcdctl endpoint health --cluster
ETCDCTL_API=3 etcdctl endpoint status --cluster -w table
ETCDCTL_API=3 etcdctl snapshot status snapshot.db -w table
```

**Caution:** etcd commands require the cluster's trusted client certificates and correct endpoints. Take and verify snapshots using the cluster's documented procedure; never experiment with restore against a live data directory.