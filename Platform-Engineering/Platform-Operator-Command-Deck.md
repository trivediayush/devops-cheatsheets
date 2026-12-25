# Platform Operator Command Deck

**Backstage, Crossplane, Argo CD, Flux, and developer portal operations.**

---

## **1. Backstage Catalog API**

```bash
curl -fsS -H "Authorization: Bearer $BACKSTAGE_TOKEN" "$BACKSTAGE_URL/api/catalog/entities?filter=kind=component" | jq .
curl -fsS -H "Authorization: Bearer $BACKSTAGE_TOKEN" "$BACKSTAGE_URL/api/catalog/entities/by-name/component/default/checkout"
```

## **2. Crossplane**

```bash
kubectl get providers,configurations,functions
kubectl get managed
kubectl get composite,compositeresourcedefinitions
kubectl describe providerrevision <revision>
kubectl get events -A --sort-by=.lastTimestamp | grep -i crossplane
```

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

**Golden Path health:** measure template render failures, time-to-first-successful-deploy, catalog freshness, ownership metadata, and controller reconciliation errors. Prefer preview/diff before reconciliation.