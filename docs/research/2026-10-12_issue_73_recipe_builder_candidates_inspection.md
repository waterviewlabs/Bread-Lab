# Issue #73: Pre-Implementation Architecture Inspection — Moving Candidates to Recipe Builder

**Date**: 2026-10-12  
**Status**: Completed (Inspection & Architectural Tracing)

## Objective
Inspect the feasibility and architectural requirements for moving the Candidate section from the landing page (`WelcomeHub`) into **Recipe Builder**, utilizing the two-subcard navigation pattern (**Candidates** vs **Theories**) and parallel-activities functionality established in Recipe Runner.

## Key Findings & Architecture Tracing

1. **Recipe Runner Subcard Pattern**:
   - Implemented via `BakeSelectorTabs.tsx` and managed within `RecipeScreen` (`app/(tabs)/recipe.tsx`).
   - Supports parallel state slots (`[0, 1]`) with instant, non-destructive switching.

2. **Candidate Review Workbench & Persistence**:
   - Encapsulated by `BakerReviewModal` and `CandidateReviewController`.
   - Persistence occurs via `updateCandidateExtraction` in `AsyncStorage` (isolated per user via `getCandidatesKey()`).

3. **Navigation & Route Alignment**:
   - Tracing revealed that the app's primary active route for Recipe Builder is actually accessed via the Lab tab (`app/(tabs)/lab.tsx` rendering `LabHub`), while `app/(tabs)/recipe.tsx` (`RecipeScreen`) is a separate/hidden route (`href: null`).
   - Future consolidation must unify `LabHub` and `RecipeScreen` to ensure uniform subcard presentation.

4. **Navigation-Away Auto-Save Contract**:
   - Implemented an explicit success/failure save result contract (`Promise<boolean>`) via `BakerReviewModalRef` / `CandidateReviewControllerRef`.
   - On navigation away from an open review session, auto-save triggers; success proceeds with navigation, while failure blocks navigation and retains all in-progress edits.
