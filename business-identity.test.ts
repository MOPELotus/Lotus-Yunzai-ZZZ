import { protocolConversationKey } from "../../lib/adapters/optional-protocol.ts";
import { test, expect } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProfileStore, type ProfileRequestContext } from "@lotus-yunzai/account";
import { issueScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import { bindZzzBusinessScope, ZzzBusinessOwner, ZzzBusinessDirectory } from "./business-identity.ts";
import { createZzzInventoryQuery } from "./tuning-inventory-command.ts";
import { createZzzPanelOriginalLedger } from "./panel-original.ts";
import { createZzzGachaLinkSession } from "./gacha-link-session.ts";
import { createScopedZzzReminderStore } from "./scoped-reminder-store.ts";
import { updateScopedZzzPanelSettings, readScopedZzzPanelSettings } from "./scoped-panel-settings.ts";
import type { ProtocolIncomingMessage } from "../../lib/adapters/optional-protocol.ts";

function fixture(root: string, store = createProfileStore(join(root, "profiles")), options: { permissions?: readonly ("game-settings" | "host-maintenance")[]; conversationKey?: string } = {}) {
  const abort = new AbortController();
  const scope = issueScopedBusinessIdentity({ protocolActor: "opaque-actor", authRevision: "synthetic-r1", realmKey: "e".repeat(64), principal: "a".repeat(64), conversationKey: options.conversationKey ?? "private:test", permissions: options.permissions,
    dataRoot: root, store, storageOwnerKey: `qqbot_${"a".repeat(64)}`, current: () => !abort.signal.aborted, signal: abort.signal });
  bindZzzBusinessScope(scope.store, scope);
  return { scope, abort };
}
test("opaque identities require runtime capability and exact private service binding", () => {
  const { scope, abort } = fixture("/var/tmp/zzz-scoped-test");
  expect(ZzzBusinessOwner({ profileOwner: scope }, scope.store)).toBe(scope.owner);
  expect(ZzzBusinessOwner({ profileOwner: { ...scope } }, scope.store)).toBeUndefined();
  expect(ZzzBusinessOwner({ user_id: 42 }, scope.store)).toBeUndefined();
  expect(ZzzBusinessOwner({ profileOwner: scope, isDelegated: true }, scope.store)).toBeUndefined();
  expect(ZzzBusinessDirectory(scope.store, "panels", "/old")).toBe("/var/tmp/zzz-scoped-test/zzz/panels");
  expect(() => ZzzBusinessDirectory(scope.store, "../other", "/old")).toThrow();
  abort.abort();
  expect(ZzzBusinessOwner({ profileOwner: scope }, scope.store)).toBeUndefined();
});
test("owned inventory uses opaque owner with no QQ user or bot ID and discards detached capability", async () => {
  let calls = 0;
  let source: ProfileRequestContext;
  const store = { async requestSelectedContext(owner: string) { expect(owner).toBe(source.qq); return source; } } as unknown as ReturnType<typeof createProfileStore>;
  const { scope, abort } = fixture("/var/tmp/zzz-scoped-inventory", store);
  source = { qq: scope.owner, profileId: 1, game: "zzz", revision: "test", role: { uid: "123456789", region: "prod_gf_cn", gameBiz: "nap_cn", chosen: true, nickname: "Scoped fixture" }, account: { cookie: "account_id=42; cookie_token=test" }, device: {} } as ProfileRequestContext;
  const query = createZzzInventoryQuery(scope.store, { async fetchZzzTuningInventory() { calls++; return { uid: source.role.uid, revision: source.revision, inventory: { polychrome: 10 }, fetchedAt: "", refreshedCookie: false }; } }, scope.signal,
    async model => { expect(model.qq).toBe(scope.owner); throw new Error("text verification"); });
  expect(await query(1, { profileOwner: scope, message_type: "private" })).toContain("菲林：10");
  expect(calls).toBe(1);
  abort.abort();
  await query(1, { profileOwner: scope, message_type: "private" });
  expect(calls).toBe(1);
});
test("opaque original receipts bind actor, conversation and arbitrary string message ID", async () => {
  const incoming: ProtocolIncomingMessage = { scope: { adapter: "qqbot", instance: "fixture", platform: "qq", account: "fixture-app" }, conversation: { kind: "private", id: "fixture-peer" }, actor: "opaque-actor", messageId: "incoming", parts: [], replyTo: "message/with:opaque-id" };
  const { scope, abort } = fixture("/var/tmp/zzz-scoped-original", undefined, { conversationKey: protocolConversationKey(incoming) });
  const ctx = { profileOwner: scope, protocolMessage: incoming, message_type: "private" };
  const ledger = createZzzPanelOriginalLedger(undefined, scope.signal);
  const binding = { profileId: 1, uid: "123456789", region: "prod_gf_cn" };
  const original = { path: "images/role/IconRole1011.png", sha256: "1".repeat(64) };
  await ledger.delivered(ctx, { id: incoming.replyTo!, conversationKey: scope.conversationKey, actor: incoming.actor, scope: incoming.scope, conversation: incoming.conversation }, binding, original);
  expect((await ledger.find(ctx, incoming.replyTo))?.uid).toBe(binding.uid);
  expect(await ledger.find({ ...ctx, profileOwner: { ...scope } }, incoming.replyTo)).toBeUndefined();
  expect(await ledger.find({ ...ctx, protocolMessage: { ...incoming, actor: "someone-else" } }, incoming.replyTo)).toBeUndefined();
  abort.abort();
  expect(await ledger.find(ctx, incoming.replyTo)).toBeUndefined();
});
test("private settings persist in isolated roots and never fall back to another principal", async () => {
  const root = await mkdtemp(join(tmpdir(), "zzz-scoped-settings-"));
  const { scope, abort } = fixture(root);
  try {
    await updateScopedZzzPanelSettings(scope, { roleInterval: 1000, recallMsg: 5 });
    expect(await readScopedZzzPanelSettings(scope)).toEqual({ roleInterval: 1000, recallMsg: 5 });
    const store = createScopedZzzReminderStore(scope, join(root, "zzz", "reminders.json"));
    await store.updateUser(scope.owner, user => ({ ...user, deadlyStars: 9 }));
    expect(await store.user(scope.owner)).toMatchObject({ enable: false, deadlyStars: 9 });
    await expect(store.user("42")).rejects.toThrow("owner-mismatch");
    abort.abort();
    await expect(updateScopedZzzPanelSettings(scope, { recallMsg: 6 })).rejects.toThrow();
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});
test("link prompts require resolver for opaque capabilities and do not accept forged fallback QQ", async () => {
  const { scope, abort } = fixture("/var/tmp/zzz-scoped-link");
  let reads = 0;
  const session = createZzzGachaLinkSession({ signal: scope.signal,
    resolveOwner: context => ZzzBusinessOwner(context, scope.store) ? { owner: scope.owner, scopeKey: scope.conversationKey, signal: scope.signal, verify: scope.verify } : undefined,
    async savedRole(owner) { reads++; expect(owner).toBe(scope.owner); return { uid: "123456789", region: "prod_gf_cn", gameBiz: "nap_cn", chosen: true, nickname: "fixture" }; }, async importLink() { throw new Error("no actual request"); } });
  expect(await session({ profileOwner: scope, message_type: "private", normalizedMessage: "", reply() {} }, 1)).toContain("链接");
  await session({ profileOwner: { ...scope }, user_id: 42, self_id: 99, message_type: "private", normalizedMessage: "", reply() {} }, 1);
  expect(reads).toBe(1);
  abort.abort();
});

test("durable reminder subscription, restart and ambiguous delivery are isolated and deduplicated", async () => {
  const { createZzzChallengeReminders } = await import("./challenge-reminder.ts");
  const { createScopedZzzReminderWorker } = await import("./scoped-reminder-runtime.ts");
  const root = await mkdtemp(join(tmpdir(), "zzz-scoped-durable-"));
  let source: ProfileRequestContext;
  const store = { async requestSelectedContext(owner: string) { expect(owner).toBe(source.qq); return source; } } as unknown as ReturnType<typeof createProfileStore>;
  const { scope, abort } = fixture(root, store);
  source = { qq: scope.owner, profileId: 1, game: "zzz", revision: "v1", role: { uid: "123456789", region: "prod_gf_cn", gameBiz: "nap_cn", chosen: true } } as ProfileRequestContext;
  let sent = 0, subscribed = 0, removed = 0;
  const client = { async fetchZzzChallengeStatus() { return { revision: source.revision,
    shiyu: { status: "fulfilled", value: { status: "empty", uid: source.role.uid, region: source.role.region, clearedSRanks: 0 } },
    deadly: { status: "fulfilled", value: { status: "empty", uid: source.role.uid, region: source.role.region, totalStars: 0 } } }; } } as unknown as ReturnType<typeof import("@lotus-yunzai/hoyo-client").createProfileHoyoClient>;
  try {
    const command = createZzzChallengeReminders(scope.store, client, scope.signal);
    const delivery = { available: true, async subscribe(task: { type: string }) { expect(task.type).toBe("zzz-reminder"); subscribed++; return true; }, async unsubscribe() { removed++; return true; } };
    const context = { profileOwner: scope, protocolDelivery: delivery, message_type: "private", reply() {} };
    expect(await command(context, { kind: "enable", global: false, enabled: true })).toContain("开启");
    expect(subscribed).toBe(1);
    const file = join(root, "zzz", "reminders.json");
    const task = { payload: {}, signal: scope.signal, async notify() { sent++; return { status: "unknown" as const }; } };
    const now = () => Date.parse("2026-12-10T20:01:00+08:00");
    await createScopedZzzReminderWorker(scope, scope.store, client, file, now)(task);
    expect(sent).toBe(1);
    await createScopedZzzReminderWorker(scope, scope.store, client, file, now)(task);
    expect(sent).toBe(1);
    await command(context, { kind: "enable", global: false, enabled: false });
    expect(removed).toBe(1);
    await createScopedZzzReminderWorker(scope, scope.store, client, file, now)(task);
    expect(sent).toBe(1);
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});

test("every personal module route reaches its scoped profile instead of rejecting missing numeric QQ", async () => {
  const { createModule } = await import("./index.ts");
  const { ProfileError } = await import("@lotus-yunzai/account");
  const root = await mkdtemp(join(tmpdir(), "zzz-scoped-routing-"));
  const reads: string[] = [];
  const failedRead = async (owner: string) => { reads.push(owner); throw new ProfileError("missing", "synthetic profile missing"); };
  const raw = { requestSelectedContext: failedRead, requestContext: failedRead, savedRole: failedRead } as unknown as ReturnType<typeof createProfileStore>;
  const { scope, abort } = fixture(root, raw);
  const module = createModule({ profileScope: scope, signal: scope.signal, lockFile: async () => ({ close() {} }), hoyoTransport: async () => { throw new Error("unexpected network"); } });
  const routes = ["#母带", "%卡片", "%邦布", "%月报", "%探索", "%迷宫", "%式舆", "%危局", "%拟境", "%临界", "%爬塔", "%枯萎", "%迷失", "%抽卡记录", "%更新抽卡记录", "%获取抽卡链接", "%抽卡链接", "%查询挑战状态", "%更新面板"];
  try {
    for (const name of routes) {
      const before = reads.length;
      const reply = await module.fallback(name, { profileOwner: scope, message_type: "private", normalizedMessage: name, reply() {} });
      expect(reply, name).toBeDefined();
      expect(reads.length, name).toBeGreaterThan(before);
      expect(reads.at(-1), name).toBe(scope.owner);
    }
  } finally { abort.abort(); await module.dispose(); await rm(root, { recursive: true, force: true }); }
});

test("showcase archives persist opaque owners only under the private root and stop after detach", async () => {
  const { createZzzShowcaseStorage } = await import("./panel-storage.ts");
  const { readFile } = await import("node:fs/promises");
  const root = await mkdtemp(join(tmpdir(), "zzz-scoped-archive-"));
  const { scope, abort } = fixture(root);
  const directory = ZzzBusinessDirectory(scope.store, "showcases", "/forbidden-legacy");
  const archive = createZzzShowcaseStorage(async () => ({ close() {} }), directory, scope);
  const identity = { qq: scope.owner, uid: "123456789", region: "prod_gf_cn" };
  try {
    await archive.replace(identity, [], 1000, scope.verify);
    expect(await archive.read(identity)).toEqual([]);
    expect(JSON.parse(await readFile(join(directory, identity.region, scope.owner, `${identity.uid}.json`), "utf8"))).toMatchObject({ version: 1, uid: identity.uid, avatars: [] });
    await expect(archive.read({ ...identity, qq: "42" })).rejects.toThrow();
    abort.abort();
    await expect(archive.read(identity)).rejects.toThrow();
  } finally { abort.abort(); await rm(root, { recursive: true, force: true }); }
});

test("scoped alias management writes only private overrides and all readers resolve the same private alias", async () => {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const { createZzzRoleAliasCommands } = await import("./role-alias-command.ts");
  const { readZzzRoleAliases, zzzRoleAlias } = await import("./role-alias.ts");
  const root = await mkdtemp(join(tmpdir(), "zzz-private-alias-"));
  const { scope, abort } = fixture(join(root, "first"), undefined, { permissions: ["game-settings"] });
  const other = fixture(join(root, "second"));
  const before = Bun.env.LOTUS_ATLAS_DATA_DIR, redis = globalThis.redis;
  let globalAccess = 0;
  try {
    globalThis.redis = { async hGetAll() { globalAccess++; throw new Error("global alias access forbidden"); }, async eval() { globalAccess++; throw new Error("global alias mutation forbidden"); } } as unknown as NonNullable<typeof globalThis.redis>;
    const atlas = join(root, "atlas");
    await mkdir(atlas);
    await writeFile(join(atlas, "map.json"), JSON.stringify({ games: { zzz: { locales: { zh: { pages: {
      character: { version: "fixture", recordCount: 1, records: { "1011": { id: "1011", name: "安比", path: "items/1011.json" } } },
    } } } } } }));
    Bun.env.LOTUS_ATLAS_DATA_DIR = atlas;
    const manage = createZzzRoleAliasCommands(scope.signal, scope);
    expect(await manage({ profileOwner: other.scope, message_type: "private" }, { kind: "add", role: "安比", alias: "跨域测试别名" })).toBeUndefined();
    const reply = await manage({ profileOwner: scope, message_type: "private" }, { kind: "add", role: "安比", alias: "私域测试别名" });
    expect(reply).toContain("私域测试别名");
    expect(zzzRoleAlias(await readZzzRoleAliases(undefined, scope), "私域测试别名")).toBe("安比");
    expect(zzzRoleAlias(await readZzzRoleAliases(undefined, other.scope), "私域测试别名")).toBeUndefined();
    for (const alias of ["constructor", "__proto__"]) {
      expect(await manage({ profileOwner: scope, message_type: "private" }, { kind: "add", role: "安比", alias })).toContain(alias);
      expect(zzzRoleAlias(await readZzzRoleAliases(undefined, scope), alias)).toBe("安比");
    }
    expect(globalAccess).toBe(0);
  } finally {
    abort.abort(); other.abort.abort(); globalThis.redis = redis;
    if (before === undefined) delete Bun.env.LOTUS_ATLAS_DATA_DIR; else Bun.env.LOTUS_ATLAS_DATA_DIR = before;
    await rm(root, { recursive: true, force: true });
  }
});

test("private gallery uploads and listing receipts never use the legacy QQ gallery or Redis", async () => {
  const { mkdir, writeFile, readdir } = await import("node:fs/promises");
  const { createZzzRoleGallery } = await import("./role-gallery.ts");
  const root = await mkdtemp(join(tmpdir(), "zzz-private-gallery-"));
  const { scope, abort } = fixture(join(root, "private"), undefined, { permissions: ["game-settings"] });
  const saved = { atlas: Bun.env.LOTUS_ATLAS_DATA_DIR, gallery: Bun.env.LOTUS_CHARACTER_GALLERY_DIR }, redis = globalThis.redis;
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6Tp8AAAAASUVORK5CYII=", "base64");
  try {
    const atlas = join(root, "atlas"), legacy = join(root, "legacy");
    await mkdir(atlas); await mkdir(legacy);
    await writeFile(join(atlas, "map.json"), JSON.stringify({ games: { zzz: { locales: { zh: { pages: {
      character: { version: "fixture", recordCount: 1, records: { "1011": { id: "1011", name: "安比", path: "items/1011.json" } } },
    } } } } } }));
    Bun.env.LOTUS_ATLAS_DATA_DIR = atlas; Bun.env.LOTUS_CHARACTER_GALLERY_DIR = legacy;
    globalThis.redis = new Proxy({}, { get() { throw new Error("legacy Redis must not be accessed"); } }) as NonNullable<typeof globalThis.redis>;
    const query = createZzzRoleGallery(scope.signal, scope);
    const context = { profileOwner: scope, message_type: "private", readCharacterGalleryImages: async () => [png], forward: async () => true };
    expect(await query(context, { kind: "add", role: "安比" })).toContain("添加 1");
    expect((await readdir(join(root, "private", "zzz", "gallery", "zzz-character", "安比"))).length).toBe(1);
    expect(await readdir(legacy)).toEqual([]);
    expect(await query(context, { kind: "list", role: "安比", page: 1 })).toEqual([]);
    expect(await query(context, { kind: "remove", role: "安比", ids: [1] })).toContain("1");
  } finally {
    abort.abort(); globalThis.redis = redis;
    for (const [key, value] of [["LOTUS_ATLAS_DATA_DIR", saved.atlas], ["LOTUS_CHARACTER_GALLERY_DIR", saved.gallery]] as const) { if (value === undefined) delete Bun.env[key]; else Bun.env[key] = value; }
    await rm(root, { recursive: true, force: true });
  }
});
