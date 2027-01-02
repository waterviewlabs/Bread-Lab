import AsyncStorage from "@react-native-async-storage/async-storage";
import { loadBakeForReview, loadRunnerSlots, writeBakeLocal, writeBakesLocal } from "../recipeStorage";
import { recipeCountdownStorageKey } from "../recipeCountdown";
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

  it("persists cleanup when canonical History is genuinely missing", async () => {
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
    await expect(loadBakeForReview(bakeId)).rejects.toThrow(/unavailable/);
  });

  it.each(["{invalid", "{}", "[null]", '[{"id":"orphan-slot"}]'])("preserves slot IDs when scoped History is malformed: %s", async raw => {
    await AsyncStorage.setItem(historyKey, raw);
    await expect(loadRunnerSlots([])).rejects.toThrow(/Runner History storage is invalid/);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
    expect(await AsyncStorage.getItem(historyKey)).toBe(raw);
  });

  it("persists cleanup for a differently owned History record without modifying History", async () => {
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...pending, userId: "other-owner" }]));
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
    expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)).toEqual([{ ...pending, userId: "other-owner" }]);
    await expect(loadBakeForReview(bakeId)).rejects.toThrow(/unavailable/);
  });

  it("clears a flat-only slot while preserving the reviewable flat History record", async () => {
    await AsyncStorage.setItem(BAKE_HISTORY_KEY, JSON.stringify([pending]));
    expect((await loadBakeForReview(bakeId)).id).toBe(bakeId);
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([undefined, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
    expect(JSON.parse((await AsyncStorage.getItem(BAKE_HISTORY_KEY))!)).toEqual([pending]);
  });

  it("frees a stale slot so a new bake can claim it while another active bake survives", async () => {
    const active = {
      ...pending, id: "active-b", status: "active", completedAt: undefined,
      reviewStatus: undefined,
      phases: [{ ...pending.phases[0], completedAt: undefined }],
    };
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, active.id]));
    await AsyncStorage.setItem(getOwnerStorageKey(BAKE_KEY, owner), JSON.stringify([active]));
    expect((await loadRunnerSlots([active] as any)).map(item => item?.id)).toEqual([undefined, active.id]);
    const next = { ...active, id: "new-c" };
    await writeBakeLocal(next as any, 0);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([next.id, active.id]);
    expect((await loadRunnerSlots([next, active] as any)).map(item => item?.id)).toEqual([next.id, active.id]);
  });

  it("initializes timed instructions in every phase through both bake creation paths", async () => {
    const bake = {
      id: "timed-a", userId: owner, recipeId: "recipe", recipeName: "Loaf", startedAt: 1, status: "active",
      phases: [
        { key: "first", name: "First", startedAt: null, completedAt: null, readings: [], ingredients: [], instructions: [{ id: "rest", text: "Rest 30 minutes", is_checked: false, sort_order: 0 }] },
        { key: "later", name: "Later", startedAt: null, completedAt: null, readings: [], ingredients: [], instructions: [{ id: "proof", text: "Proof 2 hours", is_checked: false, sort_order: 0 }] },
      ],
    };
    await AsyncStorage.setItem(slotKey, JSON.stringify([null, null]));
    await writeBakeLocal(bake as any, 0);
    const first = JSON.parse((await AsyncStorage.getItem(recipeCountdownStorageKey(owner, bake.id)))!);
    expect(Object.keys(first)).toEqual(["rest", "proof"]);
    await writeBakesLocal([bake as any, { ...bake, id: "timed-b" } as any]);
    const second = JSON.parse((await AsyncStorage.getItem(recipeCountdownStorageKey(owner, "timed-b")))!);
    expect(Object.keys(second)).toEqual(["rest", "proof"]);
  });

  it("preserves a valid pending History slot and its canonical record", async () => {
    await AsyncStorage.setItem(historyKey, JSON.stringify([pending]));
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual([bakeId, undefined]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
    expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)).toEqual([pending]);
  });

  it("surfaces invalid slot storage without rewriting its IDs", async () => {
    await AsyncStorage.setItem(historyKey, JSON.stringify([pending]));
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, bakeId]));
    await expect(loadRunnerSlots([])).rejects.toThrow(/Runner slot storage is invalid/);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, bakeId]);
  });
});
