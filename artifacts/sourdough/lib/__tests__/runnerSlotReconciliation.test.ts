import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadBakeForReview, loadRunnerSlots, writeBakeLocal } from "../recipeStorage";
import { BAKE_HISTORY_KEY, BAKE_KEY, BAKE_SLOTS_KEY } from "../recipeTypes";
import { getOwnerStorageKey } from "../storageUtils";

const owner = "anonymous";
const bakeId = "orphan-slot";
const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
const historyKey = getOwnerStorageKey(BAKE_HISTORY_KEY, owner);
const pending = {
  id: bakeId, userId: owner, recipeId: "recipe", recipeName: "Loaf",
  startedAt: 1, completedAt: 3, status: "completed",
  reviewStatus: "awaiting_review",
  phases: [{ key: "baking", name: "Baking", startedAt: 2, completedAt: 3,
    ingredients: [], instructions: [], readings: [] }],
};

describe("Runner slot reconciliation with History", () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.restoreAllMocks();
    jest.spyOn(require("../auth"), "getStoredToken").mockResolvedValue(null);
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, null]));
  });

  it("renders an empty slot but retains its ID when canonical History is missing", async () => {
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
    await expect(loadBakeForReview(bakeId)).rejects.toThrow(/unavailable/);
  });

  it("renders an empty slot but retains its ID when scoped History storage is malformed", async () => {
    await AsyncStorage.setItem(historyKey, "{invalid");
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
  });

  it("renders an empty slot but retains its ID for a foreign-owner record", async () => {
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...pending, userId: "other-owner" }]));
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
    await expect(loadBakeForReview(bakeId)).rejects.toThrow(/unavailable/);
  });

  it("renders an empty slot but retains its ID for a flat-only reviewable record", async () => {
    await AsyncStorage.setItem(BAKE_HISTORY_KEY, JSON.stringify([pending]));
    expect((await loadBakeForReview(bakeId)).id).toBe(bakeId);
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
  });

  it("a stale ID can block a new bake despite rendering as an empty slot", async () => {
    const active = {
      ...pending, id: "active-b", status: "active", completedAt: undefined,
      reviewStatus: undefined,
      phases: [{ ...pending.phases[0], completedAt: undefined }],
    };
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, active.id]));
    await AsyncStorage.setItem(getOwnerStorageKey(BAKE_KEY, owner), JSON.stringify([active]));
    expect((await loadRunnerSlots([active] as any)).map(item => item?.id)).toEqual([undefined, active.id]);
    const next = { ...active, id: "new-c" };
    await expect(writeBakeLocal(next as any, 0)).rejects.toThrow(/already occupied/);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, active.id]);
  });

  it("surfaces invalid slot storage without rewriting its IDs", async () => {
    await AsyncStorage.setItem(historyKey, JSON.stringify([pending]));
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, bakeId]));
    await expect(loadRunnerSlots([])).rejects.toThrow(/Runner slot storage is invalid/);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, bakeId]);
  });
});
