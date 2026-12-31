import React from "react";
import { cleanup, render, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActiveBakeSection } from "../ActiveBakeSection";
import { BAKE_HISTORY_KEY, BAKE_SLOTS_KEY } from "@/lib/recipeTypes";
import { getOwnerStorageKey } from "@/lib/storageUtils";
import * as recipeStorage from "@/lib/recipeStorage";

jest.mock("expo-router", () => {
  const React = require("react");
  return {
    useRouter: () => ({ push: jest.fn() }),
    useFocusEffect: (callback: () => void) => React.useEffect(callback, [callback]),
  };
});
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({
  background: "#fff", foreground: "#000", card: "#fff", border: "#ccc",
  primary: "#333", primaryForeground: "#fff", muted: "#eee",
  mutedForeground: "#666", accent: "#888", accentForeground: "#fff",
}) }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@/contexts/SyncContext", () => ({
  useSyncStatus: () => ({ reportSyncStart: jest.fn(), reportSyncSuccess: jest.fn(), reportSyncFailure: jest.fn() }),
}));
jest.mock("@/hooks/useActiveBakeTimer", () => ({ useActiveBakeTimer: () => ({}) }));
jest.mock("@/lib/useTransientShareIntent", () => ({
  useTransientShareIntent: () => ({ payload: null, dismiss: jest.fn() }),
}));
jest.mock("@/contexts/ShareCandidateContext", () => ({
  useShareCandidate: () => ({ subscribeCandidatesChanged: () => () => {} }),
}));
jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(), impactAsync: jest.fn(), selectionAsync: jest.fn(),
  NotificationFeedbackType: { Success: 0 }, ImpactFeedbackStyle: { Light: 0, Medium: 1 },
}));
jest.mock("@/components/TourStep", () => ({
  TourStep: ({ children }: any) => children, CopilotView: ({ children }: any) => children,
}));
jest.mock("@/components/AffiliateCarousel", () => () => null);
jest.mock("@/components/recipe/SegmentBar", () => ({ SegmentBar: () => null }));
jest.mock("@/components/recipe/BulkEstimatorSettingsModal", () => ({ BulkEstimatorSettingsModal: () => null }));
jest.mock("@/components/recipe/PhaseHighlight", () => ({ PhaseHighlight: ({ children }: any) => children }));
jest.mock("@/components/recipe/RecipeBuilderListView", () => ({ RecipeBuilderListView: () => null }));
jest.mock("@/components/recipe/RecipeBuilderEditView", () => ({ RecipeBuilderEditView: () => null }));
jest.mock("@/components/recipe/RecipePickerModal", () => ({ RecipePickerModal: () => null }));
jest.mock("@/components/recipe/RecipeRunnerSetupView", () => ({ RecipeRunnerSetupView: () => null }));
jest.mock("@/components/recipe/ReadingModal", () => ({ ReadingModal: () => null }));
jest.mock("@/components/recipe/PhasePickerModal", () => ({ PhasePickerModal: () => null }));
jest.mock("@/components/recipe/BakerReviewModal", () => ({ BakerReviewModal: () => null }));
jest.mock("@/components/recipe/CandidateReviewController", () => ({ CandidateReviewController: () => null }));
jest.mock("@/components/recipe/PasteCandidateModal", () => ({ PasteCandidateModal: () => null }));
jest.mock("@/components/recipe/TransientShareBanner", () => ({ TransientShareBanner: () => null }));
jest.mock("@/components/SegmentedNotepad", () => () => null);
jest.mock("@/components/AuthModal", () => () => null);
jest.mock("@/components/NudgeBanner", () => () => null);

afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

test("an incomplete pending History bake occupies a Runner slot without Review & Log", async () => {
  await AsyncStorage.clear();
  const pending = {
    id: "incomplete-pending", userId: "anonymous", recipeId: "recipe",
    recipeName: "Incomplete pending loaf", startedAt: 100, completedAt: 300,
    savedAt: 400, status: "completed", reviewStatus: "awaiting_review",
    phases: [
      { key: "mixing", name: "Mixing", startedAt: 100, completedAt: 200, ingredients: [], instructions: [], readings: [] },
      { key: "baking", name: "Baking", startedAt: null, completedAt: null, ingredients: [], instructions: [], readings: [] },
    ],
  };
  const historyKey = getOwnerStorageKey(BAKE_HISTORY_KEY, "anonymous");
  const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, "anonymous");
  await AsyncStorage.setItem(historyKey, JSON.stringify([pending]));
  await AsyncStorage.setItem(slotKey, JSON.stringify([pending.id, null]));
  jest.spyOn(recipeStorage, "loadAll").mockResolvedValue({ recipes: [], bakes: [], bake: null });

  const view = await render(<ActiveBakeSection />);
  await waitFor(() => expect(view.getAllByText("Incomplete pending loaf").length).toBeGreaterThan(1));
  expect(view.getAllByText("Bake complete").length).toBeGreaterThan(0);
  expect(view.queryByText("Review & Log")).toBeNull();
  expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([pending.id, null]);
  expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)).toEqual([pending]);
});
