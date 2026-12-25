# Platform Engineering Operator Commands

**Backstage, Crossplane, Argo CD, Flux, and developer portal operations that are easy to overlook.**

---

## **1. Backstage Catalog & Scaffolder**

```bash
# Backstage backend API (use a short-lived token)
curl -fsS -H "Authorization: Bearer $BACKSTAGE_TOKEN" \
  "$BACKSTAGE_URL/api/catalog/entities?filter=kind=component" | jq .
# Inspect entity relations and refresh a catalog entity
curl -fsS -H "Authorization: Bearer $BACKSTAGE_TOKEN" \
  "$BACKSTAGE_URL/api/catalog/entities/by-name/component/default/checkout"
```

---

## **2. Crossplane**

```bash
kubectl get providers,configurations,functions
kubectl get managed
kubectl get composite,compositeresourcedefinitions
kubectl describe providerrevision <revision>
kubectl get events -A --sort-by=.lastTimestamp | grep -i crossplane
```

---

## **3. Argo CD & Flux**

```bash
argocd app list
argocd app get <app> --show-operation
argocd app diff <app>
argocd app history <app>
flux get all -A
flux reconcile kustomization <name> -n <ns> --with-source
flux trace <kind>/<name> -n <ns>
```

---

## **4. Golden Path Health**

- Measure template render failures and time-to-first-successful-deploy.
- Track ownership metadata, service catalog freshness, and abandoned components.
- Check drift between platform API contracts and generated workload manifests.
- Prefer preview/diff commands before reconciliation; ensure platform controllers have least-privilege credentials.