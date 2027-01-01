# Issue #41: Supabase RLS Policy Audit & Account Access Remediation — Status & Findings

> [!NOTE]
> **Status**: [OPEN ITEM / PENDING FINAL PRODUCTION DEPLOYMENT APPROVAL]
> **Initiative**: Security hardening, RLS policy reconciliation, and local-first import/sync architecture for Bread Lab.

---

## 1. Findings from Investigations

- **Global Exposure Vulnerability**: An audit of the live Supabase dashboard revealed that personal-data tables (`bake_sessions`, `feed_sessions`, `recipes`, `starter_analytics`, and `users`) had overly permissive RLS policies granting `ALL` operations to the `anon` role with `USING (true) / WITH CHECK (true)`. This allowed any client possessing the public Supabase anon key to read, update, or delete records globally across all users and devices.
- **Repository Schema Divergence**: The repository's `artifacts/sourdough/supabase/schema.sql` was out of sync with the live database, lacking RLS enablement and policy definitions for core user tables.
- **Two-Label Account Model**: The app's authentication mechanism relies on arbitrary first name and starter name labels mapped deterministically to Supabase Auth credentials. While convenient for users, secure isolation requires robust RLS bound to `auth.uid() = user_id`.

---

## 2. Current Status of Ongoing Initiatives

- **Architecture & Design**: Approved in principle. The architecture shifts anonymous usage to 100% local-first (`AsyncStorage`), requiring authentication for cloud sync and enforcing strict RLS ownership (`auth.uid() = user_id`).
- **Bulletproof Import Engine**: Designed a two-pass import engine using typed composite keys (`recipe:id`, `bake:id`, `feed:id`), secure UUID allocation (`crypto.randomUUID()`), persistent AsyncStorage ledgers for idempotency, and complete relationship remapping (`parent_recipe_id`, `recipe_id`).
- **Rerun-Safe Migration**: Prepared an idempotent SQL migration script (`20261009000007_final_production_hardening.sql`) that revokes broad `anon` privileges, grants explicit `authenticated` privileges, and enforces strict RLS.
- **Deployment Status**: Implementation and non-production testing are complete. Production deployment is currently paused pending final review and explicit approval.

---

## 3. Lessons Learned

1. **Public Client Limitations**: Public client requests using the `anon` key cannot securely rely on client-supplied headers (such as `x-device-id`) as an isolation boundary due to header spoofing risks. Local-first anonymous operation is far more secure.
2. **Typed Composite Keys**: When migrating local client records to cloud storage, using typed composite ledger keys prevents cross-table primary key collisions and relational orphan bugs.
3. **Idempotency & Interrupted Retries**: Durable local ledgers tracking imported primary keys are essential for handling network drops and ensuring retry-safe operations without duplicating records.
