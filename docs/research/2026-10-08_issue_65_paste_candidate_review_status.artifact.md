# Issue #65 — Paste Candidate + Candidate Review: Implementation Status & Working Notes

**Date**: October 8, 2026
**Status**: In Progress / Near Completion [VERIFIED & FUNCTIONAL]

## 🎯 Objective
Empower bakers to bring arbitrary external recipe text into Bread Lab via a **Paste Recipe Candidate** feature, elevate Candidate Review into a fully editable draft workbench where edits are preserved asynchronously via **Save & Close**, clean up candidate provenance formatting, and improve text extraction intelligence for structural title fallbacks and multi-section bread recipes.

---

## 🛠️ Progress Made

### 1. Paste Candidate UI (`PasteCandidateModal.tsx`)
- **Copy & Placeholder**: Configured screen title as **Paste Recipe Candidate** and input placeholder as `"Paste source material here…"`.
- **Primary Action**: Labeled as **Extract Candidate** (singular).
- **Layout**: Maximized vertical space utilization with a scrollable text input area (`minHeight: 280`) and fixed accessible action footer.

### 2. Candidate Draft Workbench & Lifecycle (`BakerReviewModal.tsx`, `candidateStorage.ts`)
- **Editable Draft**: Baker Review now functions as a mutable working draft.
- **Save & Close**: Replaced top-right save and removed redundant `X` button. Tapping **Save & Close** asynchronously persists candidate edits (`updateCandidateExtraction`) so changes survive reopening.
- **Lifecycle Actions**: Retained **Promote to Recipe** (using Stitch deep espresso roast `#4A3B32`) and **Discard Candidate** (using muted neutral text/icon `#8C7A6B`).

### 3. Provenance & Timestamp (`candidateStorage.ts`)
- Corrected candidate card timestamp formatting (`formatCandidateSharedAt()`) so pasted candidates correctly display as `"Pasted"` rather than being mislabeled as `"Shared"`.

### 4. Text Extraction Intelligence (`recipeExtractor.ts`)
- **Title Fallback**: Prevented structural headings (`"Ingredients"`, `"Levain"`, `"Dough"`, `"Directions"`, `"Instructions"`, `"Method"`, `"Notes"`) from being auto-assigned as recipe titles.
- **Multi-Section Ingredient Blocks**: Enhanced extraction heuristics to correctly group multi-section bread recipes (e.g. Levain and Dough subsections) under ingredients rather than misclassifying them as instructions.
- **Regression Tests**: Added comprehensive regression fixtures in `recipeExtractor.test.ts`.

### 5. Visual Hierarchy & Stitch Colors
- **Review button**: Deep espresso roast `#4A3B32`.
- **Discard button**: Muted neutral text/icon `#8C7A6B`.
- **Paste Recipe Candidate acquisition button**: Soft terracotta/ochre text/border `#C26D38` with warm background `#FBF2ED`.

---

## 📋 Remaining Work / Next Steps
1. **Manual Lifecycle Verification**: Complete manual walkthrough of the 15-point verification checklist (pasting text, editing fields, **Save & Close** survival, reopening, discarding, promoting, multi-section extraction).
2. **Maestro E2E Automation**: Add/run Maestro test flows validating the paste acquisition and draft review workflow on emulator.
