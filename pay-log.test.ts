import { expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { withGameCommandProfiles, type ProfileRequestContext } from "@lotus-yunzai/account";
import { CustomerServicePayLogError, type CustomerServicePayLog, type CustomerServicePayRole, type CustomerServicePayRow } from "../../packages/hoyo-client/customer-service-pay-log.ts";
import { createZzzPayLogCommand, matchZzzPayLog } from "./pay-log-command.ts";
import { classifyZzzPayRow, mergeZzzPayLog, parseZzzPayLog, summarizeZzzPayLog, zzzPayLogText } from "./pay-log-model.ts";

const cn: CustomerServicePayRole = { game: "zzz", uid: "100123456", region: "prod_gf_cn", gameBiz: "nap_cn" };
const os: CustomerServicePayRole = { game: "zzz", uid: "1301234567", region: "prod_gf_us", gameBiz: "nap_global" };
const row = (key = "1", amount = 60, label = "充值", kind: CustomerServicePayRow["kind"] = "income"): CustomerServicePayRow => ({ key: `${kind}:${key}`, kind, amount, label, time: "2026-12-24 12:00:00" });
const log = (role = cn, rows = [row()]): CustomerServicePayLog => ({ version: 2, ...role, updated: 100, rows });
const link = (role = cn, auth = "fixture-authorization") => `https://${role.gameBiz.endsWith("_global") ? "cs.hoyoverse.com" : "webstatic.mihoyo.com"}/bill-record-user?authkey=${auth}&game_biz=${role.gameBiz}`;
const match = (text: string) => { const value = matchZzzPayLog(text); if (!value) throw new Error("fixture-command-not-matched"); return value; };
function source(role = cn): ProfileRequestContext {
  return { game: "zzz", qq: "42", profileId: 1, role, revision: "revision-1", device: {},
    account: { stuid: "90042", ltuid: "90042", cookie: "account_id=90042;cookie_token=fixture", stokenCookie: "stuid=90042;stoken=fixture", stoken: "fixture", mid: "" },
    ...(role.gameBiz.endsWith("_global") && { international: { accountId: "90042", realm: "SG", cookie: "fixture", passportCookie: "fixture", deviceId: "fixture-device", language: "zh-cn" } }) } as unknown as ProfileRequestContext;
}
const lifecycle = () => new AbortController();
const context = (signal: AbortSignal) => ({ user_id: 42, self_id: 99, message_type: "private", privateCredentialSignal: signal });
async function fixture(run: (directory: string) => Promise<void>) { const dir = await mkdtemp(join(tmpdir(), "lotus-zzz-pay-")); try { await run(dir); } finally { await rm(dir, { recursive: true, force: true }); } }
const lockFile = async () => ({ close() {} });

test("zzz pay-log matcher separates game and accepts page/profile/link commands", () => {
  expect(match("#绝区零充值记录 页2 档案2")).toEqual({ kind: "read", page: 2, profileId: 2 });
  expect(match("#绝区零更新充值记录 档案2")).toEqual({ kind: "update", profileId: 2 });
  expect(match(link())).toMatchObject({ kind: "authorize", authorization: "fixture-authorization" });
  expect(matchZzzPayLog(link().replace("nap_cn", "hk4e_cn"))).toBeUndefined();
  expect(matchZzzPayLog("#充值记录")).toBeUndefined();
});
test("zzz archive validates role, real dates, keys and immutable duplicate content", () => {
  expect(mergeZzzPayLog(log(), log(cn, [row(), row("2")])).rows).toHaveLength(2);
  expect(() => mergeZzzPayLog(log(), log(cn, [row("1", 120)]))).toThrow();
  expect(() => parseZzzPayLog(log(os), cn)).toThrow();
  expect(() => parseZzzPayLog(log(cn, [{ ...row(), time: "2026-02-30 00:00:00" }]), cn)).toThrow();
  expect(() => parseZzzPayLog(log(cn, [row(), row()]), cn)).toThrow();
});
test("zzz reference estimation distinguishes top-up, pass, monthly and unpriced entries", () => {
  const rows = [row("1", 300, "购买绳网会员"), row("2", 300, "充值"), row("3", 120), row("4", 60, "每日赠送"), row("5", 0, "成长计划", "pass"), row("6", 0, "典藏计划", "pass"), row("7", 0, "计划升级", "pass"), row("8", 0, "not-a-known-gift", "gift")];
  const local = summarizeZzzPayLog(log(cn, rows));
  expect(local.currency).toBe("CNY"); expect(local.totalMinor).toBe(26200); expect(local.unknown).toBe(3);
  const foreign = summarizeZzzPayLog(log(os, rows), "JPY");
  expect(foreign.currency).toBe("JPY"); expect(foreign.totalMinor).toBe(504000);
  expect(classifyZzzPayRow(row("9", 999, "充值"), "USD")).toBeUndefined();
  expect(classifyZzzPayRow(row("9", -60, "退款"), "USD")).toBeUndefined();
  expect(summarizeZzzPayLog(log(os, [row("1", 60, "Top-Up"), row("2", 60, "Top-Up")]), "USD").totalMinor).toBe(198);
});
test("zzz text pagination keeps latest rows and formats original currency", () => {
  const rows = Array.from({ length: 13 }, (_, i) => ({ ...row(String(i + 1)), time: `2026-12-${String(i + 1).padStart(2, "0")} 12:00:00` }));
  const data = mergeZzzPayLog(undefined, log(os, rows));
  const first = zzzPayLogText(data, "USD", 1, 2), second = zzzPayLogText(data, "USD", 2, 2);
  expect(first).toContain("12.87 USD"); expect(first).toContain("2026-12-13"); expect(first).not.toContain("2026-12-01");
  expect(first).toContain("页2 档案2"); expect(second).toContain("2026-12-01"); expect(second).not.toContain("2026-12-02");
  expect(zzzPayLogText(data, "USD", 3)).toContain("2 页");
});
test("zzz own private update persists merged records without tickets and survives restart", async () => fixture(async directory => {
  const control = lifecycle(), privateSession = lifecycle(); let current = source(), calls = 0, authorized = 0;
  const profiles = { requestContext: async () => current, savedRole: async () => current.role };
  const options = { lockFile, activeDirectory: join(directory, "records"), preferenceDirectory: join(directory, "currency"),
    fetchCurrent: async (auth: string, role: CustomerServicePayRole) => { calls++; expect(auth).toBe("fixture-authorization"); return log(role, calls === 1 ? [row()] : [row(), row("2")]); },
    authorizeCurrent: async () => { authorized++; return { uid: cn.uid, region: cn.region, gameBiz: cn.gameBiz, authkey: "fixture-authorization" }; } };
  const run = createZzzPayLogCommand(profiles, control.signal, options), input = context(privateSession.signal);
  expect(await run(match(link()), input)).toContain("6.00 CNY");
  expect(await run(match("#绝区零更新充值记录"), input)).toContain("12.00 CNY"); expect(authorized).toBe(0);
  const restart = createZzzPayLogCommand(profiles, control.signal, options);
  expect(await restart(match("#绝区零充值记录"), input)).toContain("12.00 CNY"); expect(calls).toBe(2);
  const files: string[] = []; for await (const file of new Bun.Glob("**/*.json").scan(directory)) files.push(await readFile(join(directory, file), "utf8"));
  expect(files).toHaveLength(1); expect(files[0]).not.toContain("fixture-authorization"); expect(JSON.parse(files[0]!).rows).toHaveLength(2);
  current = { ...current, international: undefined, account: { ...current.account, stuid: "90043", ltuid: "90043", cookie: "account_id=90043;cookie_token=fixture", stokenCookie: "stuid=90043;stoken=fixture" } };
  expect(await run(match("#绝区零充值记录"), input)).toContain("尚无充值记录");
  control.abort(); privateSession.abort();
}));
test("zzz authorization cache binds revision, private connection, realm and lifetime", async () => fixture(async directory => {
  const control = lifecycle(), one = lifecycle(), two = lifecycle(); let current = source(os), authorized = 0, time = 100;
  const run = createZzzPayLogCommand({ requestContext: async () => current, savedRole: async () => current.role }, control.signal, { lockFile,
    activeDirectory: directory, preferenceDirectory: join(directory, "currency"), now: () => time,
    fetchCurrent: async (_auth, role) => log(role), authorizeCurrent: async () => { authorized++; return { ...os, authkey: `fixture-${authorized}` }; } });
  const update = match("#绝区零更新充值记录");
  await run(update, context(one.signal)); await run(update, context(one.signal)); expect(authorized).toBe(1);
  current = { ...current, revision: "revision-2" }; await run(update, context(one.signal)); expect(authorized).toBe(2);
  await run(update, context(two.signal)); expect(authorized).toBe(3);
  current = { ...current, international: { ...current.international!, realm: "US" } }; await run(update, context(two.signal)); expect(authorized).toBe(4);
  time += 23 * 3_600_000; await run(update, context(two.signal)); expect(authorized).toBe(4);
  time += 2 * 3_600_000; await run(update, context(two.signal)); expect(authorized).toBe(5);
  one.abort(); two.abort(); control.abort();
}));
test("zzz authorization failures are attempted once and never overwrite the saved archive", async () => fixture(async directory => {
  const control = lifecycle(), privateSession = lifecycle(); let current = source(), authorized = 0, broken = false, change = false;
  const run = createZzzPayLogCommand({ requestContext: async () => current, savedRole: async () => current.role }, control.signal, { lockFile,
    activeDirectory: directory, preferenceDirectory: join(directory, "currency"),
    fetchCurrent: async (_auth, role) => { if (broken) throw new CustomerServicePayLogError("expired"); if (change) current = { ...current, revision: "changed" }; return log(role, [row(), row("2")]); },
    authorizeCurrent: async () => { authorized++; throw new Error("fixture-unknown-authorization-result"); } });
  const input = context(privateSession.signal), update = match("#绝区零更新充值记录");
  expect(await run(update, input)).toContain("不会自动重试"); expect(authorized).toBe(1);
  await run(match(link()), input); broken = true;
  expect(await run(update, input)).toContain("过期"); expect(authorized).toBe(1);
  expect(await run(match("#绝区零充值记录"), input)).toContain("12.00 CNY");
  broken = false; change = true;
  expect(await run(match(link(cn, "new-authorization")), input)).toContain("已变化");
  change = false; current = { ...current, revision: "revision-1" };
  expect(await run(match("#绝区零充值记录"), input)).toContain("12.00 CNY");
  control.abort(); privateSession.abort();
}));
test("zzz command refuses delegated, at-other and nonprivate authorization before transport", async () => fixture(async directory => {
  let calls = 0; const current = source(), control = lifecycle(), privateSession = lifecycle();
  const run = createZzzPayLogCommand({ requestContext: async () => { calls++; return current; }, savedRole: async () => current.role }, control.signal, { lockFile, activeDirectory: directory,
    fetchCurrent: async () => { throw new Error("fixture-network-forbidden"); } });
  const input = context(privateSession.signal);
  expect(await run(match(link()), { ...input, message_type: "group" })).toContain("本人原生私聊");
  expect(await run(match(link()), { ...input, isDelegated: true })).toContain("仅限查询本人");
  expect(await run(match("#绝区零充值记录"), { ...input, at: 43 })).toContain("仅限查询本人");
  expect(calls).toBe(0); control.abort(); privateSession.abort();
}));
test("zzz currency selection is owner-shared and CN never accepts an overseas estimate", async () => fixture(async directory => {
  const control = lifecycle(), privateSession = lifecycle(); let current = source(os);
  const options = { lockFile, activeDirectory: join(directory, "records"), preferenceDirectory: join(directory, "currency"), fetchCurrent: async (_auth: string, role: CustomerServicePayRole) => log(role) };
  const profiles = { requestContext: async () => current, savedRole: async () => current.role };
  const run = createZzzPayLogCommand(profiles, control.signal, options), input = context(privateSession.signal);
  expect(await run(match("#绝区零充值币种 USD"), input)).toContain("USD");
  expect(await run(match(link(os)), input)).toContain("0.99 USD");
  const restart = createZzzPayLogCommand(profiles, control.signal, options);
  expect(await restart(match("#绝区零充值币种"), input)).toContain("USD");
  expect(await restart(match("#绝区零充值币种 重置"), input)).toContain("JPY");
  current = source(); expect(await run(match("#绝区零充值币种 USD"), input)).toContain("国服固定");
  control.abort(); privateSession.abort();
}));

 test("zzz pagination and empty guidance retain explicit profile one under a different default", async () => fixture(async directory => {
  await withGameCommandProfiles({ user: 42, profiles: { gs: 3, sr: 2, zzz: 4 }, isCurrent: () => true }, async () => {
    const rows = Array.from({ length: 13 }, (_, index) => row(String(index + 1)));
    const output = zzzPayLogText(log(cn, rows), "JPY", 1, 1);
    expect(output).toContain("页2 档案1");
    expect(match("#绝区零充值记录 页2 档案1")).toMatchObject({ profileId: 1, page: 2 });
    const current = source(), control = lifecycle(), privateSession = lifecycle();
    const run = createZzzPayLogCommand({ requestContext: async () => current, savedRole: async () => current.role }, control.signal,
      { lockFile, activeDirectory: directory, preferenceDirectory: join(directory, "currency") });
    expect(await run(match("#绝区零充值记录 档案1"), context(privateSession.signal))).toContain("#绝区零更新充值记录 档案1");
    control.abort(); privateSession.abort();
  });
}));
