# Portable Recipe Import Contract & Boundary Specification

> [!NOTE]
> This document specifies the boundary between a **Portable Bread Lab Recipe Document**, a future application-side validation/normalization layer, and the existing `api.recipes.upsert()` persistence contract.
>
> It is based on source code analysis of `artifacts/sourdough/lib/api.ts`, `artifacts/sourdough/types/recipe.ts`, `artifacts/sourdough/lib/recipeTypes.ts`, `artifacts/sourdough/lib/recipeUtils.ts`, and the golden test fixture (`C:\Users\LRLNH\Downloads\Cran-Ban_Cinnamon_Rolls.recipe_data.json`).

---

## 1. Current Application Contract

Understanding what the current codebase expects and does is essential before defining the import boundary:

### **Current Code Definitions**

1. **`SavedRecipe` Interface (`lib/recipeTypes.ts`)**:
   ```typescript
   export interface SavedRecipe {
     id: string;
     name: string;
     overview?: string;
     createdAt: number;
     updatedAt?: number;
     phases: RecipePhaseConfig[];
     yieldValue?: string;
     totalFlourG?: number;
     hydrationPct?: number;
     parentRecipeId?: string;
     versionLabel?: string;
     isArchived?: boolean;
     isUneditedIteration?: boolean;
     clonedFromBakeName?: string;
     diagnosticHypothesis?: string;
   }
   ```

2. **`api.recipes.upsert()` Contract (`lib/api.ts`)**:
   Expects a body object containing:
   * `id`: `string` (Postgres primary key)
   * `deviceId`: `string` (`device_id` column)
   * `userId`: `string | null` (`user_id` column)
   * `name`: `string` (`name` column)
   * `overview`: `string | null` (`overview` column)
   * `yield_value`: `number` (`yield_value` column)
   * `phases`: `RecipePhaseConfig[]` (Flattened by `flattenPhasesForLegacy()` for legacy `phases` SQL column)
   * `total_flour_g`: `number | null` (`total_flour_g` column)
   * `hydration_pct`: `number | null` (`hydration_pct` column)
   * `parentRecipeId`: `string | null` (`parent_recipe_id` column)
   * `versionLabel`: `string | null` (`version_label` column)
   * `isArchived`: `boolean` (`is_archived` column)
   * `recipe_data`: Full `body` JSON object stored in `recipe_data` `JSONB` column.

3. **`rowToApiRecipe()` Reconstruction (`lib/api.ts`)**:
   * Reads `r.recipe_data?.phases` as the rich `phases` array (falling back to `r.phases`).
   * Reconstructs `ApiRecipe` containing full `CheckableLine[]` objects for ingredients and instructions.

4. **`calculateRecipeMetrics()` (`lib/recipeUtils.ts`)**:
   * Parses ingredient strings across all phases for flour, water, starter, milk, egg, sugar, butter, and salt.
   * Returns `{ totalFlourG, hydrationPct, inoculationPct, saltPct, enriched }`.

---

## 2. Proposed Portable Recipe Contract

A portable Bread Lab recipe document represents the **pure culinary formula**, completely decoupled from database primary keys, target device tokens, user account IDs, or server timestamps.

### **Concrete Portable JSON Example (Cran-Ban Cinnamon Rolls)**

```json
{
  "schemaVersion": "1.0",
  "name": "Cran-Ban Cinnamon Rolls",
  "overview": "Sourdough cinnamon rolls made with very ripe banana and filled with brown sugar, cinnamon, toasted walnuts, and dried cranberries. Finished with cream cheese icing. Makes 12 rolls approximately 1½ inches thick.",
  "yieldValue": "12",
  "versionLabel": "v1.0",
  "phases": [
    {
      "key": "dry_toasting",
      "name": "Dry Toasting",
      "ingredients": [
        {
          "text": "100 g walnuts",
          "is_checked": false,
          "sort_order": 0
        }
      ],
      "instructions": [
        {
          "text": "Toast the walnuts until fragrant.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Cool completely, then chop.",
          "is_checked": false,
          "sort_order": 1
        }
      ]
    },
    {
      "key": "incorporating",
      "name": "Incorporating",
      "ingredients": [
        {
          "text": "600 g bread flour",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "120 g ripe 100% hydration sourdough starter",
          "is_checked": false,
          "sort_order": 1
        },
        {
          "text": "150 g very ripe mashed banana",
          "is_checked": false,
          "sort_order": 2
        },
        {
          "text": "150 g whole milk",
          "is_checked": false,
          "sort_order": 3
        },
        {
          "text": "1 large egg (~50 g)",
          "is_checked": false,
          "sort_order": 4
        },
        {
          "text": "50 g brown sugar",
          "is_checked": false,
          "sort_order": 5
        },
        {
          "text": "60 g unsalted butter, softened",
          "is_checked": false,
          "sort_order": 6
        },
        {
          "text": "12 g salt",
          "is_checked": false,
          "sort_order": 7
        }
      ],
      "instructions": [
        {
          "text": "Mix the flour, starter, mashed banana, milk, egg, and brown sugar until a cohesive dough forms.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Work in the softened butter gradually until fully incorporated.",
          "is_checked": false,
          "sort_order": 1
        },
        {
          "text": "Add the salt and mix until evenly distributed.",
          "is_checked": false,
          "sort_order": 2
        },
        {
          "text": "Develop enough gluten strength for the dough to become smooth and elastic.",
          "is_checked": false,
          "sort_order": 3
        }
      ]
    },
    {
      "key": "bulk_fermenting",
      "name": "Bulk Fermenting",
      "ingredients": [],
      "instructions": [
        {
          "text": "Bulk ferment at room temperature until the dough is visibly expanded, aerated, and feels alive and elastic.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Because this is an enriched dough containing banana and sugar, judge fermentation by dough condition rather than a fixed percentage rise.",
          "is_checked": false,
          "sort_order": 1
        }
      ]
    },
    {
      "key": "laminating",
      "name": "Laminating",
      "ingredients": [
        {
          "text": "100 g unsalted butter, softened",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "150 g brown sugar",
          "is_checked": false,
          "sort_order": 1
        },
        {
          "text": "16 g ground cinnamon",
          "is_checked": false,
          "sort_order": 2
        },
        {
          "text": "100 g toasted walnuts, chopped",
          "is_checked": false,
          "sort_order": 3
        },
        {
          "text": "100 g dried cranberries",
          "is_checked": false,
          "sort_order": 4
        }
      ],
      "instructions": [
        {
          "text": "Turn the dough onto a lightly floured work surface and gently degas.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Roll into approximately an 18 × 12 inch rectangle.",
          "is_checked": false,
          "sort_order": 1
        },
        {
          "text": "Spread the softened butter evenly over the dough, leaving a small clean edge.",
          "is_checked": false,
          "sort_order": 2
        },
        {
          "text": "Combine the brown sugar and cinnamon and distribute evenly over the butter.",
          "is_checked": false,
          "sort_order": 3
        },
        {
          "text": "Distribute the toasted walnuts and dried cranberries evenly over the filling.",
          "is_checked": false,
          "sort_order": 4
        },
        {
          "text": "Roll tightly from the 18-inch side to form an approximately 18-inch log.",
          "is_checked": false,
          "sort_order": 5
        }
      ]
    },
    {
      "key": "final_shaping",
      "name": "Final Shaping",
      "ingredients": [],
      "instructions": [
        {
          "text": "Trim the ends if necessary and divide the log into 12 pieces approximately 1½ inches thick.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Arrange the rolls in a prepared baking pan with space between them for expansion.",
          "is_checked": false,
          "sort_order": 1
        }
      ]
    },
    {
      "key": "proofing",
      "name": "Proofing",
      "ingredients": [],
      "instructions": [
        {
          "text": "Proof at room temperature until the rolls are visibly puffy, expanded, and soft to the touch.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Avoid relying on a fixed proofing time; dough temperature and fermentation activity will determine the finish point.",
          "is_checked": false,
          "sort_order": 1
        }
      ]
    },
    {
      "key": "baking",
      "name": "Baking",
      "ingredients": [
        {
          "text": "115 g cream cheese, softened",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "45 g unsalted butter, softened",
          "is_checked": false,
          "sort_order": 1
        },
        {
          "text": "100 g powdered sugar",
          "is_checked": false,
          "sort_order": 2
        },
        {
          "text": "5 g vanilla extract",
          "is_checked": false,
          "sort_order": 3
        },
        {
          "text": "15–30 g milk, as needed",
          "is_checked": false,
          "sort_order": 4
        },
        {
          "text": "Pinch of salt",
          "is_checked": false,
          "sort_order": 5
        }
      ],
      "instructions": [
        {
          "text": "Preheat the oven to 375 °F.",
          "is_checked": false,
          "sort_order": 0
        },
        {
          "text": "Bake the rolls until well risen, golden brown, and fully baked in the center, approximately 22–28 minutes.",
          "is_checked": false,
          "sort_order": 1
        },
        {
          "text": "While the rolls bake, beat the cream cheese and butter until smooth.",
          "is_checked": false,
          "sort_order": 2
        },
        {
          "text": "Beat in the powdered sugar, vanilla, and salt.",
          "is_checked": false,
          "sort_order": 3
        },
        {
          "text": "Add milk gradually until the icing reaches a soft, spreadable consistency.",
          "is_checked": false,
          "sort_order": 4
        },
        {
          "text": "Cool the rolls for 5–10 minutes, then spread the cream cheese icing over the warm rolls.",
          "is_checked": false,
          "sort_order": 5
        }
      ]
    }
  ]
}
```

---

## 3. Field Classification Matrix

| Field | Portable Content | Portable Metadata | Generated on Import | Derived Data | Persistence-Only | Notes & Rationale |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **`schemaVersion`** | | $\checkmark$ | | | | Document format specification version (e.g. `"1.0"`) |
| **`name`** | $\checkmark$ | | | | | Core recipe title |
| **`overview`** | $\checkmark$ | | | | | Short description or baker's notes |
| **`yieldValue`** | $\checkmark$ | | | | | Human-readable yield string (e.g. `"12"`) |
| **`versionLabel`** | | $\checkmark$ | | | | Culinary revision (e.g. `"v1.0"`, `"Batch 3"`) |
| **`parentRecipeId`** | | | | | | Non-portable lineage pointer; set to `null` on import |
| **`phases` (keys & names)** | $\checkmark$ | | | | | Array of phase objects matching `PHASE_DEFINITIONS` |
| **`ingredients` (lines)** | $\checkmark$ | | | | | Array of line objects (`text`, `is_checked`, `sort_order`) |
| **`instructions` (lines)** | $\checkmark$ | | | | | Array of line objects (`text`, `is_checked`, `sort_order`) |
| **CheckableLine `id`** | | | $\checkmark$ | | | Regenerated or sanitized (`ing-xxx`, `ins-yyy`) on import |
| **Recipe Database `id`** | | | $\checkmark$ | | | Primary key generated by receiving app (e.g. `uuid.v4()`) |
| **`deviceId`** | | | $\checkmark$ | | | Hardware ID of importing device |
| **`userId`** | | | $\checkmark$ | | | Authenticated user ID of importing session |
| **`total_flour_g`** | | | | $\checkmark$ | | Calculated via `calculateRecipeMetrics(phases)` |
| **`hydration_pct`** | | | | $\checkmark$ | | Calculated via `calculateRecipeMetrics(phases)` |
| **`yield_value`** | | | | $\checkmark$ | | Integer parsed from `yieldValue` string (`parseInt`) |
| **Legacy `phases` (SQL)** | | | | | $\checkmark$ | Flattened string column generated by `flattenPhasesForLegacy()` |
| **`isArchived`** | | | $\checkmark$ | | | Set to `false` for newly imported active recipes |

---

## 4. Import Transformation Pipeline

A future importer will process portable recipe documents through a 3-tier boundary pipeline before handing off to the existing `api.recipes.upsert()` contract:

```
[ Portable Recipe Document (.json) ]
                 │
                 ▼
     ┌───────────────────────┐
     │ 1. Validation Layer   │  ── Reject invalid schema, missing fields, or bad phase keys
     └───────────────────────┘
                 │
                 ▼
     ┌───────────────────────┐
     │ 2. Normalization Layer│  ── Generate IDs, calculate metrics, parse yield integer
     └───────────────────────┘
                 │
                 ▼
[ Existing api.recipes.upsert() Payload ]
                 │
                 ▼
┌─────────────────────────────────────────┐
│ 3. Existing Persistence & Storage Layer │  ── Writes recipe_data JSONB & legacy flattened phases
└─────────────────────────────────────────┘
```

### **Transformation Mapping Details**

1. **`schemaVersion` Validation**: Confirm document version matches supported contract (`"1.0"`).
2. **Identity Generation**:
   * Generate fresh recipe `id` via `uuid.v4()`.
   * Attach recipient device's `deviceId` and authenticated `userId`.
3. **Line ID Sanitization**:
   * For each phase ingredient line: assign fresh ID (`ing-${uuid().slice(0,8)}`) if missing or duplicate.
   * For each phase instruction line: assign fresh ID (`ins-${uuid().slice(0,8)}`) if missing or duplicate.
4. **Metric Derivation**:
   * Execute `calculateRecipeMetrics(normalizedPhases)` to compute `total_flour_g` and `hydration_pct`.
5. **Yield Normalization**:
   * Parse `yieldValue` string to integer `yield_value = parseInt(yieldValue, 10)` (fallback `0` if NaN).
6. **Lineage & Archive Normalization**:
   * Set `parentRecipeId = null` (decoupled from donor's database).
   * Set `isArchived = false`.

---

## 5. Validation Rules

A future importer should enforce the following validation contract:

### **Hard Failures (Reject Import)**

* **Missing Title**: `name` missing, not a string, or whitespace-only.
* **Missing Phases**: `phases` missing, not an array, or empty array (`[]`).
* **Invalid Phase Key**: Any phase `key` not found in `PHASE_DEFINITIONS` (`artifacts/sourdough/lib/recipeTypes.ts`).
* **Malformed Phase Structure**: Any phase lacking `ingredients` array or `instructions` array.
* **Malformed Line Structure**: Any ingredient or instruction line where `text` is missing or not a string.
* **Unsupported Schema Version**: `schemaVersion` missing or greater than major version supported.

### **Soft Tolerances (Accept & Normalize)**

* **Missing `overview`**: Set to `null`.
* **Missing `yieldValue`**: Set to `"1"` (`yield_value = 1`).
* **Missing `versionLabel`**: Default to `"v1.0"`.
* **Missing CheckableLine `id`**: Generate fresh line ID automatically.
* **Custom Phase Name**: If phase `key` is valid, accept custom phase `name` (e.g. key `baking` with name `"Wood-Fired Oven Bake"`).
* **Unknown Top-Level Fields**: Ignore unknown fields safely during normalization without rejecting the document.

---

## 6. CheckableLine IDs, Phase Validation, & Versioning

### **1. CheckableLine IDs**
* **Finding**: CheckableLine IDs (`ing-xxx`, `ins-yyy`) are **UI/runtime identifiers** used by React for list item keys and check states. They have no culinary or global meaning.
* **Recommendation**: Portable recipe documents may omit line IDs or include them. On import, the normalization layer should **regenerate fresh line IDs** (or sanitize them) to guarantee uniqueness in the target installation.

### **2. Phase Validation & Canonical Keys**
* **Authoritative Source**: `PHASE_DEFINITIONS` in `lib/recipeTypes.ts` defines 19 canonical phases across 6 categories (`pre_processing`, `mixing`, `fermentation`, `shaping`, `proofing`, `baking`).
* **Canonical Attribute**: `key` is the canonical identifier. Both `key` and `name` should be supplied in the portable document. If `name` is customized, `key` determines system logic and sorting via `sortRecipePhases()`.
* **Phase Ordering**: The explicit array order in `phases` represents the baker's intended workflow sequence and is preserved during import.

### **3. Versioning Recommendation**
* **`versionLabel`**: Culinary formula revision created by the baker (e.g. `"v1.0"`, `"Batch 4"`).
* **`schemaVersion`**: Top-level specification version of the portable JSON document structure (e.g. `"1.0"`).
* **Recommendation**: Keep `schemaVersion` as a top-level string field to allow future document schema evolution without confusing it with the recipe's culinary version label.

---

## 7. Open Questions

1. **Variant & Universal Recipe Card Convergence**:
   * `types/recipe.ts` contains an experimental `UniversalRecipeCardSchema (v1.2.0)` with `available_variants` and `bakers_pct`. The current production app uses `SavedRecipe` (`lib/recipeTypes.ts`). When the app fully migrates to `UniversalRecipeCardSchema`, the portable document contract can be updated to `schemaVersion: "2.0"`.
2. **Cross-Installation Lineage Tracking**:
   * If a user imports a recipe and later imports an updated revision of the same recipe, should portable documents include a global immutable `originRecipeId` or `formulaUuid` to allow the receiving app to group imported iterations under a single lineage tree?

---

## 8. Summary Answers to Explicit Step 4 Questions

1. **What exactly is a portable Bread Lab recipe?**
   A portable Bread Lab recipe is a clean JSON document describing a culinary formula (`name`, `overview`, `yieldValue`, `phases`, `ingredients`, `instructions`), completely decoupled from database primary keys, target device tokens, or user accounts.
2. **What fields are required?**
   `schemaVersion`, `name`, and `phases` (containing valid phase `key`s and non-empty `text` lines).
3. **What fields are optional?**
   `overview`, `yieldValue`, `versionLabel`, and custom phase `name`s.
4. **What information belongs only to the receiving application?**
   Database `id`, `deviceId`, `userId`, `createdAt`, `updatedAt`, `parentRecipeId`, `isArchived`, and regenerated CheckableLine IDs.
5. **What information is derived?**
   `total_flour_g` and `hydration_pct` (derived via `calculateRecipeMetrics`), `yield_value` (parsed integer), and legacy flattened `phases`.
6. **What transformations must occur before calling `api.recipes.upsert()`?**
   Validate schema $\rightarrow$ generate recipe `id` and device tokens $\rightarrow$ parse integer yield $\rightarrow$ sanitize line IDs $\rightarrow$ compute total flour and hydration metrics.
7. **Should CheckableLine IDs be preserved or regenerated?**
   Regenerated or sanitized on import to guarantee local UUID uniqueness.
8. **How are phases validated?**
   Phase `key`s are checked against the canonical 19 keys in `PHASE_DEFINITIONS`.
9. **How should the portable document be versioned?**
   Via a top-level `schemaVersion: "1.0"` string field, keeping document format versioning separate from culinary `versionLabel`.
10. **Can the proposed portable representation reconstruct Cran-Ban without semantic loss?**
    **Yes.** As demonstrated in Step 3, passing this representation through metric calculation and `api.recipes.upsert()` reconstructs 100% of the phases, ingredients, instructions, and text without semantic loss.
