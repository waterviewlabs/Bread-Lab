# Session: Completed Bake Alpha Record and Slot Integrity

**Date:** 2026-12-31
**Stage:** Version 2.7.3 alpha work, recorded retrospectively.

## Problem

A completed bake could be difficult to review or leave an occupied Runner slot when its local History record was absent, malformed, or differently owned. Reconciliation also needed to distinguish a genuinely stale slot ID from unreadable History. These concerns followed the earlier handoff and two-slot lifecycle decisions recorded in [Completed Bake Handoff and Review Lifecycle](2026-12-22_completed_bake_handoff.artifact.md).

## Root Cause

Runner slots persist bake IDs, while completed bake data lives in owner-scoped History. A slot ID alone does not establish that its History record is valid or belongs to the current workspace. In `loadRunnerSlots()`, the saved slot array and its working copy previously aliased one another, so clearing a stale ID could appear unchanged and fail to persist. Treating malformed History as an empty collection would also turn unreadable data into apparent evidence that a slot is stale.

## Change

`loadRunnerSlots()` validates the owner-scoped History collection before reconciliation. It resolves pending completed records for the current owner, works on a copy of saved slot IDs, and persists changed slots. A genuinely orphaned ID can be cleared and its slot reused; valid active and pending-review IDs remain occupied. Malformed History or invalid slot storage fails closed without automatic cleanup, and reconciliation does not edit History. The shared final-phase handoff continues to write and verify the canonical owner-scoped History record before removing the active payload. `loadReviewHistory()` resolves review candidates by bake ID and owner from local History, independent of whether the History screen was visited.

## Verification

`lib/__tests__/runnerSlotReconciliation.test.ts` covers missing, foreign-owned, flat-only, valid pending, and malformed History, persisted stale-ID cleanup, reuse of a freed slot, and invalid slot storage. Existing bake lifecycle and handoff tests cover the local History transfer and ID preservation. This retrospective entry did not rerun tests, a build, or a device flow; consult the earlier handoff journal for its recorded alpha verification. The later beta review and cloud behavior is documented separately in [Completed Bake Beta Local-First Review and Sync](2026-12-31_completed_bake_beta_local_review_sync.artifact.md).
