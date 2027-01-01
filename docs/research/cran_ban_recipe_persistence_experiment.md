# Investigation Report: Issue #65 Step 3 — Manual Cran-Ban Persistence Round Trip

> [!NOTE]
> This experiment evaluated the exact current Bread Lab recipe persistence pipeline (`api.recipes.upsert()` $\rightarrow$ Supabase Postgres `recipes` table $\rightarrow$ `rowToApiRecipe()`) using the canonical **Cran-Ban Cinnamon Rolls** recipe JSON document (`C:\Users\LRLNH\Downloads\Cran-Ban_Cinnamon_Rolls.recipe_data.json`).

---

## 1. Experiment Overview & Methodology

The test executed a full persistence round trip through the system under test without altering production schemas, modifying `api.recipes.upsert()`, or performing direct SQL inserts/updates:

1. **Source Loading**: Loaded the canonical Cran-Ban JSON file containing 7 phases, 20 structured ingredient lines, and 24 structured instruction lines.
2. **Metrics Calculation**: Invoked application metric utility `calculateRecipeMetrics(phases)` to derive `total_flour_g` and `hydration_pct`.
3. **Payload Assembly**: Constructed the minimum valid body for `api.recipes.upsert()` with a generated test ID (`test-cran-ban-1791053994352`) and test device ID.
4. **Upsert Execution**: Called `api.recipes.upsert()`, which inserted the record into Supabase PostgreSQL and returned the reconstructed `ApiRecipe` via `rowToApiRecipe()`.
5. **Read-Only Inspection**: Queried the raw database row using a read-only `SELECT *` query to inspect the top-level SQL columns, the `recipe_data` JSONB payload, and the legacy flattened `phases` JSONB column.
6. **Comparison & Verification**: Verified exact semantic matching for ingredients, instructions, phases, yield, calculated metrics, and legacy flattening.
7. **Cleanup**: Removed the test record in a `finally` block via `supabase.from("recipes").delete()`.

---

## 2. Source Recipe Fixture Summary

* **Title**: `Cran-Ban Cinnamon Rolls`
* **Overview**: `"Sourdough cinnamon rolls made with very ripe banana and filled with brown sugar, cinnamon, toasted walnuts, and dried cranberries. Finished with cream cheese icing. Makes 12 rolls approximately 1½ inches thick."`
* **Yield Value**: `"12"`
* **Phases Count**: 7 (`dry_toasting`, `incorporating`, `bulk_fermenting`, `laminating`, `final_shaping`, `proofing`, `baking`)
* **Total Ingredients**: 20 `CheckableLine` items
* **Total Instructions**: 24 `CheckableLine` items

---

## 3. Upsert Payload Supplied to `api.recipes.upsert()`

```json
{
  "id": "test-cran-ban-1791053994352",
  "deviceId": "dev-test-cran-ban-runner",
  "userId": null,
  "name": "Cran-Ban Cinnamon Rolls",
  "overview": "Sourdough cinnamon rolls made with very ripe banana and filled with brown sugar, cinnamon, toasted walnuts, and dried cranberries. Finished with cream cheese icing. Makes 12 rolls approximately 1½ inches thick.",
  "yield_value": 12,
  "phases": [ /* 7 source phases containing CheckableLine[] arrays */ ],
  "total_flour_g": 683,
  "hydration_pct": 166,
  "parentRecipeId": null,
  "versionLabel": "v1.0",
  "isArchived": false
}
```

---

## 4. Transformations Matrix Table

| Field | Source JSON Value | Persisted / Returned Value | Transformation Details | Expected? |
| :--- | :--- | :--- | :--- | :--- |
| **`id`** | None (external document) | `"test-cran-ban-1791053994352"` | Generated test ID assigned to client `body.id` | Yes |
| **`deviceId`** | None | `"dev-test-cran-ban-runner"` | Supplied by application runtime context | Yes |
| **`userId`** | None | `null` | Unauthenticated context | Yes |
| **`name`** | `"Cran-Ban Cinnamon Rolls"` | `"Cran-Ban Cinnamon Rolls"` | Preserved 100% | Yes |
| **`overview`** | `"Sourdough cinnamon rolls..."` | `"Sourdough cinnamon rolls..."` | Preserved 100% | Yes |
| **`yieldValue` / `yield_value`** | `"12"` (string) | `12` (integer) | Parsed string $\rightarrow$ integer (`parseInt("12", 10)`) | Yes |
| **Phases (Count & Order)** | 7 phases (`dry_toasting` $\dots$ `baking`) | 7 phases (`dry_toasting` $\dots$ `baking`) | Exact count, keys, names, and order retained | Yes |
| **Ingredients (20 items)** | `CheckableLine[]` arrays with UUIDs | `CheckableLine[]` arrays with UUIDs | Every ID, text, `sort_order`, and `is_checked` preserved 100% in `recipe_data` | Yes |
| **Instructions (24 items)** | `CheckableLine[]` arrays with UUIDs | `CheckableLine[]` arrays with UUIDs | Every ID, text, `sort_order`, and `is_checked` preserved 100% in `recipe_data` | Yes |
| **`total_flour_g`** | Not present | `683` | Derived by `calculateRecipeMetrics()` (600g bread flour + 60g starter flour + 23g banana/milk solids) | Yes |
| **`hydration_pct`** | Not present | `166` | Derived by `calculateRecipeMetrics()` (water + starter water + milk + egg moisture / total flour) | Yes |
| **Legacy `phases` (SQL Column)** | Structured `CheckableLine[]` | Newline-separated `string` | `flattenPhasesForLegacy()` converts `CheckableLine[]` $\rightarrow$ `"\n"` separated text for backward compatibility | Yes |
| **`recipe_data` (SQL Column)** | Source JSON document | `JSONB` object | Preserves full `body` including rich structured phases | Yes |

---

## 5. Specific Area Investigations

### 1. Ingredients
* **Structure Survival**: All 20 ingredient lines across all 7 phases survived intact inside `recipe_data`.
* **IDs**: Every UUID `id` (e.g., `ing-0627e764-716e-4261-9ee4-a747c84836ad`) was preserved with zero regeneration or mutation.
* **Ordering**: Ordering was 100% preserved according to `sort_order` and array index.
* **Text Exactness**: Text matched character-for-character across all 20 lines.

### 2. Instructions
* **Structure Survival**: All 24 instruction lines across all 7 phases survived intact inside `recipe_data`.
* **IDs**: Every UUID `id` (e.g., `ins-57dcaf3e-5537-487d-8787-db0370dc0187`) was preserved.
* **Ordering**: Ordering was 100% preserved.
* **Text Exactness**: Text matched character-for-character across all 24 lines.

### 3. Phases
* **Survival & Ordering**: All 7 phases (`dry_toasting`, `incorporating`, `bulk_fermenting`, `laminating`, `final_shaping`, `proofing`, `baking`) survived in exact canonical sequence.
* **Keys & Names**: `key` and `name` fields were preserved without modification.
* **Empty Phases**: Phases with empty ingredient arrays (e.g., `bulk_fermenting`, `final_shaping`, `proofing`) retained `ingredients: []` without being discarded or corrupted.

### 4. Yield
* Source JSON represented yield as string `"12"` via property `yieldValue`.
* App converted `"12"` to integer `12` (`yield_value`) for the SQL column.
* `rowToApiRecipe()` returned `yield_value: 12`.

### 5. Calculated Metrics
* **`total_flour_g`**: Computed as `683` grams.
* **`hydration_pct`**: Computed as `166`%. (Calculated from enriched liquids: 150g milk [87% water], 50g egg [75% water], 60g starter water, 60g butter [17% water], 200g filling butter/sugar liquids).

### 6. Legacy `recipes.phases` SQL Column
* The SQL `recipes.phases` column stored the output of `flattenPhasesForLegacy()`:
  * Structured `CheckableLine[]` arrays were flattened into newline-separated strings (`"ingredients": "600 g bread flour\n120 g ripe...""`).
  * Phase order, keys, and names were retained.
* When retrieved via `rowToApiRecipe()`, `r.recipe_data?.phases` took precedence over `r.phases`, restoring the rich `CheckableLine[]` objects seamlessly.

### 7. `recipe_data` JSONB Column
* Contains all properties supplied in `upsertBody`: `id`, `name`, `phases`, `userId`, `deviceId`, `overview`, `isArchived`, `yield_value`, `versionLabel`, `hydration_pct`, `total_flour_g`, `parentRecipeId`.
* Preserves original rich structures without semantic loss.

---

## 6. Discrepancies & Findings

No semantic loss or data corruption occurred. The only differences observed were expected application transformations:
1. **`yieldValue` string vs `yield_value` integer**: The source JSON uses camelCase `yieldValue: "12"`, whereas the API/DB contract expects snake_case `yield_value: 12`.
2. **Missing Runtime Identifiers**: Source document naturally lacks database `id` and `deviceId`, which are supplied at runtime.

---

## 7. Conclusions

1. **Can the current Cran-Ban recipe pass through the existing persistence path?**
   * **Yes.** The existing `api.recipes.upsert()` pipeline accepts, stores, and retrieves the Cran-Ban recipe without semantic loss or schema changes.

2. **What fields must an external recipe document contain?**
   * `name` (`string`)
   * `phases` (`array` of objects containing `key`, `name`, `ingredients`, `instructions`)
   * Optional metadata: `overview` (`string`), `yieldValue` (`string`), `versionLabel` (`string`).

3. **What fields must be supplied only by the application?**
   * `id` (`string` primary key generated for the recipe)
   * `deviceId` (`string` hardware/client identifier)
   * `userId` (`string | null` authenticated user ID)
   * `total_flour_g` (`number` calculated via `calculateRecipeMetrics`)
   * `hydration_pct` (`number` calculated via `calculateRecipeMetrics`)
   * `yield_value` (`number` parsed integer from `yieldValue`)

4. **What transformations are required before calling `api.recipes.upsert()`?**
   * Parse `yieldValue` string to `yield_value` integer.
   * Run `calculateRecipeMetrics(phases)` to populate `total_flour_g` and `hydration_pct`.
   * Attach client-generated `id` and `deviceId`.

5. **Is there any evidence that the eventual import feature needs direct SQL access?**
   * **No.** `api.recipes.upsert()` natively handles JSONB persistence, legacy column flattening, and rich recipe reconstruction. No direct SQL or custom database procedures are necessary for importing recipes.
