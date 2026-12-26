import { expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModule } from "./index.ts";

test("启幕别名通过真实模块派发到独立v2读取，保留本期与上期参数", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-curtain-command-"));
  const before = Bun.env.LOTUS_PROFILE_DIR;
  const controller = new AbortController();
  const calls: URL[] = [];
  try {
    Bun.env.LOTUS_PROFILE_DIR = directory;
    await writeFile(join(directory, "42.yaml"), JSON.stringify({ profile: { id: 1 }, user: { qq: "42" },
      account: { stuid: "62", stoken: "fixture", cookie: "ltoken=fixture-cn", current_uid: { zzz: "1300000002" } },
      device: { id: "fixture-device", fp: "fixture-fp" },
      games: { os: { cookie: "account_id=42; cookie_token=fixture-cookie",
        current_uid: { zzz: "1300000002" }, game_roles: { zzz: [{ uid: "1300000002", region: "prod_gf_jp", game_biz: "nap_global" }] },
        verified_account_id: "42", verified_realm: "SG", verified_activity_cookie: "ltuid_v2=42; ltoken_v2=fixture; ltmid_v2=fixture-mid", lang: "zh-cn" } },
    }));
    const module = createModule({ signal: controller.signal,
      lockFile: async () => { throw new Error("read-only fixture must not save"); },
      async hoyoTransport(url, init) {
        calls.push(url);
        expect(init.method).toBe("GET");
        if (url.hostname === "api-account-os.hoyolab.com") return Response.json({ retcode: 0, data: { list: [
          { game_uid: "1300000002", region: "prod_gf_jp", game_biz: "nap_global" },
        ] } });
        expect(url.pathname).toBe("/event/game_record_zzz/api/zzz/void_front_battle_period_detail_v2");
        expect(url.searchParams.get("uid")).toBe("1300000002");
        expect(url.searchParams.get("region")).toBe("prod_gf_jp");
        expect(url.searchParams.get("lang")).toBe("zh-cn");
        expect(url.searchParams.has("server")).toBe(false);
        return Response.json({ retcode: 0, data: { has_detail_record: false } });
      },
    });
    const run = (normalizedMessage: string, isDelegated = false) => module.fallback(normalizedMessage, {
      normalizedMessage, isDelegated, self_id: 99, user_id: 42, message_type: "private",
      privateCredentialSignal: controller.signal, reply() { return true; },
    });
    for (const command of ["%启幕编演", "%本期启幕", "#zzz当期编演", "/绝区零启幕编演"]) {
      expect(await run(command)).toBe("本期暂无启幕编演记录");
      expect(calls.at(-1)!.searchParams.get("schedule_type")).toBe("1");
    }
    for (const command of ["%上期启幕编演1 页2", "#绝区零往期编演"]) {
      expect(await run(command)).toBe("上期暂无启幕编演记录");
      expect(calls.at(-1)!.searchParams.get("schedule_type")).toBe("2");
    }
    const count = calls.length;
    expect(await run("%启幕", true)).toContain("本人");
    expect(calls).toHaveLength(count);
    controller.abort();
    await module.dispose();
  } finally {
    if (before === undefined) delete Bun.env.LOTUS_PROFILE_DIR;
    else Bun.env.LOTUS_PROFILE_DIR = before;
    await rm(directory, { recursive: true, force: true });
  }
});
