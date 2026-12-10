import { test, expect } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import { opaqueZzzRankCandidates, opaqueZzzRankSubject, createOpaqueZzzPanelRanks, type OpaqueZzzGroupRankPolicy } from "./opaque-group-rank.ts";
import type { QqBotGroupProfile } from "../../lib/adapters/qqbot-group-profiles.ts";
import { createZzzShowcaseClient } from "./enka-showcase.ts";
import { zzzPanelRankCommand } from "./panel-rank-model.ts";

function member(principal: string, uid: string, revision = "fixture-v1"): QqBotGroupProfile {
  return { owner: `qqbot_${principal}`, principal, profileId: 1, role: { uid, region: "prod_gf_cn", gameBiz: "nap_cn", nickname: "fixture" }, revision,
    roleOwned: false, observedAt: Date.now(), current: () => true, verify: async () => {} };
}

test("opaque group rank candidates reject legacy owners and ambiguous bindings, keeping role dedupe separate", () => {
  const first = member("a".repeat(64), "12345678"), other = member("b".repeat(64), "23456789");
  expect(opaqueZzzRankSubject(first)).toMatch(/^[a-f0-9]{64}$/u);
  expect(opaqueZzzRankSubject({ ...first, owner: "42" })).toBeUndefined();
  expect(opaqueZzzRankSubject({ ...first, principal: other.principal })).toBeUndefined();
  expect(opaqueZzzRankSubject({ ...first, profileId: 0 })).toBeUndefined();
  expect(opaqueZzzRankCandidates([first, other])).toHaveLength(2);
  expect(opaqueZzzRankCandidates([first, { ...other, role: first.role }])).toHaveLength(1);
  expect(() => opaqueZzzRankCandidates([first, { ...first, revision: "different" }])).toThrow("ambiguous");
  expect(() => opaqueZzzRankCandidates(Array(10001).fill(first))).toThrow("limit");
});

test("opaque panel ranks read only verified public showcases, honor private visibility and discard departed winners", async () => {
  const root = await mkdtemp(join(tmpdir(), "zzz-opaque-group-"));
  const abort = new AbortController(), principal = "a".repeat(64);
  const scope = issueScopedBusinessIdentity({protocolActor:"fixture-actor", authRevision: "fixture", realmKey: "e".repeat(64), principal, conversationKey: "synthetic-group",
    storageOwnerKey: `qqbot_${principal}`, dataRoot: root, store: {} as never, current: () => !abort.signal.aborted, signal: abort.signal });
  const first = member(principal, "12345678"), other = member("b".repeat(64), "23456789");
  let listed = [first, other], now = 1_000, removeDuringRender = false;
  const hidden = new Set<string>(), requests: string[] = [];
  const provider = { groupEnabled: async () => true, setGroupEnabled: async () => true, conversationKey: scope.conversationKey, stateKey: "fixture-group-state", complete: true, membership: { kind: "group" as const, id: "opaque-group" }, isVisible: async (game: string, owner: string) => !hidden.has(`${owner}:1`), setVisibility: async (_game: string, enabled: boolean) => { if (enabled) hidden.delete(`${scope.owner}:1`); else hidden.add(`${scope.owner}:1`); return true; }, current: () => !abort.signal.aborted, verify: scope.verify, async list() { return listed; } };
  const policy: OpaqueZzzGroupRankPolicy = { current: scope.current, verify: scope.verify,
    async visible(owner, id) { return !hidden.has(`${owner}:${id}`); }, async setVisible(owner, id, enabled) { if (enabled) hidden.delete(`${owner}:${id}`); else hidden.add(`${owner}:${id}`); } };
  const showcase = createZzzShowcaseClient(async (url, init) => {
    expect(new Headers(init.headers).has("cookie")).toBe(false);
    expect(init.credentials).toBe("omit");
    const uid = url.pathname.split("/").at(-1)!;
    requests.push(uid); now += 1000;
    return Response.json({ uid, region: "prod_gf_cn", ttl: 120, PlayerInfo: { SocialDetail: { ProfileDetail: { Uid: uid } }, ShowcaseDetail: { AvatarList: [{
      Id: 1011, Level: 60, TalentLevel: 2, Weapon: { Id: 13101, Level: 60, UpgradeLevel: 1, BreakLevel: 5 }, EquippedList: [{ Slot: 1, Equipment: { Id: 31041, Level: 15,
        MainPropertyList: [{ PropertyId: 11103, PropertyValue: 550 }], RandomPropertyList: [{ PropertyId: 20103, PropertyValue: 240, PropertyLevel: uid === other.role.uid ? 5 : 1 }] } }],
    }] } } });
  }, () => now);
  const png = Buffer.from("fixture-image");
  const query = createOpaqueZzzPanelRanks(scope, provider, scope.signal, showcase, policy, {
    async renderStrongest(_avatar, uid) { expect(uid).toBe(other.role.uid); if (removeDuringRender) listed = [first]; return { png } as never; },
    async renderRank(_title, rows) { expect(rows.every(row => row.qq === undefined)).toBe(true); return { png } as never; },
  });
  try {
    const strongest = zzzPanelRankCommand("%最强安比")!;
    const received = await query({}, strongest);
    expect(received).toEqual([expect.stringContaining(other.role.uid), { type: "image", file: png }]);
    expect(requests).toEqual([first.role.uid, other.role.uid]);
    await query({}, zzzPanelRankCommand("%隐藏角色面板排名")!);
    expect(hidden.has(`${scope.owner}:1`)).toBe(true);
    await query({}, zzzPanelRankCommand("%安比排名")!);
    expect(requests.at(-1)).toBe(other.role.uid);
    await query({}, zzzPanelRankCommand("%显示角色面板排名")!);
    removeDuringRender = true;
    expect(await query({}, strongest)).toContain("已变化");
    abort.abort();
    const before = requests.length;
    await query({}, strongest);
    expect(requests.length).toBe(before);
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});

test("opaque challenge boards re-read member visibility and do not leak owner hashes into templates", async () => {
  const { createOpaqueZzzChallengeRanks } = await import("./opaque-group-challenge.ts");
  const { normalizeZzzClimbingTower } = await import("@lotus-yunzai/hoyo-client");
  const root = await mkdtemp(join(tmpdir(), "zzz-opaque-challenge-"));
  const abort = new AbortController(), principal = "a".repeat(64);
  const scope = issueScopedBusinessIdentity({ protocolActor: "fixture-actor", authRevision: "fixture", realmKey: "e".repeat(64), principal, conversationKey: "synthetic-group",
    storageOwnerKey: `qqbot_${principal}`, dataRoot: root, store: {} as never, current: () => !abort.signal.aborted, signal: abort.signal });
  const first = member(principal, "12345678"), other = member("b".repeat(64), "23456789");
  let listed = [first, other], enabled = true, hideDuringRender = false;
  const hidden = new Set<string>();
  const provider = { conversationKey: scope.conversationKey, stateKey: "fixture", membership: { kind: "group" as const, id: "synthetic-group" }, complete: true,
    current: scope.current, verify: scope.verify, list: async () => listed.filter(entry => !hidden.has(entry.owner)),
    isVisible: async (_game: string, owner: string) => !hidden.has(owner), setVisibility: async (_game: string, visibility: boolean) => { if (visibility) hidden.delete(scope.owner); else hidden.add(scope.owner); return true; },
    groupEnabled: async () => enabled, setGroupEnabled: async (_game: string, value: boolean) => { enabled = value; return true; } };
  let reads = 0;
  const ranks = createOpaqueZzzChallengeRanks(scope, provider, scope.signal, async binding => {
    reads++;
    return normalizeZzzClimbingTower({ climbing_tower_s1: { climbing_tower_layer: binding === first ? 20 : 30 } }, binding.role);
  }, { async render(_mode, rows) {
    expect(rows.map(row => row.uid)).toEqual([other.role.uid, first.role.uid]);
    expect(rows.every(row => row.qq === "" && !row.nickname.includes("qqbot_"))).toBe(true);
    if (hideDuringRender) hidden.add(other.owner);
    return { png: Buffer.from("fixture") } as never;
  } });
  try {
    const command = { kind: "board" as const, mode: "CLIMBING_TOWER_S1" as const };
    expect(await ranks({}, command)).toEqual([expect.stringContaining("有效 2"), { type: "image", file: Buffer.from("fixture") }]);
    hideDuringRender = true;
    expect(await ranks({}, command)).toContain("已变化");
    const before = reads;
    enabled = false;
    expect(await ranks({}, command)).toContain("已关闭");
    expect(reads).toBe(before);
    expect(await ranks({}, { kind: "admin-toggle", enabled: true })).toContain("没有");
    await ranks({}, { kind: "visibility", enabled: false, types: ["ABYSS"], profileId: 1 });
    expect(hidden.has(scope.owner)).toBe(true);
    await ranks({}, { kind: "visibility", enabled: true, types: ["ABYSS"], profileId: 1 });
    expect(hidden.has(scope.owner)).toBe(false);
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});

test("opaque challenge reader uses only caller archive, fixed public target and rejects mixed-realm routes", async () => {
  const { createOpaqueZzzChallengeReader } = await import("./opaque-group-challenge-reader.ts");
  const { createHoyoClient } = await import("@lotus-yunzai/hoyo-client");
  const root = await mkdtemp(join(tmpdir(), "zzz-opaque-caller-"));
  const abort = new AbortController(), principal = "a".repeat(64), owner = `qqbot_${principal}`;
  let source: import("@lotus-yunzai/account").ProfileRequestContext;
  let archiveReads = 0, network = 0;
  const scope = issueScopedBusinessIdentity({ protocolActor: "fixture-actor", authRevision: "fixture", realmKey: "e".repeat(64), principal, conversationKey: "synthetic-group",
    storageOwnerKey: owner, dataRoot: root, store: { async requestSelectedContext(requestedOwner: string, id: number, game: string) { archiveReads++; expect([requestedOwner, id, game]).toEqual([owner, 1, "zzz"]); return source; }, async roleCatalog(requestedOwner: string, id: number, options: unknown) { expect([requestedOwner, id, options]).toEqual([owner, 1, { ownedOnly: true }]); return { revision: source.revision, catalog: { zzz: [source.role] } }; } } as never,
    current: () => !abort.signal.aborted, signal: abort.signal });
  source = { qq: owner, profileId: 1, game: "zzz", revision: "fixture", role: { uid: "12345678", region: "prod_gf_cn", gameBiz: "nap_cn", nickname: "caller", chosen: true },
    account: { cookie: "ltuid=42;ltoken=caller-only" }, device: { id: "fixture-device", fp: "fixture-fp" } } as typeof source;
  const target = member("b".repeat(64), "23456789");
  const client = createHoyoClient(async (url, init) => {
    network++; expect(url.searchParams.get("role_id")).toBe(target.role.uid);
    expect(new Headers(init.headers).get("cookie")).toBe(source.account.cookie);
    return Response.json({ retcode: 0, data: { hadal_ver: "v2", hadal_info_v2: null } });
  });
  const read = createOpaqueZzzChallengeReader(scope, scope.store, client);
  try {
    expect(await read(target, "ABYSS", scope.signal)).toEqual({ uid: target.role.uid, region: target.role.region, scheduleType: 1, status: "empty", layers: [] });
    expect(archiveReads).toBeGreaterThan(1); expect(network).toBe(1);
    await expect(read({ ...target, role: { ...target.role, uid: "1000000042", region: "prod_gf_us", gameBiz: "nap_global" } }, "ABYSS", scope.signal)).rejects.toThrow("realm-mismatch");
    expect(network).toBe(1);
    abort.abort(); await expect(read(target, "ABYSS", scope.signal)).rejects.toThrow(); expect(network).toBe(1);
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});

test("a bounded group query reports timeout while scope revocation discards output", async () => {
  const { createOpaqueZzzChallengeRanks } = await import("./opaque-group-challenge.ts");
  const root = await mkdtemp(join(tmpdir(), "zzz-opaque-timeout-")), abort = new AbortController(), principal = "a".repeat(64);
  const scope = issueScopedBusinessIdentity({ protocolActor: "fixture-actor", authRevision: "fixture", realmKey: "e".repeat(64), principal, conversationKey: "synthetic-group", storageOwnerKey: `qqbot_${principal}`, dataRoot: root, store: {} as never, current: () => !abort.signal.aborted, signal: abort.signal });
  const provider = { conversationKey: scope.conversationKey, stateKey: "fixture", complete: true, membership: { kind: "group" as const, id: "synthetic-group" }, current: scope.current, verify: scope.verify,
    async list() { await new Promise(resolve => setTimeout(resolve, 20)); return [member(principal, "12345678")]; }, isVisible: async () => true, setVisibility: async () => true, groupEnabled: async () => true, setGroupEnabled: async () => true };
  try {
    const panel = createOpaqueZzzPanelRanks(scope, provider, scope.signal, createZzzShowcaseClient(async () => { throw new Error("must not request"); }), undefined, { timeoutMs: 5 });
    expect(await panel({}, zzzPanelRankCommand("%最强安比")!)).toContain("超时");
    const challenges = createOpaqueZzzChallengeRanks(scope, provider, scope.signal, async () => { throw new Error("must not request"); }, { timeoutMs: 5 });
    expect(await challenges({}, { kind: "board", mode: "ABYSS" })).toContain("超时");
    abort.abort();
    expect(await panel({}, zzzPanelRankCommand("%最强安比")!)).toBeUndefined();
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});

test("caller-owned selected and secondary roles never publish private challenge data to a group", async () => {
  const { createOpaqueZzzChallengeReader } = await import("./opaque-group-challenge-reader.ts");
  const { createOpaqueZzzChallengeRanks } = await import("./opaque-group-challenge.ts");
  const root = await mkdtemp(join(tmpdir(), "zzz-private-challenge-denied-")), abort = new AbortController(), principal = "a".repeat(64), owner = `qqbot_${principal}`;
  const selected = { uid: "12345678", region: "prod_gf_cn", gameBiz: "nap_cn", nickname: "caller", chosen: true };
  const secondary = { ...selected, uid: "23456789" };
  const source = { qq: owner, profileId: 1, game: "zzz", revision: "fixture", role: selected } as import("@lotus-yunzai/account").ProfileRequestContext;
  let catalogMissing = false, network = 0, rendered = 0;
  const scope = issueScopedBusinessIdentity({ protocolActor: "fixture-actor", authRevision: "fixture", realmKey: "e".repeat(64), principal, conversationKey: "synthetic-group", storageOwnerKey: owner, dataRoot: root,
    store: { async requestSelectedContext() { return source; }, async roleCatalog(requestedOwner: string, id: number, options: unknown) {
      expect([requestedOwner, id, options]).toEqual([owner, 1, { ownedOnly: true }]);
      if (catalogMissing) throw Error("catalog unavailable");
      return { revision: source.revision, catalog: { zzz: [selected, secondary] } };
    } } as never, current: () => !abort.signal.aborted, signal: abort.signal });
  const client = { async fetchPublicZzzShiyu() { network++; throw Error("private endpoint response must never be requested"); } } as never;
  const read = createOpaqueZzzChallengeReader(scope, scope.store, client);
  const own = member(principal, selected.uid), secondaryOwnedByAnotherPrincipal = member("b".repeat(64), secondary.uid);
  const provider = { conversationKey: scope.conversationKey, stateKey: "fixture", complete: true, membership: { kind: "group" as const, id: "fixture" }, current: scope.current, verify: scope.verify,
    list: async () => [own, secondaryOwnedByAnotherPrincipal], isVisible: async () => true, setVisibility: async () => true, groupEnabled: async () => true, setGroupEnabled: async () => true };
  const rank = createOpaqueZzzChallengeRanks(scope, provider, scope.signal, read, { async render() { rendered++; throw Error("private scores must never render"); } });
  try {
    expect(await read(own, "ABYSS", scope.signal)).toBeUndefined();
    expect(await read(secondaryOwnedByAnotherPrincipal, "ABYSS", scope.signal)).toBeUndefined();
    expect(await rank({}, { kind: "board", mode: "ABYSS" })).toContain("暂无");
    expect(network).toBe(0); expect(rendered).toBe(0);
    catalogMissing = true;
    expect(await read(own, "ABYSS", scope.signal)).toBeUndefined();
    expect(await read(member("c".repeat(64), "34567890"), "ABYSS", scope.signal)).toBeUndefined();
    expect(network).toBe(0);
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});
