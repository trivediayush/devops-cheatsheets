# Supabase Cheatsheet

**Supabase** — the open-source Postgres developer platform that wraps full PostgreSQL with instant REST/GraphQL APIs (PostgREST), Auth (GoTrue), Row-Level Security (RLS), Realtime websockets, S3-compatible Storage, Edge Functions (Deno), and Supavisor connection pooling. Because it is real Postgres underneath, mastering migrations, RLS policies, and pooling makes Supabase production-ready at scale.

---

## **1. Architecture Overview**

```text
Client (Web / Mobile / Server)
   │
   ▼
Kong API Gateway ──┬──► PostgREST  (Auto REST API over Postgres tables/RPCs)
                   ├──► GoTrue     (JWT Auth: Email, OAuth, Magic Links, SSO)
                   ├──► Realtime   (Postgres WAL Broadcast, Presence, Changes)
                   ├──► Storage    (S3-backed buckets governed by Postgres RLS)
                   └──► Edge Funcs (Globally distributed Deno TypeScript)
                           │
                           ▼
             Supavisor Connection Pooler ──► PostgreSQL (+ pgvector, pg_cron)
```

---

## **2. Supabase CLI — Local Dev & Schema Migrations**

```bash
# Install & initialize local Supabase stack (runs in Docker)
supabase init
supabase start                    # Starts Postgres, Studio (54323), Auth, Storage, Inbucket
supabase status                   # Prints local API URL, anon/service_role keys, DB URL
supabase stop

# Link to hosted project & manage migrations cleanly
supabase link --project-ref abcdefghijklmnop
supabase migration new add_orders_table

# Diff local schema edits into a versioned SQL migration
supabase db diff -f add_indexes

# Reset local DB (replays all migrations + supabase/seed.sql)
supabase db reset

# Push migrations in CI/CD (never edit production schema manually in Studio!)
supabase db push

# Generate strict TypeScript types directly from your Postgres schema
supabase gen types typescript --linked > src/types/database.types.ts
```

---

## **3. Row-Level Security (RLS) — Critical Production Rules**

Any table exposed in the `public` schema is reachable via the `anon` key unless **RLS is enabled**. Treat RLS as your primary authorization firewall.

```sql
-- 1. ALWAYS enable RLS on every table in public schema
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

-- 2. Users can read only their own rows (wrap auth.uid() in SELECT for query-plan caching!)
CREATE POLICY "Users read own projects"
ON public.projects
FOR SELECT
TO authenticated
USING ((SELECT auth.uid()) = owner_id);

-- 3. Users can insert only rows owned by themselves
CREATE POLICY "Users insert own projects"
ON public.projects
FOR INSERT
TO authenticated
WITH CHECK ((SELECT auth.uid()) = owner_id);

-- 4. Multi-tenant organization membership check
CREATE POLICY "Org members access workspace docs"
ON public.documents
FOR ALL
TO authenticated
USING (
  org_id IN (
    SELECT org_id FROM public.org_members
    WHERE user_id = (SELECT auth.uid())
  )
);

-- 5. Index every column referenced in RLS policies!
CREATE INDEX idx_projects_owner_id ON public.projects (owner_id);
CREATE INDEX idx_org_members_user_org ON public.org_members (user_id, org_id);
```

---

## **4. Client SDK Patterns (Queries, Auth, Realtime & Storage)**

```typescript
import { createClient } from '@supabase/supabase-js'

// Browser client — uses publishable anon key (safe ONLY with RLS enabled)
const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
)

// Query with relational join & pagination
const { data, error } = await supabase
  .from('projects')
  .select('id, name, tasks(id, title, done)')
  .eq('status', 'active')
  .order('created_at', { ascending: false })
  .range(0, 19)

// Call a Postgres RPC function atomically
const { data: stats } = await supabase.rpc('get_workspace_summary', {
  p_org_id: orgId,
})

// Realtime subscription to Postgres table changes
const channel = supabase
  .channel('orders-live')
  .on(
    'postgres_changes',
    { event: 'INSERT', schema: 'public', table: 'orders', filter: `org_id=eq.${orgId}` },
    (payload) => console.log('New order:', payload.new)
  )
  .subscribe()

// Upload file to private Storage bucket & generate short-lived signed URL
await supabase.storage.from('invoices').upload(`${userId}/inv-01.pdf`, file, { upsert: true })
const { data: signed } = await supabase.storage
  .from('invoices')
  .createSignedUrl(`${userId}/inv-01.pdf`, 300)
```

---

## **5. Edge Functions & Background Jobs (`pg_cron`)**

```bash
# Scaffold, test locally, set secrets, and deploy Deno Edge Functions
supabase functions new stripe-webhook
supabase functions serve stripe-webhook --env-file .env.local
supabase secrets set STRIPE_WEBHOOK_SECRET=whsec_...
supabase functions deploy stripe-webhook --no-verify-jwt   # For external webhooks verifying own signature
```

```sql
-- Schedule recurring maintenance jobs directly inside Postgres with pg_cron
SELECT cron.schedule(
  'purge-expired-sessions',
  '0 3 * * *',
  $$DELETE FROM public.sessions WHERE expires_at < now() - interval '7 days';$$
);
```

---

## **6. Connection Pooling (Supavisor) & Keys**

| Connection Type | Port | When to Use |
| --- | --- | --- |
| **Transaction Pooler (Supavisor)** | `6543` | Serverless functions, Edge workers, Next.js/Express APIs (use `?pgbouncer=true` with Prisma) |
| **Session Pooler (Supavisor)** | `5432` (pooler host) | Long-lived backends on IPv4 networks needing prepared statements or `LISTEN/NOTIFY` |
| **Direct Connection** | `5432` (db host) | Schema migrations, `pg_dump`, CI/CD admin tasks (IPv6 by default) |

| Key | Where Allowed | RLS Behavior |
| --- | --- | --- |
| `anon` / Publishable key | Browser / Mobile client | **Enforces RLS** strictly |
| `service_role` / Secret key | **Server-side ONLY** (never in client bundle!) | **Bypasses RLS completely** |

---

## **7. Gotchas — Read Before You Ship**

| Gotcha | What happens | The fix |
| --- | --- | --- |
| Forgetting `ENABLE ROW LEVEL SECURITY` on a new table | Anyone with your public `anon` key can read/modify/delete every row via PostgREST | Enable RLS in the same migration that creates the table; run Supabase Security Advisor |
| Exposing `service_role` key in `VITE_*` / `NEXT_PUBLIC_*` | Complete admin takeover of your database and Auth users | Keep `service_role` strictly in server-side env vars / Edge Function secrets |
| Calling `auth.uid()` directly in RLS on large tables | Re-evaluated per row instead of once per query, causing slow seq scans | Wrap in initPlan: `(SELECT auth.uid()) = user_id` and index `user_id` |
| Missing `SET search_path = ''` on `SECURITY DEFINER` functions | Vulnerable to schema-hijacking attacks | Always declare `SECURITY DEFINER SET search_path = ''` and schema-qualify table names |
| Direct port `5432` from serverless Lambdas | Exhausts Postgres `max_connections` during traffic bursts | Connect serverless workloads through Transaction Pooler (`:6543`) |
| Enabling Realtime `postgres_changes` on high-write tables | Single-threaded RLS evaluation per subscriber becomes a bottleneck | Use **Realtime Broadcast** channels for high-frequency fan-out events |

---

## **Learning Resources**

* 🔗 [Official Supabase Documentation](https://supabase.com/docs)
* 🛡️ [Supabase Row-Level Security (RLS) Performance Guide](https://supabase.com/docs/guides/database/postgres/row-level-security)
* 📦 [Supabase CLI Reference](https://supabase.com/docs/reference/cli/introduction)
