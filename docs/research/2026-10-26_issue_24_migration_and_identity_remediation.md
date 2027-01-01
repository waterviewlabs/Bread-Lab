# Session Journal: Issue #24 — Migration Identity, Ownership Isolation & Data Preservation

**Date:** October 26, 2026 (continued November 13–14, 2026)  
**Repository branch:** `the-bakers-bench`  
**Status:** Issue #24 OPEN — focused transition tests and baker-run device flows have passed; complete persisted-data accounting, recovery, and account-cycle acceptance remain unverified.

The October 26 sections below record the original remediation. The November 14 continuation and current priorities follow in Section 4. A passing sub-issue or suite does not close [Issue #24](https://github.com/waterviewbh/Bread-Lab/issues/24).

## 1. Problem
During account switching, sign-out, and migration flows in Bread Lab, several critical data integrity and isolation risks were identified:
1. **Cross-Account Data Contamination:** Operational storage keys (`bread_lab_recipes_v1`, `bread_lab_bake_history_v1`, etc.) were global/shared device-level keys. Departing account data could leak or be incorrectly purged/retained.
2. **False Transition Blocking:** Account transitions were blocked by an accounting defect where unresolved migration counts were computed against total local inventory rather than eligible migration records.
3. **Unverified Recovery / Swallowed Errors:** Authentication sign-out and credential clearing failures were occasionally swallowed or reported as successful without verifying actual credential removal on disk.
4. **Stale Session Owner Inference:** `resolveAndVerifyOwner()` in `lib/api.ts` could infer cloud record ownership from a persisted Supabase session when callers omitted explicit application ownership.
5. **Wholesale Tombstone Migration:** Deletion tombstones were moved wholesale between identities without verifying per-entry ownership.

## 2. Root-Cause Analysis
- **Global Operational Keys without Partitioning:** Operational storage was not account-scoped; logout cleanup retained foreign/unknown records rather than isolating them securely.
- **Denominator Defect in Migration Accounting:** `migrate.ts` calculated `totalLocal - ok - failed`, mislabeling unattempted/excluded foreign records as unresolved migration failures.
- **Unverified Credential Removal:** `clearAuth()` caught errors and returned without reading back AsyncStorage to confirm keys were gone.
- **Stale Session Inference:** Omitting `bodyUserId` in API upserts fell back to the active Supabase session user ID.

## 3. Original October 26 Solutions Implemented
### 3.1 Non-Mutating Pre-Validation & Storage Safety
- Implemented `validateOperationalData()` in `storageUtils.ts` to perform fail-closed checks on operational reads, JSON syntax, array shapes, and ownership before any destructive mutation (`clearOperationalData`).

### 3.2 Account-Scoped Ownership-Aware Quarantine
- Implemented `quarantineOperationalData()` and `restoreOperationalData()` in `storageUtils.ts`. Every record is dynamically partitioned by its verified `userId` / `user_id` into account-scoped quarantine buckets (`bread_lab_quarantine_<ownerId>`) or `bread_lab_quarantine_unknown`, preserving foreign and unknown-owner records without cross-account leakage.

### 3.3 Corrected Migration Accounting
- Updated `migrateLocalDataToAccount()` in `migrate.ts` to calculate unresolved counts strictly against the eligible migration population (`toMigrate.length - ok - failed`), tracking excluded records separately.

### 3.4 Fail-Closed Sign-Out Recovery & Verification
- Updated `clearAuth()` in `lib/auth.ts` to verify credential absence post-removal.
- Updated `executeFailClosedRecovery()` in `AuthModal.tsx` to require both `remoteSignout && localClear` before invoking `onAuthChange(null)`.

### 3.5 Explicit Cloud Ownership
- Updated `resolveAndVerifyOwner()` in `lib/api.ts` to prohibit silent owner inference from persisted sessions when explicit application ownership is omitted, while preserving offline device-scoped anonymous saves.

### 3.6 Automated Test Suite Baseline
- 60/60 automated unit and integration tests passing (`apiOwnership.test.ts` and `bulletproofImport.test.ts`), covering empty vs. malformed storage, ownership isolation, account-scoped quarantine, restoration idempotency, and recovery failure paths.

## 4. November 13–14 Continuation

### Problem

The October baseline did not establish Issue #24's full acceptance contract. The canonical issue requires every persisted item and pending operation to have a verified disposition across NLA import, deliberate discard, cancel, authenticated sign-out, account switching through NLA, and failure/retry. A historical November 7 audit identified possible gaps in scoped keys, Candidates and promotion lineage, Feed lifecycle, tombstones, and recovery; each must be checked against current source before being called a current defect. [Issue #88](https://github.com/waterviewbh/Bread-Lab/issues/88) (operational lifecycle findings) and [Issue #90](https://github.com/waterviewbh/Bread-Lab/issues/90) (storage inventory and workspace scoping) are both open prerequisites.

### Root Cause

The focused failures and device observations had different causes, recorded individually in the [Bug Tracker](../bug_tracker.md): an unauthorized discard test fixture (BT-001), cleanup validation reading keys other than the keys being cleared (BT-002), retained LabHub chart state after a workspace change (BT-003), a Pressable event passed as identification input (BT-004), network errors presented as bad credentials (BT-005), a saved NLA snapshot accepted without rereading live data after preparation (BT-006), premature remote persistence and ownerless restoration of an unstarted bake (BT-007), and missing coordinator refusal of direct account-to-account input (BT-008). The earlier chart screenshot alone did not prove persisted account data in NLA; the Supabase row that blocked sign-out was historical and was not independently traced to the fresh-bake fix.

### Change

- Issue 1A moved the NLA choice behind coordinator readiness preflight, before destination authentication or local mutation. Import cleanup depends on verified import results; the choice is bound to an NLA inventory snapshot and the live keys are checked again before cleanup and credential activation.
- Cleanup preflight now validates the legacy keys it actually mutates. Tests assert zero mutation when malformed, unreadable, unknown-owner, or pending-deletion state is rejected, while preserving foreign-owned records.
- The NLA discard button passes no React Native press event into identification. Offline sign-in errors now describe connection failure without suggesting incorrect credentials. The active-work explanation names the counted Feed or Bake.
- LabHub clears account chart state on workspace change, ignores stale asynchronous loads, and publishes empty history when the NLA key is absent.
- Fresh unstarted bakes remain local and are not restored from remote storage as active work; remote restoration requires a phase-started record and an explicit matching owner. The coordinator refuses direct authenticated A-to-B calls before readiness or mutation. Issue #94's broader bake lifecycle was subsequently closed; this journal does not reopen it.

### Verification and limits

- The recorded combined Issue #24 transition command passed **11 Jest suites and 200 tests** after one Active Feed integration test timeout was raised to 15 seconds. Focused cleanup, workspace-change, ownership, bake, and coordinator runs and their exact commands/counts are in BT-001 through BT-008. The most recent TypeScript check, `pnpm.cmd exec tsc --noEmit --pretty false`, reported **172 project diagnostics**; that count is not a clean type-check gate.
- Baker-run device tests observed: Import brought eligible NLA recipe data into Luke's account while prior records remained visible; Proceed Without Importing did not bring NLA-002 into Padme's account; offline pending recipe deletion blocked sign-out; Cancel retained NLA-003 after Metro reload; failed offline Import retained NLA recipes and an active Feed after reconnect and reload; active NLA Feed did not appear in the authenticated account or after returning to NLA; a fresh unstarted bake stayed absent after reset/reload and sign-out succeeded without a new Supabase row. Initial NLA analytics retest showed no account-associated Feed charts.
- These are UI, console, and Supabase-console observations, not full storage snapshots or database queries. Exact remote deletion confirmation before sign-out, BT-003 fresh launch/refocus, BT-006 interruption during upload, full A → NLA → B → NLA → A continuity, and retry without restart remain unverified. The historical 60/60 baseline in Section 3 must not be read as the current total or as Issue #24 closure.
- No Maestro E2E run is planned in this pass. The baker is the emulator tester. Any future Maestro run still requires explicit execution authorization and separate starting-screen confirmation under the project map.

## 5. Upstream-First OKR Action Plan

| Priority | Objective | Key results (proof of completion) | Action items |
| --- | --- | --- | --- |
| 1 | Account for every persisted item before an identity change. | Every Issue #88 category and physical key or non-key store has verified ownership and a disposition for Import, Proceed Without Importing, Cancel, sign-out, and recovery; unknown or unreadable state blocks. | Reconcile the Issue #88 register with Issue #90's workspace rules and current readers/writers. Include Candidates and promotion lineage, recipes, bakes, feeds, active work, all three deletion queues, ID maps, migration markers, quarantine, staged shares, and auth/session state. Create one per-store disposition matrix. |
| 2 | Make readiness the single transition authority. | Every sign-in, sign-out, modal close, and back path uses the same preflight; no identity or storage mutation precedes a required choice or proceeds with unresolved work. | Trace production entry points. Test candidate-only choice, pending deletion, unknown ownership, failed reads, cancel, and direct A-to-B refusal; correct confirmed bypasses at their contract owner. |
| 3 | Verify destination persistence before source cleanup. | Eligible records arrive with correct owner, stable IDs, relationships, and lineage before NLA source removal. Deliberate no-import uploads nothing and clears only eligible NLA data. | Audit each category's write/read-back/cleanup path, especially Candidates, promotion, scoped stores, and tombstones. Test partial upload, duplicate IDs, failed verification, and cleanup failure. |
| 4 | Preserve account continuity and isolation. | Sign-out reconciles account-owned pending work, performs verified Supabase sign-out, and leaves NLA free of departing account data. A → NLA → B → NLA → A restores each account without duplication or cross-account visibility. | Verify remote persistence, session termination, all category boundaries, and scoped-key cleanup on both account legs. |
| 5 | Recover safely without restarting. | Any failed or interrupted transition retains its source workspace and can retry in the running app without duplicate upload, lost deletion intent, or ID-map drift. | Inject remote write, read-back, local cleanup, and sign-out failures. Confirm an offline recipe deletion is absent remotely before reconnection permits sign-out; test interruption and retry. |
| 6 | Close Issue #24 with reproducible evidence. | Every canonical acceptance criterion has automated or baker-run device proof and recorded branch/commit context, with remaining limits stated. | Run focused production-path tests after fixes; have the baker check account cycle, interrupted import, and fresh NLA refocus/launch; review relevant TypeScript diagnostics and the final issue checklist. |

**Immediate next work product:** the Issue #88/#90-to-#24 per-store disposition matrix, checked against current production storage paths. Do not infer that every historical audit finding is still present. Do not close parent Issue #24 from passing sub-issue tests or the current device observations.

