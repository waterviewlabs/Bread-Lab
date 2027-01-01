# Issue #58 Native Share Receiver and R8 Prebuild Reproducibility — Draft

**Status:** Draft for review agent additions. **Session:** November 29–30, 2026. **Source commits:** Alpha-10 `0491441`; Alpha-11 `e06ef4e` and `62231bb`.

## Problem

The Alpha-10 isolated verification showed that `expo-build-properties` generated both release switches as `true`, but a clean Expo Android Prebuild deleted the tracked `ShareReceiverActivity.kt` from the generated `android/` directory. The fresh release Gradle file selected `proguard-android.txt`, while the original ignored local Android project selected `proguard-android-optimize.txt`. The fresh app rules contained only Reanimated and TurboModule keep rules. An Expo build from a clean checkout could therefore lack the native share integration and use a different ProGuard default than the local project.

## Root Cause

The receiver lived under Expo's regenerated `artifacts/sourdough/android/` tree, and its four companion Kotlin sources were available only in the ignored local native tree. The app config's `android.intentFilters` placed SEND on generated `MainActivity`; it did not generate the receiver activity, its theme, or the React Native package registration. Expo SDK 54's generated app Gradle template used `getDefaultProguardFile("proguard-android.txt")`. The Alpha-10 build-properties options enabled minification and resource shrinking but did not change that default file.

## Change

A custom Expo config plugin at `artifacts/sourdough/plugins/withBreadLabAndroid.js` now copies five canonical Kotlin files from tracked `artifacts/sourdough/native/share/` into the generated package directory. It adds one exported, no-history `ShareReceiverActivity` with a transparent theme and an `ACTION_SEND` / `DEFAULT` / `text/plain` filter, registers `StagedShareBridgePackage` in `MainApplication`, and selects `proguard-android-optimize.txt` while retaining `proguard-rules.pro`. The app config invokes the plugin and no longer puts the SEND filter on `MainActivity`. The receiver's original tracked content was moved unchanged; its Git blob remained `d0435268616cee65e405944c178c34edef8dbdb0`.

The receiver continues to stage nonblank shared `EXTRA_TEXT` and optional `EXTRA_SUBJECT` in native preferences for the JavaScript bridge. It does not stage `ACTION_SEND_MULTIPLE` or URI payloads. No new keep rules were added: the broader rules in the original ignored local `proguard-rules.pro` were not treated as authoritative without a demonstrated dependency requirement. Alpha-11 initially committed the app config and deletion of the generated receiver at `e06ef4e`; the five canonical sources, plugin, and focused test were committed separately at `62231bb`. The current alpha-12 HEAD is outside this issue's verification scope.

## Verification

In the disposable `E:\Bread-Lab-alpha10-r8-verify` worktree, frozen-lockfile installation had passed with pnpm 9.15.9 and `expo-build-properties` 1.0.10. `pnpm.cmd exec expo config --type prebuild --json` showed both release options as `true`. `pnpm.cmd exec expo prebuild --platform android --clean --no-install` completed after the plugin changes. The generated `android/gradle.properties` contained `android.enableMinifyInReleaseBuilds=true` and `android.enableShrinkResourcesInReleaseBuilds=true`. Generated `android/app/build.gradle` applied those properties to `minifyEnabled` and `shrinkResources` and referenced both `proguard-android-optimize.txt` and `proguard-rules.pro`.

The generated package directory contained all five Kotlin files; the receiver matched its canonical source by Git hash. The generated manifest contained one receiver activity and the intended SEND filter, and `MainApplication.kt` registered the native package. A second isolated `pnpm.cmd exec expo prebuild --platform android --no-install` completed while reusing `android/`. `node --test plugins/withBreadLabAndroid.test.js` passed 4/4 tests for source copying, manifest and theme idempotence, package registration, and ProGuard selection. `git diff --check` passed in the original checkout. Its ignored Android directory and seven pre-existing untracked paths were preserved; no release build, EAS build, commit, or push was performed by the implementing agent. The source files and plugin were later committed by the user.

This establishes generated configuration and source placement only. Kotlin compilation, R8 execution, mapping output, AAB optimization metrics, and device share receipt remain unverified. Issue #58 remains open.

## Review agent notes

_To be completed by the review agent: assess plugin durability against Expo SDK 54 Prebuild and EAS archive inputs, native compilation and share-flow risks, keep-rule evidence, and the next release validation gate._
