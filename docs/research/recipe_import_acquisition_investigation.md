# Architectural Investigation: Share-to-Bread-Lab Recipe Acquisition & Privacy Boundary (Issue #65 — Step 7)

> [!NOTE]
> This document specifies the architectural design, PII threat model, transient data lifecycles, URL sanitization rules, and platform constraints for acquiring recipe content via Android Share Intents into Bread Lab.
>
> It builds upon the established **Portable Recipe Import Contract** (`schemaVersion: "1.0"`) defined in Step 4/5 and tested in Step 6.

---

## 1. Executive Summary & Dual Safety Principles

The goal of Share-to-Bread-Lab Acquisition is to allow bakers to acquire recipe content directly from web browsers, emails, Reddit posts, or text selections via the platform's **Share** menu (`Share -> Bread Lab`), avoiding tedious manual transcription.

To ensure baker trust and data safety, the acquisition architecture is governed by two immutable **Dual Safety Principles**:

> [!IMPORTANT]
> **Dual Safety Principles**:
> 1. *"Never silently save a bad extraction."* — Every acquired recipe MUST pass through an interactive Baker Review Screen before database persistence.
> 2. *"Never silently retain or transmit arbitrary shared content."* — Shared text and raw intent payloads live strictly in volatile memory and are NEVER written to disk, sent to Supabase, or transmitted to third-party AI/analytics services.

---

## 2. Android Share Intent Capabilities & Payload Privacy

### **A. Android `ACTION_SEND` Mechanism**
When a user selects **Bread Lab** from the Android Share Sheet, the Android OS launches `MainActivity` via `android.intent.action.SEND`.

### **B. Intent Extras Analysis**

| Intent Extra | Technical Field | Origin | Potential Content | Privacy Sensitivity |
| :--- | :--- | :--- | :--- | :--- |
| **`Intent.EXTRA_TEXT`** | `android.intent.extra.TEXT` | Sending Application | Web URL, page title + URL, selected text snippet, or full email/chat body | **HIGH** (if shared from email/messaging) |
| **`Intent.EXTRA_HTML_TEXT`** | `android.intent.extra.HTML_TEXT` | Sending Application | Rich HTML body text from email clients or rich text editors | **HIGH** (if shared from email) |
| **`Intent.EXTRA_SUBJECT`** | `android.intent.extra.SUBJECT` | Sending Application | Subject line or webpage title | **MEDIUM** |
| **`Intent.EXTRA_TITLE`** | `android.intent.extra.TITLE` | Sending Application | Content title | **LOW** |
| **Data URI** | `intent.getData()` / `EXTRA_STREAM` | Sending Application | Content URI to shared file/attachment | **MEDIUM** |

> [!KEY FINDING]
> **Android OS Metadata Guarantee & Caller Context Rule**:
> Android does not inject Google account, device identifier, phone number, or other system identity fields into the documented `ACTION_SEND` payload extras. Any content in those extras is supplied by the sending application.
> Separately available caller/package context (such as `getCallingActivity()` or `getCallingPackage()`), where exposed by Android, must be treated as transport metadata only and must never be used as baker identity or recipe provenance.

---

## 3. Source-Specific Privacy Envelopes

Different sender applications populate `ACTION_SEND` differently. The table below documents the realistic privacy envelope for major share sources:

| Source App | Primary Intent Extra | Sample Payload Content | Privacy Envelope & Risk Level |
| :--- | :--- | :--- | :--- |
| **Chrome / Firefox** | `EXTRA_TEXT` | `"https://kingarthurbaking.com/recipes/sourdough-bread"` | **LOW**: Public web URL. |
| **Selected Web Text** | `EXTRA_TEXT` | `"500g bread flour\n350g water\n100g levain..."` | **LOW**: Selected DOM text snippet. |
| **Reddit App** | `EXTRA_TEXT` | `"https://www.reddit.com/r/Sourdough/comments/12345/my_recipe/"` | **LOW**: Public post link or self-text. |
| **Email (Gmail/Outlook)** | `EXTRA_SUBJECT` & `EXTRA_TEXT` | `Subject: "Fwd: Nana's Rolls"`<br>`Text: "Hey Dave, here is Nana's recipe: 500g flour..."` | **HIGH**: May contain personal correspondence, email headers, or personal signatures. |
| **Messaging (WhatsApp/SMS)** | `EXTRA_TEXT` | `"Here is that cinnamon roll recipe: 600g flour..."` | **HIGH**: May contain private chat history or personal context. |

---

## 4. PII Threat Model & Accidental Sharing Analysis

### **Threat Question**:
*"If a baker accidentally chooses Bread Lab from the Share menu while viewing an email or private content, what information could Bread Lab potentially receive?"*

### **Detailed Threat Breakdown**:

1. **Information Supplied by Android OS**:
   * **None**. No Google account ID, no device IMEI, no user phone number.
2. **Information Supplied by the Sender Application**:
   * Whatever text or HTML was active in the sender app (`EXTRA_SUBJECT`, `EXTRA_TEXT`, `EXTRA_HTML_TEXT`). If shared accidentally from Gmail, this includes the email subject line and body text.
3. **Information Bread Lab Could Derive by Fetching a URL**:
   * If `EXTRA_TEXT` contains a URL, fetching the page sends standard HTTP request headers (`IP address`, `User-Agent`) to the target web host.
4. **Information Bread Lab Retains**:
   * **ZERO raw intent text is retained automatically**.
   * Bread Lab retains **ONLY** the structured `ApiRecipe` produced AFTER the baker explicitly reviews, edits, and clicks "Save to Bread Lab".
5. **Information Bread Lab Transmits to External Services**:
   * **ZERO unreviewed data is transmitted**.
   * Bread Lab NEVER transmits raw intent text or unedited email contents to third-party AI APIs, remote loggers, or analytics services.

---

## 5. Conservative 3-Tier Architectural Data Lifecycle

To isolate raw shared content from persistent storage, the architecture divides acquisition data into three explicit, non-overlapping lifecycles:

```
┌────────────────────────────────────────────────────────┐
│ Tier 1: Transient Acquisition Payload                  │
│ - In-memory object: TransientSharePayload              │
│ - Scope: Volatile JS memory during active extraction   │
│ - Lifecycle: PURGED IMMEDIATELY on extraction/cancel   │
└──────────────────────────┬─────────────────────────────┘
                           │ Extraction Output
                           ▼
┌────────────────────────────────────────────────────────┐
│ Tier 2: Staged Review Data                             │
│ - In-memory object: Candidate PortableRecipe (v1.0)    │
│ - Scope: Baker Review / Correction Screen              │
│ - Lifecycle: Editable by baker; discarded if canceled  │
└──────────────────────────┬─────────────────────────────┘
                           │ Explicit Baker Confirmation
                           ▼
┌────────────────────────────────────────────────────────┐
│ Tier 3: Persisted Recipe Data                          │
│ - Database object: ApiRecipe                           │
│ - Scope: Saved via api.recipes.upsert()                │
│ - Lifecycle: Permanent database record in Supabase     │
└────────────────────────────────────────────────────────┘
```

---

## 6. URL Privacy & Token Sanitization Rules

When `EXTRA_TEXT` contains a URL, the URL may carry tracking tokens, session IDs, or private referral parameters. Bread Lab enforces strict URL sanitization before fetching or storing `sourceUrl`:

### **Sanitization Rules**:
1. **Strip Marketing & Tracking Parameters**:
   * Remove `utm_source`, `utm_medium`, `utm_campaign`, `utm_term`, `utm_content`, `fbclid`, `gclid`, `msclkid`, `ref`, `mc_eid`, `_ga`.
2. **Strip Session & Authentication Tokens**:
   * Remove `access_token`, `auth`, `token`, `session_id`, `sid`, `key`, `api_key`, `phpsessid`.
3. **Strip Fragment Identifiers**:
   * Strip `#...` hash fragments containing personal tracking states.
4. **`sourceUrl` Retained Policy**:
   * Store only the clean, sanitized canonical URL (e.g. `https://kingarthurbaking.com/recipes/sourdough-bread`).
   * If a URL contains private signed access tokens that cannot be stripped without breaking page access, do NOT store the URL in `sourceUrl`.

---

## 7. Expo SDK 54 / React Native 0.81.5 Integration & Constraints

### **Capabilities & Requirements**:
* **Expo SDK Version**: SDK 54 / React Native 0.81.5.
* **Manifest Intent Filter Injection**:
  To receive `ACTION_SEND` intents, `AndroidManifest.xml` must register an `<intent-filter>` under `MainActivity`:
  ```xml
  <intent-filter>
    <action android:name="android.intent.action.SEND" />
    <category android:name="android.intent.category.DEFAULT" />
    <data android:mimeType="text/plain" />
  </intent-filter>
  ```
* **Expo Config Plugin**:
  An Expo Config Plugin in `app.config.js` will inject this `<intent-filter>` automatically during `expo prebuild`.
* **Expo Go vs. Development Build Constraint**:
  * **Expo Go CANNOT receive custom Android Share Intents** because Expo Go's pre-compiled `MainActivity` lacks Bread Lab's share intent filter.
  * **Development Builds (`expo run:android` / EAS Build)** ARE REQUIRED to test and execute Android Share Intent reception. The project already maintains a native `android/` directory and builds via `expo run:android`.

---

## 8. Web Acquisition & Extraction Strategy (No AI Mapping)

### **A. Primary Strategy: Schema.org JSON-LD Recipe Extractor**
Over 80% of modern recipe blogs provide structured JSON-LD `@type: "Recipe"` metadata.
* **Direct HTTP Fetch**: Performs a standard `fetch(url)` for raw HTML.
* **JSON-LD Extraction**: Parses `<script type="application/ld+json">` blocks for `@type: "Recipe"`.
* **Field Mapping**:
  * `name` $\leftarrow$ `jsonLd.name`
  * `overview` $\leftarrow$ `jsonLd.description`
  * `yieldValue` $\leftarrow$ `jsonLd.recipeYield` (e.g. `"12 rolls"`)
  * `ingredients` $\leftarrow$ `jsonLd.recipeIngredient.map(i => ({ text: i }))`
  * `instructions` $\leftarrow$ `jsonLd.recipeInstructions.map(step => ({ text: step.text || step }))`

### **B. Phase Allocation & Non-AI Phase Rule**
> [!IMPORTANT]
> **No AI / Fuzzy Phase Mapping**:
> External web recipes do NOT know Bread Lab's 19 canonical phase keys (`PHASE_DEFINITIONS`).
> The extractor MUST NOT perform arbitrary AI or fuzzy keyword classification.
> Extracted ingredients and instructions map to canonical default phase keys (`incorporating` or `the_bake`), leaving phase re-grouping for the baker on the Review Screen.

---

## 9. Community Sharing & Attribution PII Minimization

Looking ahead to future community recipe distribution:

* **Attribution Rule**:
  * Recipe attribution MUST be strictly optional and derived ONLY from a baker's explicitly supplied display handle (e.g. sourdough starter name: *"Bubbles by Baker Dave"*).
* **Strict PII Exclusion**:
  * NEVER derive or populate attribution from Android account email, legal name, device ID, or email headers.

---

## 10. Step 8A Gate & Privacy Acceptance Criteria

Before implementing Android Share Intent reception in Step 8A, the following privacy acceptance criteria must be satisfied:

```
┌────────────────────────────────────────────────────────────────────────┐
│                   STEP 8A PRIVACY ACCEPTANCE CRITERIA                  │
├────────────────────────────────────────────────────────────────────────┤
│ 1. Zero Android OS account or device identity metadata requested/read; │
│    caller/package context treated strictly as transport metadata only. │
│ 2. Shared intent payload stored ONLY in volatile JS memory.           │
│ 3. Zero shared text written to disk or Supabase prior to review.       │
│ 4. Zero shared text transmitted to third-party AI or analytics services.│
│ 5. URLs sanitized to strip tracking, session, and auth parameters.     │
│ 6. Dismissing or canceling import instantly purges all share data.     │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 11. Target Architecture & Pipeline Overview

```
┌────────────────────────────────────────────────────────┐
│ Platform Layer (Android Share Intent Receiver)         │
│ - Intent Filter: android.intent.action.SEND            │
│ - Volatile TransientSharePayload                       │
└──────────────────────────┬─────────────────────────────┘
                           │ URL / Text
                           ▼
┌────────────────────────────────────────────────────────┐
│ Acquisition & Extraction Engine                        │
│ - URL Token Sanitization                               │
│ - Schema.org JSON-LD Extractor                         │
│ - Returns candidate PortableRecipe (schemaVersion 1.0) │
└──────────────────────────┬─────────────────────────────┘
                           │ Candidate PortableRecipe
                           ▼
┌────────────────────────────────────────────────────────┐
│ Baker Review & Correction Screen (UI Gate)             │
│ - Baker inspects title, yield, ingredients, steps      │
│ - Baker confirms "Save to Bread Lab"                   │
└──────────────────────────┬─────────────────────────────┘
                           │ Approved PortableRecipe
                           ▼
┌────────────────────────────────────────────────────────┐
│ Step 5 Validation & Normalization                      │
│ - validatePortableRecipe()                             │
│ - normalizePortableRecipe()                            │
└──────────────────────────┬─────────────────────────────┘
                           │ Normalized Payload
                           ▼
┌────────────────────────────────────────────────────────┐
│ Existing Persistence Boundary                          │
│ - api.recipes.upsert()                                 │
└────────────────────────────────────────────────────────┘
```

---

## 12. Recommended Incremental Implementation Roadmap

1. **Step 8A (Platform Share Intent Reception Proof)**:
   * Add Config Plugin for `<intent-filter>` in `app.config.js`.
   * Create test runner proving `MainActivity` can receive a shared URL/text payload and display raw intent extras in memory without persisting.
2. **Step 8B (Web Schema.org JSON-LD Extractor Utility)**:
   * Build pure TypeScript utility `extractRecipeFromUrl(url)` that fetches HTML, extracts JSON-LD `@type: "Recipe"`, and returns candidate `PortableRecipe`.
3. **Step 8C (Baker Review Screen & Persistence Flow)**:
   * Build Baker Review UI connecting extraction output to `validatePortableRecipe()` $\rightarrow$ `normalizePortableRecipe()` $\rightarrow$ `api.recipes.upsert()`.

---

## 13. Scope Guardrails & Non-Goals

During Step 7/8, the following remain strictly **OUT OF SCOPE**:
* **NO Production Importer UI built yet in Step 7**.
* **NO Package Installation or Native Code Changes in Step 7**.
* **NO Database or Supabase Schema Modifications**.
* **NO Modifications to `api.recipes.upsert()`**, `calculateRecipeMetrics()`, `PHASE_DEFINITIONS`, or `recipeImport.ts`.
* **NO Third-Party AI Scraping Services**.
* **NO Community Sharing Infrastructure**.
* **Golden Cran-Ban Fixture remains 100% immutable**.
