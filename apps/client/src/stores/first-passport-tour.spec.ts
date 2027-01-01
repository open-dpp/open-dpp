import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FIRST_PASSPORT_TOUR_VERSION } from "../lib/first-passport-tour.ts";
import { useFirstPassportTourStore } from "./first-passport-tour.ts";
import { useUserStore } from "./user.ts";

const api = vi.hoisted(() => ({
  getPassports: vi.fn(),
  getTours: vi.fn(),
  saveTourProgress: vi.fn(),
}));

vi.mock("../lib/api-client.ts", () => ({
  default: {
    dpp: {
      passports: { getAll: api.getPassports },
      users: { getTours: api.getTours, saveTourProgress: api.saveTourProgress },
    },
  },
}));

const passportCount = (total_count: number) => ({
  data: { paging_metadata: { cursor: null, total_count }, result: [] },
});
const finishedTour = (version: number) => ({
  data: [{ tour: "first-passport", status: "done", version }],
});

describe("offering the first passport tour", () => {
  const onTheList = () => true;

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    setActivePinia(createPinia());
    useUserStore().user.id = "user-1";
    vi.stubGlobal("innerWidth", 1024);
    api.getPassports.mockResolvedValue(passportCount(0));
    api.getTours.mockResolvedValue({ data: [] });
    api.saveTourProgress.mockResolvedValue({});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function offer(isOnList = onTheList) {
    const tour = useFirstPassportTourStore();
    await tour.offer(isOnList);
    return tour;
  }

  it("offers the tour to a user who has not done it, in an organization without passports", async () => {
    expect((await offer()).isOffered).toBe(true);
  });

  it("counts the passports of every status", async () => {
    await offer();

    expect(api.getPassports.mock.calls[0]![0]).not.toHaveProperty("filter");
  });

  it("offers nothing and does not read the tour state when the organization has a passport", async () => {
    api.getPassports.mockResolvedValue(passportCount(1));

    expect((await offer()).isOffered).toBe(false);
    expect(api.getTours).not.toHaveBeenCalled();
  });

  it("offers nothing when the user has done the current version", async () => {
    api.getTours.mockResolvedValue(finishedTour(FIRST_PASSPORT_TOUR_VERSION));

    expect((await offer()).isOffered).toBe(false);
  });

  it("offers a newer version to a user who has done an older one", async () => {
    api.getTours.mockResolvedValue(finishedTour(FIRST_PASSPORT_TOUR_VERSION - 1));

    expect((await offer()).isOffered).toBe(true);
  });

  it("offers nothing below 1024 px", async () => {
    vi.stubGlobal("innerWidth", 1023);

    expect((await offer()).isOffered).toBe(false);
  });

  it("offers nothing when the window gets too narrow while the server answers", async () => {
    api.getTours.mockImplementation(async () => {
      vi.stubGlobal("innerWidth", 1023);
      return { data: [] };
    });

    expect((await offer()).isOffered).toBe(false);
  });

  it("offers nothing when the tour state cannot be read", async () => {
    api.getTours.mockRejectedValue(new Error("offline"));

    expect((await offer()).isOffered).toBe(false);
  });

  it("offers nothing once the user has left the list or opened the create dialog", async () => {
    expect((await offer(() => false)).isOffered).toBe(false);

    const tour = useFirstPassportTourStore();
    tour.reportCreateDialog({ choice: null });
    await tour.offer(onTheList);
    expect(tour.isOffered).toBe(false);
  });

  it("saves that the tour is done when the offer is answered, and does not offer it again", async () => {
    const tour = await offer();

    tour.answerOffer();
    await tour.offer(onTheList);

    expect(tour.isOffered).toBe(false);
    expect(api.saveTourProgress).toHaveBeenCalledExactlyOnceWith("first-passport", {
      status: "done",
      version: FIRST_PASSPORT_TOUR_VERSION,
    });
  });

  it("does not offer the tour again in this session when saving fails", async () => {
    api.saveTourProgress.mockRejectedValue(new Error("offline"));
    const tour = await offer();

    tour.answerOffer();
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    await tour.offer(onTheList);

    expect(tour.isOffered).toBe(false);
  });

  it("offers the tour to the next user who signs in on the same page", async () => {
    const tour = await offer();
    tour.answerOffer();

    useUserStore().user.id = "user-2";
    await tour.offer(onTheList);

    expect(tour.isOffered).toBe(true);
  });

  it("offers the tour again later when the list was left without an answer", async () => {
    const tour = await offer();

    tour.withdrawOffer();
    expect(tour.isOffered).toBe(false);
    expect(api.saveTourProgress).not.toHaveBeenCalled();

    await tour.offer(onTheList);
    expect(tour.isOffered).toBe(true);
  });
});
