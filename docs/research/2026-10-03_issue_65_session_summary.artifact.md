# Working Notes: Recipe Import Contract, Web Extraction & Baker Review (Issue #65 Steps 3–8C)
**Date**: 2026-10-04
**Initiative Status**: Ongoing / Testing in Progress
**GitHub Issue**: #65 ("Recipe Import Architecture, Web Extraction & Baker Review Boundary")

---

## 1. Problem
To support importing recipes into Bread Lab without manual transcription, the application required a well-defined, privacy-preserving, and testable import pipeline.
Specifically:
- External recipes (e.g. Cran-Ban Cinnamon Rolls) lack database primary keys (`id`), target device identifiers (`deviceId`), user account tokens (`userId`), and calculated metric columns (`total_flour_g`, `hydration_pct`).
- The application needed a formal boundary contract separating pure culinary recipe content from receiving-application persistence metadata and derived metrics.
- The system required a privacy-focused acquisition threat model for receiving shared URLs/text via Android Share Intents (`ACTION_SEND`) without accidentally retaining or transmitting private email or message contents.
- Web extraction (Schema.org JSON-LD and Microdata) needed to extract candidate recipes without fake phase precision or arbitrary AI guesses.
- The app needed an explicit **Baker Review Boundary** (`BakerReviewModal`) where unverified candidates are reviewed, unclassified staging lines are mapped into Bread Lab's 19 canonical phases by human culinary judgment, validated, and explicitly confirmed before reaching `api.recipes.upsert()`.

---

## 2. Root Cause
1. **Implicit Persistence Boundary**: The existing persistence API (`api.recipes.upsert`) expected caller-supplied runtime identifiers and calculated metrics, but lacked an upstream validation and normalization layer designed for external portable documents.
2. **Conflation of Identifiers**: CheckableLine IDs (`ing-xxx`, `ins-yyy`) were being confused with cross-device global identity rather than local UI list keys.
3. **Lack of Privacy Lifecycle**: Without a 3-tier data lifecycle (Transient Acquisition $\rightarrow$ Staged Review $\rightarrow$ Persisted Recipe), sharing arbitrary text or URLs via Android Share Intents could risk retaining unreviewed email or messaging payloads.
4. **Phase Vocabulary Mismatch**: External web recipes do not use Bread Lab's 19 canonical phase keys (`PHASE_DEFINITIONS`). Automatically guessing phases produces trustworthy-looking but semantically incorrect recipes.

---

## 3. Change

### Step 3: Manual Persistence Round Trip Experiment ([`artifacts/cran_ban_recipe_persistence_experiment.md`](file:///E:/Bread-Lab/artifacts/cran_ban_recipe_persistence_experiment.md))
- Executed a manual persistence test passing the golden Cran-Ban Cinnamon Rolls fixture (`C:\Users\LRLNH\Downloads\Cran-Ban_Cinnamon_Rolls.recipe_data.json`) through `api.recipes.upsert()` to Supabase PostgreSQL.
- Confirmed that Supabase JSONB storage (`recipe_data`) and `rowToApiRecipe()` reconstruct the rich structured recipe without semantic loss or schema changes.

### Step 4: Portable Recipe Import Contract ([`artifacts/recipe_import_contract.md`](file:///E:/Bread-Lab/artifacts/recipe_import_contract.md))
- Defined the formal portable recipe document specification (`schemaVersion: "1.0"`).
- Established a 17-field Classification Matrix categorizing attributes into Portable Content, Portable Metadata, Generated on Import, Derived Data, or Persistence-Only.
- Clarified that `phase.key` is system identity (`PHASE_DEFINITIONS`), `phase.name` is baker-facing display label, and CheckableLine IDs are local React runtime keys.

### Step 5: Pure Validation & Normalization Layer ([`recipeImport.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/recipeImport.ts))
- Created pure utility functions in `artifacts/sourdough/lib/recipeImport.ts`:
  - `validatePortableRecipe(doc)`: Enforces hard failures while allowing soft tolerances and `UNCLASSIFIED_STAGING_KEY` phases.
  - `normalizePortableRecipe(doc, runtimeOptions)`: Transforms a valid portable document into the exact `api.recipes.upsert()` payload, generating fresh local CheckableLine IDs, parsing yield value, preserving document phase order, and delegating metric calculations to `calculateRecipeMetrics()`.

### Step 6: End-to-End Import Proof ([`recipeImportE2E.test.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/__tests__/recipeImportE2E.test.ts))
- Implemented E2E proof test suite executing the complete pipeline:
  $$\text{Portable JSON} \xrightarrow{\text{validate}} \text{Portable Doc} \xrightarrow{\text{normalize}} \text{Upsert Body} \xrightarrow{\text{api.recipes.upsert}} \text{Supabase DB} \xrightarrow{\text{api.recipes.list}} \text{ApiRecipe} \xrightarrow{\text{Verify}} \text{api.recipes.delete}$$

### Step 7: Privacy-Focused Share Acquisition Investigation ([`artifacts/recipe_import_acquisition_investigation.md`](file:///E:/Bread-Lab/artifacts/recipe_import_acquisition_investigation.md))
- Documented Android `ACTION_SEND` intent capabilities and established the Dual Safety Principles.

### Step 8A: Platform Share Intent Reception Proof
- Added `android.intentFilters` in `app.config.js` and synchronized `AndroidManifest.xml` for `ACTION_SEND`.
- Built `transientSharePayload.ts`, `useTransientShareIntent.ts`, and `TransientShareBanner.tsx`.

### Step 8B: Web Recipe Extraction Investigation & Proof
- Built pure `sourdough/lib/recipeExtractor.ts` (JSON-LD, Microdata, text fallback) and `sourdough/lib/webAcquisition.ts` (SSRF checks, timeouts, size caps, credential isolation).
- Extracted unphased content into `unclassified_import_staging` without altering `PHASE_DEFINITIONS`.

### Step 8C: Baker Review Screen & Persistence Flow
- Built `sourdough/components/recipe/BakerReviewModal.tsx` as an explicit **Unverified Import** boundary.
- Renders transient source URL provenance without polluting recipe `overview` or `versionLabel` fields.
- Highlights unclassified staging phase with "Classify into Canonical Phase" button.
- Enforces explicit state clearing (`TransientSharePayload` and `StagedRecipeReview`) on discard/save.
- Enforces strict persistence boundary validation before `api.recipes.upsert()`.

### Step 8D: Candidate Review — Maestro Proof of Life & Phase Removal Preservation
- **Deterministic Test Candidate Fixture** ([`testCandidateFixture.ts`](file:///E:/Bread-Lab/artifacts/sourdough/constants/testCandidateFixture.ts)): Created `DETERMINISTIC_TEST_CANDIDATE` containing 2 canonical phases (`levain`, `main_dough`) and 1 unassigned phase (`UNCLASSIFIED_STAGING_KEY` / `"Unassigned Material"`). 100% in-memory; independent of network, scraping, ACTION_SEND, or database persistence.
- **Phase Removal Content Preservation** ([`BakerReviewModal.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/recipe/BakerReviewModal.tsx)): Updated `handleRemovePhase` so removing a canonical phase transfers **both** its `ingredients` AND `instructions` into `UNCLASSIFIED_STAGING_KEY` ("Unassigned Material") rather than destroying them.
- **Active Screen Component Wiring** ([`labHub.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/lab/labHub.tsx) & [`RecipeBuilderListView.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/recipe/RecipeBuilderListView.tsx)): Connected `handleLoadTestCandidateFixture` and `<BakerReviewModal>` in `<LabHub>`, rendering a amber `Test Candidate` button (`testID="load-test-candidate-btn"`).
- **Fast RNTL / Jest Unit Test Coverage** ([`BakerReviewModal.test.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/recipe/__tests__/BakerReviewModal.test.tsx)): Added test 6 verifying ingredient + instruction transfer upon phase removal.
- **Maestro E2E Proof Flow** ([`candidate_review_proof_of_life.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_review_proof_of_life.yaml)): Implemented an 18-step E2E flow using `scrollUntilVisible` to navigate top-to-bottom, remove `Main Dough Mix`, and verify both transferred ingredient (`"800g unbleached bread flour"`) and instruction (`"Autolyse flour and water for 45 minutes."`) appear under `"Unassigned Material"`.

### Step 8E: Candidate Inbox on Landing Page Workbench
- **Landing Page Workbench Candidates Section** ([`app/index.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/app/index.tsx)): Added a **Candidates** section to `WelcomeHub` on the landing page rendering Candidate Cards with title, status badge `Candidate`, and `Review` button (`testID="review-candidate-btn"`).
- **Encapsulated Candidate Controller** ([`CandidateReviewController.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/recipe/CandidateReviewController.tsx)): Created a clean container component encapsulating `BakerReviewModal`, validation, normalization, and persistence internals so the landing page (`index.tsx`) remains decoupled from recipe persistence machinery.
- **Fast RNTL / Jest Test Coverage** ([`app/__tests__/index.test.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/app/__tests__/index.test.tsx)): Created unit tests verifying Candidates section rendering, `Candidate` status badge display, and modal launch upon tapping `Review`.
- **Focused Maestro Walkthrough** ([`candidate_inbox_landing.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_inbox_landing.yaml)): Created an 8-step Maestro walkthrough verifying the Landing Page $\rightarrow$ Candidate Review seam directly on the workbench.

### Step 8F: Terminology Refinement & Candidate Phase Alias Resolution
- **Wording Cleanup**:
  - `Candidate • Unverified` $\rightarrow$ `Candidate`
  - `1 Unverified` badge $\rightarrow$ `1 Candidate` badge
  - `Baker Review (Unverified Import)` $\rightarrow$ `Candidate Review`
  - Removed redundant "unverified" / "draft" qualifiers from warning badges: `Candidate — Review fields & assign phases before committing as a Recipe.`
  - `Assign to Bread Lab canonical phase:` $\rightarrow$ `Assign to Bread Lab phase:`
  - `Classify into Canonical Phase` $\rightarrow$ `Assign to Phase`
  - `Add Canonical Phase` $\rightarrow$ `Add Phase`
  - `Unclassified Import Staging` / `Unclassified Material` $\rightarrow$ `Unassigned Material`
- **Conservative Phase Alias Resolution** ([`recipeImport.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/recipeImport.ts)):
  - Added conservative aliases: `levain` $\rightarrow$ `building_levain`, `main_dough` $\rightarrow$ `incorporating`.
  - Updated validation error text: `Must be a phase key.` (removed "canonical").
- **Persistence UUID Generation** ([`recipeImport.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/recipeImport.ts) & [`CandidateReviewController.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/recipe/CandidateReviewController.tsx)):
  - Implemented `generateUuid()` generating pure 36-character UUID v4 strings for Supabase PostgreSQL primary key compatibility.

---

## 4. Verification

### Jest Unit & Integration Test Suite
Executed `npx jest --watchAll=false` across `artifacts/sourdough`:

```text
PASS  lib/__tests__/recipeExtractor.test.ts
PASS  lib/__tests__/validationHarness.test.ts
PASS  hooks/__tests__/useActiveBakeTimer.test.ts
PASS  lib/__tests__/bulkFermentEngine.test.ts
PASS  hooks/__tests__/useBulkFermentTimer.test.ts
PASS  lib/__tests__/recipeMigration.test.ts
PASS  lib/__tests__/webAcquisition.test.ts
PASS  lib/__tests__/transientSharePayload.test.ts
PASS  lib/__tests__/recipeUtils.test.ts
PASS  lib/__tests__/recipeImport.test.ts
PASS  lib/__tests__/recipeImportE2E.test.ts
PASS  components/recipe/__tests__/RecipePickerModal.test.tsx
PASS  components/recipe/__tests__/PhaseCard.test.tsx
PASS  components/recipe/__tests__/BakerReviewModal.test.tsx (6.041 s)
PASS  app/__tests__/index.test.tsx (6.748 s)
PASS  components/bench/__tests__/ActiveBakeSection.test.tsx (7.813 s)

Test Suites: 16 passed, 16 total
Tests:       114 passed, 114 total
Snapshots:   0 total
Time:        9.575 s
Ran all test suites.
```

### Maestro E2E Walkthroughs (Pixel 9 Pro Emulator)
1. **Candidate Review Proof-of-Life** ([`candidate_review_proof_of_life.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_review_proof_of_life.yaml)): **18/18 PASSED (100%)**
2. **Landing Page Candidate Inbox** ([`candidate_inbox_landing.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_inbox_landing.yaml)): **8/8 PASSED (100%)**



### Maestro E2E Flow Execution (Pixel 9 Pro Emulator)
Executed `maestro test maestro/flows/candidate_review_proof_of_life.yaml`:

```text
Running on Pixel_9_Pro

  > Flow: candidate_review_proof_of_life

    [PASS]   Run flow when "Baker Review (Unverified Import)" is visible
    [PASS]   Tap on id: load-test-candidate-btn
    [PASS]   Wait for animation to end
    [PASS]   Assert that id: baker-review-modal is visible
    [PASS]   Assert that "Baker Review (Unverified Import)" is visible
    [PASS]   Assert that "San Francisco Sourdough Test Fixture" is visible
    [PASS]   Assert that "Main Dough Mix" is visible
    [PASS]   Take screenshot candidate_initial
    [PASS]   Scrolling DOWN until "Unassigned Material" is visible
    [PASS]   Assert that "Unassigned Material" is visible
### Step 8G: Strict Candidate Commit Boundary & Recipe Persistence Protection
- **Commit Validation Function** ([`recipeImport.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/recipeImport.ts)):
  Implemented `validateRecipeForCommit(doc)` enforcing that committing a Candidate as a Recipe requires all material to be assigned to legitimate phases.
- **UI Dialog Refinement** ([`BakerReviewModal.tsx`](file:///E:/Bread-Lab/artifacts/sourdough/components/recipe/BakerReviewModal.tsx)):
  Removed `"Save Unassigned"` button. Attempting to save a Candidate with Unassigned Material presents a single-choice alert requiring phase assignment:
  - **Message**: `"Some recipe content remains in Unassigned Material. Please assign all ingredients and instructions to phases before committing as a Recipe."`
  - **Button**: `"Assign to Phase"` (`onPress: () => setShowPhasePicker(true)`).
- **New Maestro E2E Walkthrough** ([`candidate_commit_unassigned_blocked.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_commit_unassigned_blocked.yaml)):
  Created a 16-step Maestro walkthrough verifying that tapping Save on an unassigned Candidate triggers the `Unassigned Material Warning`, presents only `Assign to Phase`, and opens the Phase Picker.

---

## 4. Verification

### Jest Unit & Integration Test Suite
Executed `npx jest --watchAll=false` across `artifacts/sourdough`:

```text
PASS  lib/__tests__/recipeExtractor.test.ts
PASS  lib/__tests__/validationHarness.test.ts
PASS  hooks/__tests__/useActiveBakeTimer.test.ts
PASS  lib/__tests__/bulkFermentEngine.test.ts
PASS  hooks/__tests__/useBulkFermentTimer.test.ts
PASS  lib/__tests__/webAcquisition.test.ts
PASS  lib/__tests__/transientSharePayload.test.ts
PASS  lib/__tests__/recipeUtils.test.ts
PASS  lib/__tests__/recipeMigration.test.ts
PASS  lib/__tests__/recipeImport.test.ts
PASS  lib/__tests__/recipeImportE2E.test.ts
PASS  components/recipe/__tests__/RecipePickerModal.test.tsx
PASS  components/recipe/__tests__/PhaseCard.test.tsx
PASS  components/recipe/__tests__/BakerReviewModal.test.tsx
PASS  app/__tests__/index.test.tsx
PASS  components/bench/__tests__/ActiveBakeSection.test.tsx

Test Suites: 16 passed, 16 total
Tests:       117 passed, 117 total
Snapshots:   0 total
Time:        10.232 s
Ran all test suites.
```

### Maestro E2E Walkthroughs (Pixel 9 Pro Emulator)
1. **Candidate Review Proof-of-Life** ([`candidate_review_proof_of_life.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_review_proof_of_life.yaml)): **18/18 PASSED (100%)**
2. **Landing Page Candidate Inbox** ([`candidate_inbox_landing.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_inbox_landing.yaml)): **8/8 PASSED (100%)**
3. **Candidate Commit Unassigned Blocked** ([`candidate_commit_unassigned_blocked.yaml`](file:///E:/Bread-Lab/maestro/flows/candidate_commit_unassigned_blocked.yaml)): **16/16 PASSED (100%)**


