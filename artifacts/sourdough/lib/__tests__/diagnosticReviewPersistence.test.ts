import AsyncStorage from "@react-native-async-storage/async-storage";
import { waitFor } from "@testing-library/react-native";
import { api } from "../api";
import { archiveBakeWithDiagnostics, completeBakePhaseHandoff, loadAll, loadBakeForReview, loadRunnerSlots, syncPendingBakeReviews, updateBakeOutcomeInHistory, writeBakeLocal, writeBakesLocal } from "../recipeStorage";
import { APP_STORAGE_KEYS, getOwnerStorageKey } from "../storageUtils";
import { BAKE_KEY, BAKE_SLOTS_KEY } from "../recipeTypes";

const owner = "review-owner";
const bakeId = "1786703077164";
const bake = {
  id: bakeId, userId: owner, recipeId: "recipe-owned-elsewhere",
  recipeName: "Test Loaf #2", startedAt: 1786703077164,
  savedAt: 1786819686111, completedAt: 1786800000000, status: "completed", phases: [
    { key: "bulk_fermenting", name: "Bulk", startedAt: 1786703077164, completedAt: 1786800000000, ingredients: [], instructions: [], readings: [{ id: "reading-1", note: "kept" }] },
  ], notes: "keep observations", outcome: {},
};
const outcome: any = {
  crumbScore: 4, crustScore: 3, flavorScore: 5, overallScore: 4,
  defects: [], reflectionNotes: "reviewed",
};

describe("Diagnostic review persistence", () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    await AsyncStorage.clear();
    jest.spyOn(require("../auth"), "getStoredToken").mockResolvedValue(owner);
    jest.spyOn(require("../deviceId"), "getDeviceId").mockResolvedValue("review-device");
  });

  it("promotes a completed flat-cache bake and syncs the reviewed record by stable ID", async () => {
    await AsyncStorage.setItem(APP_STORAGE_KEYS.BAKE_HISTORY, JSON.stringify([bake]));
    const list = jest.spyOn(api.history.bakes, "list");
    const upsert = jest.spyOn(api.history.bakes, "upsert").mockImplementation(async (body: any) => body);
    await updateBakeOutcomeInHistory(bakeId, outcome);
    await syncPendingBakeReviews();
    expect(list).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      id: bakeId, userId: owner, outcome,
      savedAt: bake.savedAt, completedAt: bake.completedAt, phases: bake.phases, notes: bake.notes,
    }));
    const scoped = JSON.parse((await AsyncStorage.getItem(getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner)))!);
    const flat = JSON.parse((await AsyncStorage.getItem(APP_STORAGE_KEYS.BAKE_HISTORY))!);
    expect(scoped).toHaveLength(1);
    expect(scoped[0]).toMatchObject({ id: bakeId, reviewStatus: "reviewed", outcome });
    expect(flat[0].outcome).toEqual(outcome);
    expect(scoped[0].phases).toEqual(bake.phases);
    expect(scoped[0].notes).toBe(bake.notes);
  });

  it("marks the existing pending History record reviewed and releases its slot locally", async () => {
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...bake, reviewStatus: "awaiting_review" }]));
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, null]));
    jest.spyOn(api.history.bakes, "upsert").mockRejectedValue(new Error("offline"));
    await updateBakeOutcomeInHistory(bakeId, outcome);
    const history = JSON.parse((await AsyncStorage.getItem(historyKey))!);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: bakeId, reviewStatus: "reviewed", outcome, notes: bake.notes, reviewSyncPending: true });
    expect(history[0].phases).toEqual(bake.phases);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
  });

  it("rejects a non-completed History record without releasing its slot", async () => {
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...bake, status: "active", reviewStatus: "awaiting_review" }]));
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, null]));
    await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow(/Only a completed History bake/);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
  });

  it("rejects an unknown bake without a cloud write", async () => {
    const upsert = jest.spyOn(api.history.bakes, "upsert");
    await expect(updateBakeOutcomeInHistory("unknown", outcome)).rejects.toThrow(/not found/);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("rejects another owner's flat bake without copying it into the scoped store", async () => {
    await AsyncStorage.setItem(APP_STORAGE_KEYS.BAKE_HISTORY, JSON.stringify([{ ...bake, userId: "other-owner" }]));
    const upsert = jest.spyOn(api.history.bakes, "upsert");
    await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow(/owner/);
    expect(upsert).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem(getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner))).toBeNull();
  });

  it("keeps a successful local review and released slot when cloud sync fails", async () => {
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...bake, reviewStatus: "awaiting_review" }]));
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, null]));
    jest.spyOn(api.history.bakes, "upsert").mockRejectedValue(new Error("cloud failed"));
    await updateBakeOutcomeInHistory(bakeId, outcome);
    await syncPendingBakeReviews();
    const reviewed = JSON.parse((await AsyncStorage.getItem(historyKey))!);
    expect(reviewed[0]).toMatchObject({ id: bakeId, outcome, reviewStatus: "reviewed", reviewSyncPending: true });
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
  });

  it("rejects a completed active bake because review cannot archive it", async () => {
    const completed = { ...bake, phases: [{ ...bake.phases[0], completedAt: 1786703077999 }] };
    const activeKey = getOwnerStorageKey(BAKE_KEY, owner);
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    await AsyncStorage.setItem(activeKey, JSON.stringify([completed]));
    jest.spyOn(api.history.bakes, "list").mockResolvedValue([{
      ...completed, deviceId: "original-device", yield_value: 1, inProgress: true,
    } as any]);
    jest.spyOn(api.history.bakes, "upsert").mockImplementation(async (body: any) => body);
    await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow(/archived history/);
    expect(await AsyncStorage.getItem(historyKey)).toBeNull();
    expect(JSON.parse((await AsyncStorage.getItem(activeKey))!)).toEqual([completed]);
  });

  it("keeps a completed active bake when cloud review save fails", async () => {
    const completed = { ...bake, phases: [{ ...bake.phases[0], completedAt: 1786703077999 }] };
    const activeKey = getOwnerStorageKey(BAKE_KEY, owner);
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    await AsyncStorage.setItem(activeKey, JSON.stringify([completed]));
    jest.spyOn(api.history.bakes, "list").mockResolvedValue([{ ...completed, deviceId: "original-device", yield_value: 1 } as any]);
    jest.spyOn(api.history.bakes, "upsert").mockRejectedValue(new Error("cloud failed"));
    await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow(/archived history/);
    expect(JSON.parse((await AsyncStorage.getItem(activeKey))!)).toEqual([completed]);
    expect(await AsyncStorage.getItem(historyKey)).toBeNull();
  });

  it("releases only the reviewed slot and permits a new bake in that slot", async () => {
    jest.spyOn(require("../auth"), "getStoredToken").mockResolvedValue("anonymous");
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, "anonymous");
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, "anonymous");
    const a = { ...bake, id: "A", userId: "anonymous", reviewStatus: "awaiting_review", outcome: undefined };
    const b = { ...bake, id: "B", userId: "anonymous", reviewStatus: "awaiting_review", outcome: undefined };
    await AsyncStorage.setItem(historyKey, JSON.stringify([a, b]));
    await AsyncStorage.setItem(slotKey, JSON.stringify(["A", "B"]));
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual(["A", "B"]);

    await updateBakeOutcomeInHistory("B", outcome);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual(["A", null]);
    expect((await loadRunnerSlots([])).map(item => item?.id)).toEqual(["A", undefined]);

    const c: any = {
      ...bake, id: "C", userId: "anonymous", status: "active", outcome: undefined,
      completedAt: undefined, phases: [{ key: "baking", name: "Baking", startedAt: 100, completedAt: null, ingredients: [], instructions: [], readings: [] }],
    };
    await writeBakeLocal(c, 1);
    expect((await loadRunnerSlots([c])).map(item => item?.id)).toEqual(["A", "C"]);
    await updateBakeOutcomeInHistory("A", outcome);
    expect((await loadRunnerSlots([c])).map(item => item?.id)).toEqual([undefined, "C"]);
    const history = JSON.parse((await AsyncStorage.getItem(historyKey))!);
    expect(history).toHaveLength(2);
    expect(history.map((item: any) => [item.id, item.reviewStatus])).toEqual([["A", "reviewed"], ["B", "reviewed"]]);
  });

  it("does not overwrite either occupied slot when a third bake is requested", async () => {
    jest.spyOn(require("../auth"), "getStoredToken").mockResolvedValue("anonymous");
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, "anonymous");
    const activeKey = getOwnerStorageKey(BAKE_KEY, "anonymous");
    const b: any = {
      ...bake, id: "B", userId: "anonymous", status: "active", completedAt: undefined,
      phases: [{ key: "baking", name: "Baking", startedAt: 100, completedAt: null, ingredients: [], instructions: [], readings: [] }],
    };
    await AsyncStorage.setItem(slotKey, JSON.stringify(["A", "B"]));
    await AsyncStorage.setItem(activeKey, JSON.stringify([b]));
    await expect(writeBakesLocal([b, { ...b, id: "C" }])).rejects.toThrow(/Both Runner slots/);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual(["A", "B"]);
    expect(JSON.parse((await AsyncStorage.getItem(activeKey))!)).toEqual([b]);
  });

  it("rejects a foreign or incomplete active bake without changing either cache", async () => {
    const activeKey = getOwnerStorageKey(BAKE_KEY, owner);
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const upsert = jest.spyOn(api.history.bakes, "upsert");
    for (const invalid of [{ ...bake, userId: "other-owner" }, bake]) {
      await AsyncStorage.setItem(activeKey, JSON.stringify([invalid]));
      await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow(/archived history/);
      expect(JSON.parse((await AsyncStorage.getItem(activeKey))!)).toEqual([invalid]);
      expect(await AsyncStorage.getItem(historyKey)).toBeNull();
    }
    expect(upsert).not.toHaveBeenCalled();
  });

  it("reviews an authenticated bake with no remote archive record", async () => {
    const completed = { ...bake, reviewStatus: "awaiting_review" as const };
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    const upsert = jest.spyOn(api.history.bakes, "upsert").mockRejectedValue(new Error("offline"));
    const list = jest.spyOn(api.history.bakes, "list").mockResolvedValue([]);
    const callbacks = { reportSyncStart: jest.fn(), reportSyncSuccess: jest.fn(), reportSyncFailure: jest.fn() };

    await archiveBakeWithDiagnostics(completed as any, callbacks);
    expect(callbacks.reportSyncFailure).toHaveBeenCalledTimes(1);
    expect((await loadBakeForReview(bakeId)).id).toBe(bakeId);
    await updateBakeOutcomeInHistory(bakeId, outcome);
    await syncPendingBakeReviews();
    expect(list).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ id: bakeId, outcome }));
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
    expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)[0]).toMatchObject({
      id: bakeId, reviewStatus: "reviewed", outcome, reviewSyncPending: true,
    });
  });
  it("retries a reviewed offline handoff on reconnect without recreating or duplicating the bake", async () => {
    const active = {
      ...bake, status: "active", completedAt: undefined, savedAt: undefined,
      phases: [{ ...bake.phases[0], key: "baking", completedAt: undefined }],
    };
    const activeKey = getOwnerStorageKey(BAKE_KEY, owner);
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    await AsyncStorage.setItem(activeKey, JSON.stringify([active]));
    let online = false;
    let remote: any = null;
    const upsert = jest.spyOn(api.history.bakes, "upsert").mockImplementation(async (body: any) => {
      if (!online) throw new Error("offline");
      remote = body;
      return body;
    });
    const callbacks = { reportSyncStart: jest.fn(), reportSyncSuccess: jest.fn(), reportSyncFailure: jest.fn() };

    const completed = await completeBakePhaseHandoff(active as any, "baking", callbacks);
    expect(completed.handedOff).toBe(true);
    expect(JSON.parse((await AsyncStorage.getItem(activeKey))!)).toEqual([]);
    await updateBakeOutcomeInHistory(bakeId, outcome);
    await syncPendingBakeReviews();
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
    expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)[0].reviewSyncPending).toBe(true);

    online = true;
    await loadAll();
    await waitFor(async () => {
      const synced = JSON.parse((await AsyncStorage.getItem(historyKey))!);
      expect(synced[0].reviewSyncPending).toBe(false);
    });
    const history = JSON.parse((await AsyncStorage.getItem(historyKey))!);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ id: bakeId, reviewStatus: "reviewed", outcome, reviewSyncPending: false });
    expect(history[0].completedAt).toBe(completed.bake.completedAt);
    expect(remote).toMatchObject({ id: bakeId, userId: owner, completedAt: completed.bake.completedAt, outcome, phases: completed.bake.phases });
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ id: bakeId, outcome }));
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
  });

  it("completes and reviews an anonymous bake with cloud unavailable", async () => {
    jest.spyOn(require("../auth"), "getStoredToken").mockResolvedValue(null);
    const anonymous = {
      ...bake, id: "anonymous-offline", userId: "anonymous", status: "active",
      completedAt: undefined, savedAt: undefined, outcome: undefined,
      phases: [{ ...bake.phases[0], completedAt: undefined }],
    };
    const activeKey = getOwnerStorageKey(BAKE_KEY, "anonymous");
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, "anonymous");
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, "anonymous");
    await AsyncStorage.setItem(activeKey, JSON.stringify([anonymous]));
    jest.spyOn(api.history.bakes, "upsert").mockRejectedValue(new Error("offline"));
    const callbacks = { reportSyncStart: jest.fn(), reportSyncSuccess: jest.fn(), reportSyncFailure: jest.fn() };

    expect((await completeBakePhaseHandoff(anonymous as any, "bulk_fermenting", callbacks)).handedOff).toBe(true);
    await updateBakeOutcomeInHistory(anonymous.id, outcome);
    expect(JSON.parse((await AsyncStorage.getItem(activeKey))!)).toEqual([]);
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([null, null]);
    expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)[0]).toMatchObject({
      id: anonymous.id, reviewStatus: "reviewed", outcome, reviewSyncPending: false,
    });
  });

  it("retains the pending slot when the canonical local review write fails", async () => {
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...bake, reviewStatus: "awaiting_review" }]));
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, null]));
    const originalSetItem = AsyncStorage.setItem.bind(AsyncStorage);
    jest.spyOn(AsyncStorage, "setItem").mockImplementationOnce(async (key, value) => {
      if (key === historyKey) throw new Error("local write failed");
      return originalSetItem(key, value);
    });

    await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow("local write failed");
    expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
    expect(JSON.parse((await AsyncStorage.getItem(historyKey))!)[0]).toMatchObject({
      id: bakeId, reviewStatus: "awaiting_review", outcome: {},
    });
  });
  it("does not release a slot when the local History review readback cannot be verified", async () => {
    const historyKey = getOwnerStorageKey(APP_STORAGE_KEYS.BAKE_HISTORY, owner);
    const slotKey = getOwnerStorageKey(BAKE_SLOTS_KEY, owner);
    await AsyncStorage.setItem(historyKey, JSON.stringify([{ ...bake, reviewStatus: "awaiting_review" }]));
    await AsyncStorage.setItem(slotKey, JSON.stringify([bakeId, null]));
    const originalGetItem = (AsyncStorage.getItem as jest.Mock).getMockImplementation()!;
    let historyReads = 0;
    const getItem = jest.spyOn(AsyncStorage, "getItem").mockImplementation(async key => {
      if (key === historyKey && ++historyReads === 2) return null;
      return originalGetItem(key);
    });

    try {
      await expect(updateBakeOutcomeInHistory(bakeId, outcome)).rejects.toThrow(/could not be verified/);
      expect(JSON.parse((await AsyncStorage.getItem(slotKey))!)).toEqual([bakeId, null]);
    } finally {
      getItem.mockImplementation(originalGetItem);
      getItem.mockRestore();
    }
  });


});
