import { expect, test } from "bun:test";
import { createZzzChallengeRankRefresh } from "./challenge-rank-refresh.ts";
import { captchaManualAllowed, withCaptchaInteraction } from "../../packages/hoyo-client/captcha.ts";
import type { ProfileRequestContext } from "@lotus-yunzai/account";

function fixture(count = 1) {
  const slots = Array.from({ length: count }, (_, i) => ({ qq: String(42 + i), profileId: 1, loggedIn: true }));
  const sources = new Map(slots.map(slot => [slot.qq, { ...slot, revision: "r1", game: "zzz", role: {
    uid: String(12345678 + Number(slot.qq)), region: "prod_gf_cn", gameBiz: "nap_cn", nickname: "fixture",
  } } as unknown as ProfileRequestContext]));
  const written: string[] = [], requested: string[] = [];
  const hidden = new Set<string>();
  const grants = new Map<string, string>();
  let active = 0, maximum = 0;
  let read: (source: ProfileRequestContext) => Promise<void> = async () => {};
  const clientRead = async (source: ProfileRequestContext) => {
    requested.push(source.qq); active++; maximum = Math.max(maximum, active);
    try {
      expect(captchaManualAllowed()).toBe(false);
      await read(source);
      return { uid: source.role.uid, region: source.role.region, revision: sources.get(source.qq)!.revision,
        scheduleType: 1, status: "available", period: {
          start: "2026-01-01 00:00:00", end: "2099-01-01 00:00:00",
        }, overall: { score: 100 }, layers: [{ number: 5, teams: [{ avatars: [] }] }] };
    } finally { active--; }
  };
  const refresh = createZzzChallengeRankRefresh({ async savedRole(qq) { return sources.get(qq)!.role as never; }, async listCheckinProfiles(members) {
    expect(members).toEqual(new Set(slots.map(x => x.qq))); return slots as never;
  } }, { fetchZzzShiyu: clientRead, fetchZzzDeadly: clientRead, fetchZzzHoloBoss: clientRead,
    fetchZzzVoidFront: clientRead, fetchZzzClimbingTower: clientRead } as never,
  async qq => sources.get(qq));
  const store = { async mayRefresh(_group: string, type: string, profile: { qq: string }) {
    if (hidden.has(profile.qq)) return false;
    return type === "ABYSS" || type === "DEADLY" || grants.get(profile.qq) === "1";
  }, async remember(_group: string, _type: string, profile: { qq: string }) { written.push(profile.qq); return true; } };
  return { slots, sources, written, requested, hidden, grants, refresh, store,
    members: new Set(slots.map(x => x.qq)), setRead(fn: typeof read) { read = fn; }, maximum: () => maximum };
}

test("live challenge discovery reads existing group profiles without prior snapshots; isolates failures and bounds concurrency", async () => {
  const f = fixture(7);
  f.hidden.add("43");
  f.setRead(async source => { await Bun.sleep(5); if (source.qq === "44") throw new Error("network"); });
  const result = await withCaptchaInteraction(() => true, () => f.refresh(f.store as never, "77", "ABYSS", f.members,
    null, async () => {}, new AbortController().signal));
  expect(f.requested.sort()).toEqual(["42", "44", "45", "46", "47", "48"]);
  expect(f.written.sort()).toEqual(["42", "45", "46", "47", "48"]);
  expect(result.results.filter(x => x.status === "failed")).toHaveLength(1);
  expect(f.maximum()).toBeLessThanOrEqual(3);
  expect(result).toMatchObject({ count: 6, refreshed: 5, failed: 1 });
});

test("owned modes only refresh granted owners, while automatic cookie renewal remains usable", async () => {
  const f = fixture(2); f.grants.set("42", "1");
  f.setRead(async source => { f.sources.set(source.qq, { ...source, revision: "r2" }); });
  await f.refresh(f.store as never, "77", "HOLO_BOSS", f.members, null, async () => {}, new AbortController().signal);
  expect(f.requested).toEqual(["42"]); expect(f.written).toEqual(["42"]);
  expect(f.sources.get("42")!.revision).toBe("r2");
});

test("member departure, hiding and profile switching during reads discard results", async () => {
  for (const change of ["leave", "hide", "role"] as const) {
    const f = fixture(); let present = true;
    f.setRead(async source => {
      if (change === "leave") present = false;
      if (change === "hide") f.hidden.add(source.qq);
      if (change === "role") f.sources.set(source.qq, { ...source, role: { ...source.role, uid: "87654321" } });
    });
    await f.refresh(f.store as never, "77", "DEADLY", f.members, null,
      async () => { if (!present) throw new Error("left"); }, new AbortController().signal);
    expect(f.written).toEqual([]);
  }
});

test("lifecycle cancellation stops the group scan without writing a late response", async () => {
  const f = fixture(), controller = new AbortController(); f.setRead(async () => controller.abort());
  await expect(f.refresh(f.store as never, "77", "ABYSS", f.members, null, async () => {}, controller.signal)).rejects.toThrow();
  expect(f.written).toEqual([]);
});

test("successful reads without a rankable current result are not reported as failures or refreshed scores", async () => {
  const f = fixture();
  await f.refresh(f.store as never, "77", "DEADLY_HARD", f.members, null, async () => {}, new AbortController().signal)
    .then(result => expect(result).toMatchObject({ count: 1, refreshed: 0, failed: 0 }));
});
