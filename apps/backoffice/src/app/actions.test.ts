import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: string[] = [];
vi.mock("@/lib/api", () => ({
  api: async (path: string) => {
    calls.push(path);
    return { ok: true, status: 200, data: {} };
  },
}));
vi.mock("next/cache", () => ({ refresh: () => undefined, revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({ redirect: () => undefined }));

const actions = await import("./actions");
const ID = "00000000-0000-4000-8000-000000000000";

describe("Server Actions validate client-supplied ids before building API paths", () => {
  beforeEach(() => void (calls.length = 0));

  it("rejects path-injection ids and unknown simulators without calling the API", async () => {
    for (const bad of ["../../auth/login?", "../applications/x/booking/retry?", "%2e%2e", ""]) {
      expect(await actions.submitBooking(bad, null)).toMatchObject({ ok: false });
      expect(await actions.replayDecision(bad)).toMatchObject({ ok: false });
      expect(await actions.simulateUpload(ID, bad, null)).toMatchObject({ ok: false });
    }
    expect(await actions.setSimulatorMode("../applications", null, new FormData())).toMatchObject({ ok: false, detail: "Unknown simulator." });
    expect(await actions.recommend(ID, { action: "HACK" as never, rationale: "x" })).toMatchObject({ ok: false });
    expect(calls).toEqual([]);
  });

  it("calls the API with valid ids", async () => {
    expect(await actions.submitBooking(ID, null)).toMatchObject({ ok: true });
    expect(calls).toEqual([`/applications/${ID}/booking`]);
  });
});
