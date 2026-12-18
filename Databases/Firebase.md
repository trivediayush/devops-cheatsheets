# Firebase Cheatsheet (Firestore & Realtime DB)

**Firebase** — Google's cloud backend platform offering **Cloud Firestore** (globally replicated, document-collection NoSQL database with offline sync), **Realtime Database** (low-latency JSON tree), **Firebase Auth**, **Cloud Storage**, and **Cloud Functions**. In production, mastering data modeling, composite indexes, strict `firestore.rules`, and cost-aware query patterns prevents both security leaks and runaway read bills.

---

## **1. Cloud Firestore vs Realtime Database**

| Dimension | Cloud Firestore (Recommended Default) | Realtime Database (RTDB) |
| --- | --- | --- |
| **Data Model** | Collections of Documents (nested subcollections) | Single giant JSON tree |
| **Querying** | Compound queries, sorting, filtering, `IN`, `array-contains` | Shallow sorting/filtering on one key at a time |
| **Scaling** | Automatic multi-region horizontal scaling | Sharding required past ~200k concurrent connections |
| **Billing Model** | Per **document read / write / delete** + storage | Per **GB downloaded** + storage |
| **Best For** | SaaS apps, multi-tenant records, offline-first mobile/web | Ultra-low-latency presence, cursors, live game state |

---

## **2. Firebase CLI & Local Emulator Suite**

```bash
# Authenticate & initialize project configuration
npm i -g firebase-tools
firebase login
firebase init firestore auth functions hosting emulators

# Run local emulators (zero cloud cost, instant rule testing, UI on :4000)
firebase emulators:start --import=./emulator-seed --export-on-exit

# Deploy selectively in CI/CD (never blindly run bare `firebase deploy` in prod)
firebase deploy --only firestore:rules
firebase deploy --only firestore:indexes
firebase deploy --only functions:onOrderCreated

# Managed backup export to Google Cloud Storage (run on schedule via Cloud Scheduler)
gcloud firestore export gs://my-prod-backups/firestore/$(date +%F) --async
gcloud firestore import gs://my-prod-backups/firestore/2026-05-14 --async
```

---

## **3. Firestore Data Modeling & Query Patterns**

```text
Golden Rules of Firestore Modeling:
  1. Model around your UI read screens (1 screen load = 1 query, not 50 joins).
  2. Denormalize read-heavy display fields (e.g., authorName on a post).
  3. Keep documents < 1 MiB (hard limit) and avoid unbounded growing arrays.
  4. Put unbounded child records into subcollections:
       /orgs/{orgId}/projects/{projectId}/tasks/{taskId}
```

```typescript
import {
  collection, doc, query, where, orderBy, limit,
  onSnapshot, runTransaction, writeBatch, serverTimestamp
} from 'firebase/firestore'

// Filtered, ordered, bounded real-time listener (ALWAYS include limit!)
const q = query(
  collection(db, 'orgs', orgId, 'tasks'),
  where('status', '==', 'open'),
  orderBy('priority', 'desc'),
  limit(25)
)
const unsubscribe = onSnapshot(q, (snap) => {
  const tasks = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
})

// Atomic transaction (safe read-modify-write for counters, balances, inventory)
await runTransaction(db, async (tx) => {
  const ref = doc(db, 'wallets', userId)
  const snap = await tx.get(ref)
  const balance = snap.data()?.balance ?? 0
  if (balance < amount) throw new Error('Insufficient funds')
  tx.update(ref, { balance: balance - amount, updatedAt: serverTimestamp() })
})

// Atomic batched write (up to 500 operations)
const batch = writeBatch(db)
batch.set(doc(db, 'orders', orderId), { status: 'paid', total: 4900, createdAt: serverTimestamp() })
batch.update(doc(db, 'users', userId), { lastOrderId: orderId })
await batch.commit()
```

---

## **4. Composite Indexes (`firestore.indexes.json`)**

Single-field indexes are automatic; combining `where()` on one field with `orderBy()` or range filters on another requires a composite index.

```json
{
  "indexes": [
    {
      "collectionGroup": "tasks",
      "queryScope": "COLLECTION",
      "fields": [
        { "fieldPath": "status", "order": "ASCENDING" },
        { "fieldPath": "priority", "order": "DESCENDING" },
        { "fieldPath": "createdAt", "order": "DESCENDING" }
      ]
    }
  ],
  "fieldOverrides": []
}
```

---

## **5. Production Security Rules (`firestore.rules`)**

Default-deny everything, validate authentication, enforce ownership or RBAC, and validate schema shapes on every write.

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    function isSignedIn() {
      return request.auth != null;
    }

    function isOwner(userId) {
      return isSignedIn() && request.auth.uid == userId;
    }

    function isAdmin() {
      return isSignedIn() && request.auth.token.role == 'admin';
    }

    // Private user profiles — never expose PII publicly
    match /users/{userId} {
      allow read: if isOwner(userId) || isAdmin();
      allow create: if isOwner(userId)
        && request.resource.data.keys().hasOnly(['displayName', 'avatarUrl', 'createdAt'])
        && request.resource.data.displayName is string
        && request.resource.data.displayName.size() <= 80;
      allow update: if isOwner(userId)
        && !request.resource.data.diff(resource.data).affectedKeys().hasAny(['role', 'plan']);
      allow delete: if false;
    }

    // Multi-tenant workspace items with immutable ownerId
    match /projects/{projectId} {
      allow read: if isSignedIn() && resource.data.ownerId == request.auth.uid;
      allow create: if isSignedIn()
        && request.resource.data.ownerId == request.auth.uid;
      allow update, delete: if isSignedIn()
        && resource.data.ownerId == request.auth.uid
        && request.resource.data.ownerId == resource.data.ownerId;
    }

    // Explicit fallback deny
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

---

## **6. Admin SDK & Custom Auth Claims (Server-Side)**

```typescript
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'

// Uses Workload Identity / ADC in Cloud Run & GKE (avoid committing JSON key files!)
initializeApp({ credential: applicationDefault() })

// Assign trusted RBAC role into signed JWT (readable as request.auth.token.role in rules)
await getAuth().setCustomUserClaims(uid, { role: 'admin', orgId: 'org_42' })

// Verify client Bearer token on Express/Node backend
const decoded = await getAuth().verifyIdToken(bearerToken)
```

---

## **7. Gotchas — Read Before You Ship**

| Gotcha | What happens | The fix |
| --- | --- | --- |
| Shipping with `allow read, write: if true;` (test mode) | Anyone on the internet can dump or wipe your entire database | Enforce least-privilege `firestore.rules` and test them with `@firebase/rules-unit-testing` |
| Unbounded `onSnapshot(collection(db, 'logs'))` | Every reconnect re-reads the entire collection — explosive billing | Always apply `limit()` and cursor pagination (`startAfter(lastDoc)`) |
| Hotspotting a single counter document (> 1 write/sec) | Sustained writes to one doc fail with `ABORTED` contention errors | Use **Distributed Counters** (sharded subcollection) or Firestore `FieldValue.increment()` |
| Querying by fields that aren't allowed by security rules | Rules are **not filters** — query fails with `PERMISSION_DENIED` | Mirror the exact `where('ownerId', '==', uid)` filter in client queries |
| Calling `get()` / `exists()` excessively inside rules | Each `get()` inside rules counts as a billed Firestore read (max 10 per request) | Put stable roles/org IDs in Firebase Auth **Custom Claims** (`request.auth.token`) |
| Using sequential timestamp IDs at very high write rates | Causes tablet write hotspotting at > 500 writes/sec | Use auto-generated random document IDs (`doc(collection(db, '...'))`) |

---

## **Learning Resources**

* 🔗 [Official Cloud Firestore Documentation](https://firebase.google.com/docs/firestore)
* 🛡️ [Firestore Security Rules Reference](https://firebase.google.com/docs/firestore/security/get-started)
* 🧪 [Firebase Local Emulator Suite Guide](https://firebase.google.com/docs/emulator-suite)
