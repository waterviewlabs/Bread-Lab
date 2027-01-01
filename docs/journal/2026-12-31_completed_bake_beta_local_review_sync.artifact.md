# Session: Completed Bake Beta Local-First Review and Sync

**Date:** 2026-12-31
**Stage:** Version 2.7.3 beta work, recorded retrospectively.

## Problem

Authenticated Diagnostic review previously depended on a remote History record and a successful cloud write. A bake already available in local History could therefore remain unreviewable offline or when its remote archive had not arrived. A subsequent remote History response could also regress a newer local review. The beta-2 follow-up identified a separate merge risk: a foreign flat-cache bake with the same ID could override the current owner's remote record.

## Root Cause

The authenticated review path placed remote persistence ahead of the local review transaction and slot release. History merging used remote data even when the owner-scoped local record held a reviewed outcome. In `components/log/log.tsx`, the beta merge looked up local records by bake ID before filtering them to the current owner.

## Change

`updateBakeOutcomeInHistory()` validates the owner-scoped completed bake, writes its outcome and reviewed status locally, verifies the local readback, and then releases only its matching Runner slot. Authenticated review records retain a durable `reviewSyncPending` marker. `syncPendingBakeReviews()` retries those records through the existing upsert path; a failed or missing remote record does not block the local review or slot release. It clears the marker only when the stored record still matches the uploaded snapshot, so an older in-flight upload cannot mark a newer review synchronized. History merging preserves a locally reviewed record while remote responses catch up. The beta-2 correction filters local History candidates by current owner before ID matching, including flat-cache collisions. Anonymous review continues to use the same local transaction without cloud sync.

## Verification

The prior local-first implementation run passed 10 focused Jest suites and 47 tests, covering review persistence, retry ordering, History merging, Runner slots, and Bench/Recipe Runner lifecycle paths. The beta-2 follow-up ran `pnpm.cmd exec jest --runInBand --silent components/log/__tests__/historyReviewMerge.test.tsx components/log/__tests__/historySeededLoad.test.tsx` from `artifacts/sourdough`: 2 suites and 4 tests passed, including a foreign flat-cache record colliding with the current owner's remote bake ID. `git diff --check` passed for that correction. Those are previously observed results; no tests were rerun for this journal entry. The earlier project-wide TypeScript check failed on its existing diagnostics; it was not rerun for beta-2.

The two-identity, same-ID device acceptance test remains unverified. The emulator was inspected, but no reversible fixture was seeded and no account switch was performed. Cloud retry is exercised by local tests; live reconnection and cross-device conflict ordering remain unverified. This beta stage builds on [Completed Bake Alpha Record and Slot Integrity](2026-12-31_completed_bake_alpha_record_slot_integrity.artifact.md) without changing the two-slot product rule.
