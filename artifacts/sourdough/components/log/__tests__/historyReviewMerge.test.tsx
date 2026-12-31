import React from "react";
import { render, screen, waitFor, cleanup } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "@/lib/api";
import { HistorySection } from "../log";
import { BAKE_HISTORY_KEY } from "@/lib/recipeTypes";
import { getOwnerStorageKey } from "@/lib/storageUtils";

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("@/hooks/useColors", () => ({ useColors: () => ({
  background: "#fff", foreground: "#000", card: "#fff", border: "#ccc",
  primary: "#333", primaryForeground: "#fff", mutedForeground: "#666", accent: "#888",
}) }));
jest.mock("@/components/AffiliateCarousel", () => () => null);
jest.mock("@/contexts/SyncContext", () => ({
  useSyncStatus: () => ({ reportSyncStart: jest.fn(), reportSyncSuccess: jest.fn(), reportSyncFailure: jest.fn() }),
}));

afterEach(() => { cleanup(); jest.restoreAllMocks(); });

test("stale remote History cannot replace a locally reviewed bake", async () => {
  await AsyncStorage.clear();
  const owner = "review-owner";
  const key = getOwnerStorageKey(BAKE_HISTORY_KEY, owner);
  const reviewed = {
    id: "reviewed-bake", userId: owner, recipeId: "recipe", recipeName: "Reviewed Loaf",
    startedAt: 100, completedAt: 200, savedAt: 300, status: "completed",
    reviewStatus: "reviewed", reviewSyncPending: true, notes: "new local notes",
    outcome: { overallScore: 5, crumbScore: 5, crustScore: 5, flavorScore: 5, defects: [], reflectionNotes: "new local review" },
    phases: [{ key: "baking", name: "Baking", startedAt: 100, completedAt: 200,
      ingredients: [], instructions: [], readings: [] }],
  };
  await AsyncStorage.setItem(key, JSON.stringify([reviewed]));
  jest.spyOn(require("@/lib/auth"), "getStoredToken").mockResolvedValue(owner);
  jest.spyOn(require("@/lib/deviceId"), "getDeviceId").mockResolvedValue("review-device");
  jest.spyOn(api.history.feed, "list").mockResolvedValue([]);
  jest.spyOn(api.history.bakes, "list").mockResolvedValue([{
    ...reviewed, deviceId: "review-device", yield_value: 1, inProgress: false,
    notes: "old remote notes", outcome: { overallScore: 1, defects: [], reflectionNotes: "stale" },
  } as any]);
  const multiSet = jest.spyOn(AsyncStorage, "multiSet");
  render(<HistorySection />);
  await waitFor(() => expect(multiSet).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByText(/Synced/)).toBeTruthy());
  const flat = JSON.parse((await AsyncStorage.getItem(BAKE_HISTORY_KEY))!);
  expect(flat).toHaveLength(1);
  expect(flat[0]).toMatchObject({
    id: reviewed.id, reviewStatus: "reviewed", reviewSyncPending: true,
    notes: reviewed.notes, outcome: reviewed.outcome, phases: reviewed.phases,
  });
  expect(JSON.parse((await AsyncStorage.getItem(key))!)).toEqual([reviewed]);
});

test("a foreign flat-cache bake cannot replace the current owner's remote bake with the same ID", async () => {
  await AsyncStorage.clear();
  const owner = "current-owner";
  const foreign = {
    id: "shared-bake-id", userId: "another-owner", recipeId: "foreign-recipe",
    recipeName: "Foreign Loaf", startedAt: 100, completedAt: 200, savedAt: 300,
    status: "completed", reviewStatus: "reviewed", notes: "foreign notes",
    outcome: { overallScore: 1, defects: [], reflectionNotes: "foreign review" },
    phases: [{ key: "baking", name: "Baking", startedAt: 100, completedAt: 200,
      ingredients: [], instructions: [], readings: [] }],
  };
  await AsyncStorage.setItem(BAKE_HISTORY_KEY, JSON.stringify([foreign]));
  jest.spyOn(require("@/lib/auth"), "getStoredToken").mockResolvedValue(owner);
  jest.spyOn(require("@/lib/deviceId"), "getDeviceId").mockResolvedValue("current-device");
  jest.spyOn(api.history.feed, "list").mockResolvedValue([]);
  jest.spyOn(api.history.bakes, "list").mockResolvedValue([{
    ...foreign, userId: owner, recipeId: "current-recipe", recipeName: "Current Loaf",
    deviceId: "current-device", yield_value: 1, inProgress: false,
    notes: "current notes",
    outcome: { overallScore: 5, defects: [], reflectionNotes: "current review" },
  } as any]);
  const multiSet = jest.spyOn(AsyncStorage, "multiSet");
  render(<HistorySection />);
  await waitFor(() => expect(multiSet).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByText(/Synced/)).toBeTruthy());
  const flat = JSON.parse((await AsyncStorage.getItem(BAKE_HISTORY_KEY))!);
  expect(flat).toHaveLength(1);
  expect(flat[0]).toMatchObject({
    id: foreign.id, userId: owner, recipeId: "current-recipe", recipeName: "Current Loaf",
    notes: "current notes", outcome: { overallScore: 5, reflectionNotes: "current review" },
  });
  expect(screen.queryByText("Foreign Loaf")).toBeNull();
});
