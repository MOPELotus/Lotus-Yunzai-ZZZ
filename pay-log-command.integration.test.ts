import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createProfileStore, type ProfileRequestContext } from "@lotus-yunzai/account";
import { issueScopedBusinessIdentity } from "../../lib/scoped-business-identity.ts";
import { createModule } from "./index.ts";

test("充值链接从模块优先进入本人消费者，独立分页落在协议私有根且可重读", async () => {
  const root = await mkdtemp(join(tmpdir(), "lotus-zzz-pay-module-"));
  const abort = new AbortController();
  let source: ProfileRequestContext;
  const profiles = {
    async requestContext(owner: string) { expect(owner).toBe(source.qq); return source; },
    async savedRole(owner: string) { expect(owner).toBe(source.qq); return source.role; },
  } as unknown as ReturnType<typeof createProfileStore>;
  const scope = issueScopedBusinessIdentity({ protocolActor: "fixture-actor", authRevision: "fixture-revision", realmKey: "e".repeat(64), principal: "a".repeat(64),
    conversationKey: "private:fixture", dataRoot: root, store: profiles, storageOwnerKey: `qqbot_${"a".repeat(64)}`, current: () => !abort.signal.aborted, signal: abort.signal });
  source = { qq: scope.owner, profileId: 1, revision: "fixture-revision", game: "zzz",
    role: { uid: "100123456", region: "prod_gf_cn", gameBiz: "nap_cn", chosen: true, nickname: "fixture" },
    account: { stuid: "90042", ltuid: "90042", cookie: "account_id=90042;cookie_token=fixture", stokenCookie: "stuid=90042;stoken=fixture", stoken: "fixture", mid: "" }, device: {},
  } as ProfileRequestContext;
  const requests: string[] = [];
  const transport = async (url: URL, init: RequestInit) => {
    expect(init.method).toBe("GET");
    expect(url.hostname).toBe("public-operation-nap.mihoyo.com");
    requests.push(url.pathname + ":" + (url.searchParams.get("coin_type") ?? "info"));
    if (url.pathname.endsWith("/GetUserInfo")) return Response.json({ retcode: 0, data: { uid: source.role.uid, region: source.role.region, game_biz: source.role.gameBiz } });
    expect(url.pathname).toBe("/common/nap_self_help_query/Coin/GetList");
    if (url.searchParams.get("coin_type") === "monochrome_film") return Response.json({ retcode: 0, data: { list: Array.from({ length: 13 }, (_, i) => ({ id: String(i + 1), datetime: `2026-12-${String(i + 1).padStart(2, "0")} 12:00:00`, add_num: "60", reason: "充值" })) } });
    return Response.json({ retcode: 0, data: { list: [] } });
  };
  const module = createModule({ profileScope: scope, signal: abort.signal, lockFile: async () => ({ close() {} }), hoyoTransport: transport });
  const run = (normalizedMessage: string, extra = {}) => module.fallback(normalizedMessage, {
    profileOwner: scope, message_type: "private", normalizedMessage, reply() {}, ...extra,
  });
  const link = "https://webstatic.mihoyo.com/bill-record-user?authkey=fixture-pay-key&game_biz=nap_cn";
  try {
    expect(module.fallbackFeatures({ profileOwner: scope, normalizedMessage: link })).toEqual(["[zzz] 充值记录"]);
    const updated = await run(link);
    expect(updated).toContain("78.00 CNY");
    expect(updated).toContain("第 1/2 页");
    expect(updated).toContain("页2 档案1");
    expect(requests).toHaveLength(4);
    expect(requests.map(path => path.split(":").at(-1))).toEqual(["info", "monochrome_film", "battle_pass", "purchase_gift"]);
    expect(await run("%充值记录 页2 档案1", { message_type: "group" })).toContain("2026-12-01");
    expect(requests).toHaveLength(4);
    const saved: string[] = [];
    for await (const path of new Bun.Glob("zzz/pay-log/**/*.json").scan(root)) saved.push(await readFile(join(root, path), "utf8"));
    expect(saved).toHaveLength(1);
    expect(saved[0]).not.toContain("fixture-pay-key");
    expect(JSON.parse(saved[0]!).rows).toHaveLength(13);
    expect(await run(link, { message_type: "group" })).toContain("本人原生私聊");
    expect(await run(link, { isDelegated: true })).toBeUndefined();
    expect(requests).toHaveLength(4);
  } finally { abort.abort(); await module.dispose(); await rm(root, { recursive: true, force: true }); }
});
