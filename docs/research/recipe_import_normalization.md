# Recipe Import Normalization Report (Issue #65 — Step 5)

> [!NOTE]
> This document summarizes the implementation and verification of the validation and normalization layer for **Portable Bread Lab Recipe Documents**, sitting directly above the existing `api.recipes.upsert()` persistence boundary.

---

## 1. Implementation Summary

The validation and normalization functions were implemented in a new pure utility module:
* **Module File**: [`artifacts/sourdough/lib/recipeImport.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/recipeImport.ts)
* **Unit Test File**: [`artifacts/sourdough/lib/__tests__/recipeImport.test.ts`](file:///E:/Bread-Lab/artifacts/sourdough/lib/__tests__/recipeImport.test.ts)

### **Key Exported Functions**

1. **`validatePortableRecipe(doc: unknown): ValidationResult`**:
   * Pure validation function that returns `{ valid: boolean, errors: string[] }`.
   * Enforces hard failures for malformed documents while respecting soft tolerances.

2. **`normalizePortableRecipe(doc: PortableRecipe, options: RuntimeImportOptions)`**:
   * Pure normalization function that transforms a valid portable recipe document into the exact body structure expected by `api.recipes.upsert()`.
   * Creates a fresh object without mutating the input portable document.
   * Delegates metric calculations to `calculateRecipeMetrics()`.
   * Attaches runtime metadata (`id`, `deviceId`, `userId`).

3. **`parseYieldValue(rawYield?: string | null)`**:
   * Parses yield input into a clean yield string and integer `yield_value`, safely defaulting missing, empty, or non-numeric yields to `"1"` (`yield_value = 1`).

---

## 2. Contract Mapping Table

| Portable Document Field | Normalization Transformation | `api.recipes.upsert()` Body Field | Notes / Rationale |
| :--- | :--- | :--- | :--- |
| **`schemaVersion`** | Validated as `"1.0"` | *(not sent to persistence)* | Contract specification version |
| **`name`** | Trimmed string | `name: string` | Core recipe title |
| **`overview`** | Trimmed string or `null` | `overview: string \| null` | Short description / baker's notes |
| **`yieldValue`** | Parsed via `parseYieldValue()` | `yieldValue: string`, `yield_value: number` | Defaults to `"1"` / `1` if missing or non-numeric |
| **`versionLabel`** | Trimmed string or `"v1.0"` | `versionLabel: string` | Culinary formula revision |
| **`phases`** | Normalizes array in explicit document order | `phases: RecipePhaseConfig[]` | Preserves custom display names; resolves alias keys |
| **`phase[].key`** | Validated against `PHASE_DEFINITIONS` & aliases | `key: string` | Canonical phase identity (`toasting_flour`, `ambient_proofing`, etc.) |
| **`phase[].name`** | Preserves custom string; defaults to `PHASE_DEFINITIONS` name | `name: string` | Baker-facing display label |
| **`ingredients` / `instructions`** | Fresh ID generated per line | `CheckableLine[]` | Preserves `text`, `is_checked`, and `sort_order` |
| *(runtime option)* **`id`** | Provided or `crypto.randomUUID()` | `id: string` | Primary key required by `api.recipes.upsert()` |
| *(runtime option)* **`deviceId`** | Supplied via `RuntimeImportOptions` | `deviceId: string` | Target device token |
| *(runtime option)* **`userId`** | Supplied via `RuntimeImportOptions` | `userId: string \| null` | Authenticated account token |
| *(derived)* | Delegated to `calculateRecipeMetrics()` | `total_flour_g: number` | Total flour mass (e.g. `683`) |
| *(derived)* | Delegated to `calculateRecipeMetrics()` | `hydration_pct: number` | Numeric hydration percentage (e.g. `166`) |
| *(derived)* | Default set to `null` | `parentRecipeId: null` | Decoupled from donor lineage |
| *(derived)* | Default set to `false` | `isArchived: false` | Active imported recipe state |

---

## 3. Validation & Soft Normalization Behavior

### **Hard Failures (Rejected)**
* Document is not a JSON object.
* Missing or non-string `schemaVersion` (or version $\neq$ `"1.0"`).
* Missing or whitespace-only recipe `name`.
* Missing or empty `phases` array.
* Unknown phase `key` (key not found in `PHASE_DEFINITIONS` or `PHASE_KEY_ALIASES`).
* Non-array `ingredients` or `instructions`.
* Non-object ingredient/instruction lines or lines missing string `text`.

### **Soft Tolerances (Accepted & Normalized)**
* Missing `overview` $\rightarrow$ set to `null`.
* Missing/empty/non-numeric `yieldValue` $\rightarrow$ set to `"1"` (`yield_value = 1`) as application compatibility default.
* Missing `versionLabel` $\rightarrow$ set to `"v1.0"`.
* Custom phase `name` $\rightarrow$ preserved as baker-facing display label if phase `key` is valid.
* Omitted phase `name` $\rightarrow$ defaulted to canonical `PHASE_DEFINITIONS` name for that `key`.
* Extra top-level JSON fields $\rightarrow$ allowed and ignored during normalization.

---

## 4. Key Investigation Findings & Code Evidence

1. **Yield Behavior**:
   * Code analysis (`YieldPill.tsx`, `recipeStorage.ts`, `RecipeDeck.tsx`) confirmed that when bakers leave yield unedited, UI layers display `"1"` (`master.yieldValue || "1"`), while storage converts empty values to `yield_value = 0` in SQL.
   * On import, setting missing/non-numeric yields to `"1"` (`yield_value = 1`) provides a safe, non-`NaN` compatibility default.

2. **Phase Key vs. Display Name**:
   * `phase.key` represents system identity (`toasting_flour`, `ambient_proofing`, `the_bake`).
   * `phase.name` represents the baker-facing display label rendered in UI components (`PhaseCard`, `RecipeRunner`, `RecipeHtml`).
   * Custom names (e.g. `{"key": "incorporating", "name": "Slap it all together"}`) are preserved for display in Recipe Runner.
   * Unknown phase keys are hard-rejected (no fuzzy matching or AI mapping).

3. **Phase Order Preservation**:
   * Explicit phase array ordering in the portable document represents the baker's intended process sequence. Normalization preserves document order without re-sorting.

4. **Recipe Database ID Generation**:
   * Code analysis confirmed `api.recipes.upsert()` requires `body.id` to be passed by the caller.
   * `normalizePortableRecipe()` accepts `options.id` or generates a local ID (`crypto.randomUUID()`) when constructing the upsert payload.

5. **CheckableLine IDs**:
   * CheckableLine IDs (`ing-xxx`, `ins-yyy`) are local React keys separate from the database `id` or phase `key`.
   * Fresh local IDs are generated during normalization while preserving exact line `text`, `sort_order`, and `is_checked` state.

6. **Metric Delegation**:
   * Normalization delegates directly to `calculateRecipeMetrics(phases)` without reinterpreting formulas.
   * Golden Cran-Ban fixture produces numeric `total_flour_g: 683` and `hydration_pct: 166`.

---

## 5. Test Verification Results

All 10 Jest test suites (82 unit tests) passed 100%:

```
PASS  lib/__tests__/recipeImport.test.ts (3.418 s)
  recipeImport Module
    Golden Fixture Normalization Test
      √ normalizes the canonical Cran-Ban Cinnamon Rolls recipe without semantic loss (41 ms)
    Phase Order Preservation
      √ strictly preserves the explicit phase order from the portable document without sorting (1 ms)
    Phase Key vs Display Name Strategy
      √ preserves custom display names when supplied
      √ defaults phase name from PHASE_DEFINITIONS when omitted in portable document (1 ms)
      √ rejects unknown phase keys without fuzzy matching (1 ms)
    Yield Normalization Behavior
      √ normalizes missing or empty yieldValue to '1' and yield_value: 1 (1 ms)
      √ parses valid numeric yield strings
      √ safely handles non-numeric yield strings without producing NaN (1 ms)
    CheckableLine ID Strategy
      √ generates fresh local IDs for lines while preserving text, sort order, and check state (1 ms)
    Hard Validation Rejections
      √ rejects non-object documents (1 ms)
      √ rejects missing or unsupported schemaVersion (1 ms)
      √ rejects missing or empty recipe name (1 ms)
      √ rejects missing or empty phases array (1 ms)
      √ rejects malformed ingredients or instructions (1 ms)

Test Suites: 10 passed, 10 total
Tests:       82 passed, 82 total
Snapshots:   0 total
Time:        33.705 s
```

---

## 6. Immutable Production & Guardrails Confirmation

* **`api.recipes.upsert()`**: **NOT MODIFIED**
* **`calculateRecipeMetrics()`**: **NOT MODIFIED**
* **`PHASE_DEFINITIONS`**: **NOT MODIFIED**
* **Database / Supabase Schema**: **NOT MODIFIED**
* **Golden Cran-Ban Fixture (`C:\Users\LRLNH\Downloads\Cran-Ban_Cinnamon_Rolls.recipe_data.json`)**: **NOT MODIFIED**
