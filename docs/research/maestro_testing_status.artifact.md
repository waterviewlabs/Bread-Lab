# Maestro Testing: Status and Lessons Learned (2026-09-29)

## Objective
Develop an exceedingly efficient automated testing protocol to reach 99% error coverage preparatory to production builds. The goal is to automate the "Core 8" flows identified in the [Auto Testing Brief](file:///E:/Bread-Lab/docs/briefs/20260908%20Auto%20Testing.txt).

## Current State: [PAUSED - DIAGNOSTIC ISOLATION IN PROGRESS]
- **Infrastructure**: Maestro E2E framework installed. Passive app attachment subflow (`open_app.yaml`) established to handle Expo Dev Client quirks. Metro blockList configured and verified to prevent Fast Refresh reloads during test execution.
- **Verification Focus**: `recipe_creation.yaml` is the primary flow currently being stabilized as the first E2E regression walkthrough.
- **Pre-Test Cleanup**: Integrated an idempotent pre-cleanup block (`runFlow when: visible: "Sample Loaf"`) to delete any pre-existing "Sample Loaf" recipe before creation runs.
- **Input Stabilization**: Proven that explicitly focusing fields via `tapOn: id: "..."` before `inputText: "..."` resolves the editor screen navigation/dismissal issue during recipe name and yield entry.
- **Current Blocker / Open Item**: Investigating why `tapOn: text: "Sample Loaf"` on the created recipe card in `RecipeDeck` did not open the recipe editor/detail view.

## Lessons Learned (The "Stability Pillars")

### 1. Passive Launch for Dev Builds
Maestro's `launchApp` command struggles with the Expo Dev Client's onboarding overlays and Metro bundling delays.
*   **Best Practice**: Use `open_app.yaml` subflow that assumes the app is already open and waits for core UI elements (`RECIPE BUILDER`) to settle.

### 2. Explicit Element Focus Before Text Input (Replaces "Atomic Input")
On Android React Native, invoking `- inputText: { id: "...", text: "..." }` without first focusing the field via `tapOn` fails to focus the `TextInput` and sends raw key events, which can inadvertently dismiss active modal screens.
*   **Best Practice**: Always pair `- tapOn: { id: "input-id" }` followed by `- inputText: "value"`.

### 3. Avoid `hideKeyboard` on Android
In Android React Native, `hideKeyboard` dispatches an Android `KEYCODE_BACK` (`4`) event. If the keyboard is already closing or dismissed, Android's back-stack dispatcher pops the active editor view back to the root tab screen.
*   **Best Practice**: Do not use `hideKeyboard`. Manage focus naturally or use explicit `tapOn` on subsequent targets.

### 4. Animation Settling
Maestro executes faster than React Native bridge layout updates and animations.
*   **Best Practice**: Insert `waitForAnimationToEnd` after major transitions (modal opens, tab switches, recipe creation saves) to ensure the UI hierarchy is settled before the next tap.

### 5. Pre-Test Idempotency
Residual test state from previous runs (e.g., an existing "Sample Loaf" recipe) can alter element matching and flow execution.
*   **Best Practice**: Include conditional cleanup flows (`when: visible: "..."`) at the start of flows to reset necessary state before running creation steps.

### 6. Precondition Synchronization Protocol (Human Operator Handshake)
Automated flows should not be cluttered with speculative screen-navigation or state-guessing logic.
*   **Division of Responsibility**: The human operator establishes the starting screen precondition on the emulator (e.g. Landing Page Workbench or Recipe Builder). Maestro owns the interaction from that point forward.
*   **Formal Handshake Pattern**: Before executing a Maestro test, the AI agent uses the `ask_user` tool to confirm screen readiness with the operator:
    ```ts
    ask_user(
      question: "I am ready to run [Flow Name]. Is the emulator currently on the [Screen Name] screen?",
      answer_type: "single_choice",
      options: ["Yes, run the test", "Not yet, hold on"]
    )
    ```
*   **Benefit**: Ensures 100% test reliability without adding flaky conditional navigation to test YAML files.

## Open Work Items
- [ ] **Card Press Isolation**: Determine why `tapOn: text: "Sample Loaf"` on `RecipeDeck` did not activate the card press handler, inspecting the rendered hierarchy and press targets.
- [ ] **Yield Assertion Fix**: Replace the fragile `assertVisible: "Yield: 2"` with an assertion on the actual UI structure (using `yield-input` `testID`/value).
- [ ] **Final Verification**: Capture `recipe_list_after_creation.png` and `scaled_recipe_detail.png` to complete the `recipe_creation.yaml` walkthrough.
- [ ] **Remaining Flows**: Refactor the remaining 7 flows in `maestro/flows/` following the updated stability pillars.
