import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api";
import { syncPendingBakeReviews, updateBakeOutcomeInHistory } from "../recipeStorage";
import { BAKE_HISTORY_KEY } from "../recipeTypes";
import { getOwnerStorageKey } from "../storageUtils";

const owner = "review-owner";
const bakeId = "review-order";
const outcome: any = {
  crumbScore: 4, crustScore: 4, flavorScore: 4, overallScore: 4,
  defects: [], reflectionNotes: "older review",
};

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.spyOn(require("../auth"), "getStoredToken").mockResolvedValue(owner);
  jest.spyOn(require("../deviceId"), "getDeviceId").mockResolvedValue("review-device");
});
afterEach(() => jest.restoreAllMocks());

test("a delayed older upload cannot acknowledge a newer local review", async () => {
  const historyKey = getOwnerStorageKey(BAKE_HISTORY_KEY, owner);
  await AsyncStorage.setItem(historyKey, JSON.stringify([{
    id: bakeId, userId: owner, recipeId: "recipe", recipeName: "Loaf",
    startedAt: 1, completedAt: 2, savedAt: 3, status: "completed",
    reviewStatus: "reviewed", reviewSyncPending: true, outcome,
    phases: [{ key: "baking", name: "Baking", startedAt: 1, completedAt: 2,
      ingredients: [], instructions: [], readings: [] }],
  }]));
  let signalStarted!: () => void;
  const started = new Promise<void>(resolve => { signalStarted = resolve; });
  let releaseFirst!: () => void;
  let firstBody: any;
  const delayed = new Promise<any>(resolve => { releaseFirst = () => resolve(firstBody); });
  const upsert = jest.spyOn(api.history.bakes, "upsert")
    .mockImplementationOnce(async (body: any) => {
      firstBody = body;
      signalStarted();
      return delayed;
    })
    .mockImplementation(async (body: any) => body);

  const firstSync = syncPendingBakeReviews();
  await started;
  const newer = { ...outcome, overallScore: 5, reflectionNotes: "newer local review" };
  await updateBakeOutcomeInHistory(bakeId, newer);
  releaseFirst();
  await firstSync;
  const stillPending = JSON.parse((await AsyncStorage.getItem(historyKey))!);
  expect(stillPending[0]).toMatchObject({ id: bakeId, reviewStatus: "reviewed", outcome: newer, reviewSyncPending: true });

  await syncPendingBakeReviews();
  const final = JSON.parse((await AsyncStorage.getItem(historyKey))!);
  expect(final[0]).toMatchObject({ id: bakeId, outcome: newer, reviewSyncPending: false });
  expect(upsert).toHaveBeenLastCalledWith(expect.objectContaining({ id: bakeId, outcome: newer }));
});
